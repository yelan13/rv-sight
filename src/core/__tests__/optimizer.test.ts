import { describe, expect, it } from 'vitest';
import { assemble } from '../assembler';
import { optimizeAssembly } from '../optimizer';
import { simulatePipeline } from '../simulator';
import { PRESET_PROGRAMS } from '../../presets/programs';

describe('RV32I Instruction Scheduler (Optimizer)', () => {
  it('eliminates Load-Use stalls in the Load-Use preset while preserving exact registers and memory', () => {
    const preset = PRESET_PROGRAMS.find((p) => p.id === 'load-use')!;
    const config = {
      forwardingEnabled: true,
      initialMemory: preset.initialMemory,
    };

    const result = optimizeAssembly(preset.code, config);

    expect(result.changed).toBe(true);
    expect(result.equivalenceVerified).toBe(true);
    expect(result.before.stallCycles).toBe(2);
    expect(result.after.stallCycles).toBe(0);
    expect(result.stallsSaved).toBe(2);
    expect(result.cyclesSaved).toBe(2);
    expect(result.after.cpi).toBeLessThan(result.before.cpi);
    expect(result.speedupPercent).toBeGreaterThan(0);

    // Independently simulate both to double-check exact architectural state
    const origTrace = simulatePipeline(assemble(preset.code).instructions, config);
    const optTrace = simulatePipeline(assemble(result.optimizedCode).instructions, config);

    expect(optTrace.finalRegisters).toEqual(origTrace.finalRegisters);
    expect(optTrace.finalMemory).toEqual(origTrace.finalMemory);
    expect(optTrace.finalRegisters[8]).toBe(69);
    expect(optTrace.finalMemory[16]).toBe(69);
  });

  it('also reduces RAW stalls when forwarding is disabled', () => {
    const code = `
      ADDI x1, x0, 10
      ADD  x2, x1, x1
      ADDI x3, x0, 20
      ADDI x4, x0, 30
      ADD  x5, x3, x4
      ADD  x6, x2, x5
    `;
    const config = { forwardingEnabled: false };
    const result = optimizeAssembly(code, config);

    expect(result.changed).toBe(true);
    expect(result.equivalenceVerified).toBe(true);
    expect(result.after.stallCycles).toBeLessThan(result.before.stallCycles);
    expect(result.cyclesSaved).toBeGreaterThan(0);

    const origTrace = simulatePipeline(assemble(code).instructions, config);
    const optTrace = simulatePipeline(assemble(result.optimizedCode).instructions, config);
    expect(optTrace.finalRegisters).toEqual(origTrace.finalRegisters);
    expect(optTrace.finalRegisters[6]).toBe(70);
  });

  it('never violates aliasing memory order when SW and LW target the same address', () => {
    const code = `
      ADDI x1, x0, 42
      SW   x1, 0(x0)
      LW   x2, 0(x0)
      ADD  x3, x2, x1
      ADDI x4, x0, 9
    `;
    const config = { forwardingEnabled: true };
    const result = optimizeAssembly(code, config);

    expect(result.equivalenceVerified).toBe(true);
    const optTrace = simulatePipeline(assemble(result.optimizedCode).instructions, config);
    expect(optTrace.finalRegisters[2]).toBe(42);
    expect(optTrace.finalRegisters[3]).toBe(84);
    expect(optTrace.finalRegisters[4]).toBe(9);
  });
});
