import { describe, expect, it } from 'vitest';
import { assemble } from '../assembler';
import { simulatePipeline } from '../simulator';
import { PRESET_PROGRAMS } from '../../presets/programs';

describe('RV32I 5-Stage Pipeline Simulator', () => {
  it('reduces stall cycles with forwarding enabled while producing identical registers and memory across all presets', () => {
    for (const preset of PRESET_PROGRAMS) {
      const asm = assemble(preset.code);
      expect(asm.success, `Preset "${preset.id}" failed to assemble`).toBe(true);

      const withFwd = simulatePipeline(asm.instructions, {
        forwardingEnabled: true,
        initialMemory: preset.initialMemory,
      });
      const withoutFwd = simulatePipeline(asm.instructions, {
        forwardingEnabled: false,
        initialMemory: preset.initialMemory,
      });

      expect(withFwd.completed).toBe(true);
      expect(withoutFwd.completed).toBe(true);

      // Forwarding MUST strictly reduce stall cycles on all 4 presets
      expect(withFwd.finalMetrics.stallCycles).toBeLessThan(withoutFwd.finalMetrics.stallCycles);
      expect(withFwd.finalMetrics.cycle).toBeLessThan(withoutFwd.finalMetrics.cycle);

      // Final architectural state (all 32 registers + full data memory) MUST be 100% identical
      expect(withFwd.finalRegisters).toEqual(withoutFwd.finalRegisters);
      expect(withFwd.finalMemory).toEqual(withoutFwd.finalMemory);

      // Instructions retired MUST match exactly (bubbles/flushes never inflate retired count)
      expect(withFwd.finalMetrics.instructionsRetired).toBe(
        withoutFwd.finalMetrics.instructionsRetired,
      );
    }
  });

  it('detects and forwards BOTH source registers (base rs1 AND store-data rs2) of SW', () => {
    // Case A: ALU -> SW (rs2 store-data hazard) AND ALU -> SW (rs1 base-address hazard)
    const aluToSw = assemble(`
      ADDI x1, x0, 8      # base address = 8
      ADDI x2, x0, 777    # store data = 777
      SW   x2, 0(x1)      # depends on x1 (MEM->EX) AND x2 (EX->EX)
      LW   x3, 0(x1)      # read back MEM[8] -> 777
    `);
    expect(aluToSw.success).toBe(true);

    const fwdOn = simulatePipeline(aluToSw.instructions, { forwardingEnabled: true });
    const fwdOff = simulatePipeline(aluToSw.instructions, { forwardingEnabled: false });

    expect(fwdOn.finalMemory[8]).toBe(777);
    expect(fwdOn.finalRegisters[3]).toBe(777);
    expect(fwdOff.finalMemory[8]).toBe(777);
    expect(fwdOff.finalRegisters[3]).toBe(777);
    expect(fwdOn.finalMetrics.stallCycles).toBe(0);
    expect(fwdOff.finalMetrics.stallCycles).toBeGreaterThan(0);

    // Case B: LW -> SW store-data Load-Use hazard on rs2
    const lwToSwData = assemble(`
      LW x1, 0(x0)        # load 1234 from MEM[0]
      SW x1, 4(x0)        # Load-Use hazard on SW rs2! Must stall 1 cycle with forwarding
      LW x2, 4(x0)        # verify stored value
    `);
    expect(lwToSwData.success).toBe(true);

    const swDataFwdOn = simulatePipeline(lwToSwData.instructions, {
      forwardingEnabled: true,
      initialMemory: { 0: 1234 },
    });
    const swDataFwdOff = simulatePipeline(lwToSwData.instructions, {
      forwardingEnabled: false,
      initialMemory: { 0: 1234 },
    });

    expect(swDataFwdOn.finalMemory[4]).toBe(1234);
    expect(swDataFwdOn.finalRegisters[2]).toBe(1234);
    expect(swDataFwdOff.finalMemory[4]).toBe(1234);
    expect(swDataFwdOff.finalRegisters[2]).toBe(1234);
    expect(swDataFwdOn.finalMetrics.stallCycles).toBe(1); // Exactly 1 Load-Use stall
    expect(swDataFwdOff.finalMetrics.stallCycles).toBe(2); // 2 RAW stalls without forwarding

    // Case C: LW -> SW base-address Load-Use hazard on rs1
    const lwToSwBase = assemble(`
      LW   x1, 0(x0)      # load pointer 12 from MEM[0]
      SW   x2, 0(x1)      # Load-Use hazard on SW rs1! Must stall 1 cycle
    `);
    expect(lwToSwBase.success).toBe(true);

    const swBaseFwdOn = simulatePipeline(lwToSwBase.instructions, {
      forwardingEnabled: true,
      initialMemory: { 0: 12 },
      initialRegisters: { 2: 99 },
    });
    const swBaseFwdOff = simulatePipeline(lwToSwBase.instructions, {
      forwardingEnabled: false,
      initialMemory: { 0: 12 },
      initialRegisters: { 2: 99 },
    });

    expect(swBaseFwdOn.finalMemory[12]).toBe(99);
    expect(swBaseFwdOff.finalMemory[12]).toBe(99);
    expect(swBaseFwdOn.finalMetrics.stallCycles).toBe(1);
    expect(swBaseFwdOff.finalMetrics.stallCycles).toBe(2);
  });

  it('enforces exact 32-bit two-complement arithmetic, logical/arithmetic shifts, and signed branches', () => {
    const asm = assemble(`
      ADDI x1, x0, -8     # x1 = -8 (0xFFFFFFF8)
      ADDI x2, x0, 2      # shift amount = 2
      SRA  x3, x1, x2     # arithmetic right shift: -8 >> 2 = -2
      SRL  x4, x1, x2     # logical right shift: 0xFFFFFFF8 >>> 2 = 0x3FFFFFFE (1073741822)
      SLL  x5, x2, x2     # 2 << 2 = 8
      SLT  x6, x1, x2     # signed: -8 < 2 -> 1
      SLT  x7, x2, x1     # signed: 2 < -8 -> 0
      BLT  x1, x2, neg_ok # signed: -8 < 2 -> TAKEN
      ADDI x8, x0, 999    # MUST BE FLUSHED
    neg_ok:
      BGE  x1, x2, bad    # signed: -8 >= 2 -> NOT TAKEN
      ADDI x9, x0, 42     # MUST EXECUTE
      JAL  x10, end       # link x10 = pc + 4, jump to end
      ADDI x11, x0, 888   # MUST BE FLUSHED
    bad:
      ADDI x12, x0, 777   # MUST NOT EXECUTE
    end:
      ADDI x0, x0, 123    # x0 MUST remain hardwired to 0
    `);
    expect(asm.success).toBe(true);

    const trace = simulatePipeline(asm.instructions, { forwardingEnabled: true });
    expect(trace.completed).toBe(true);

    expect(trace.finalRegisters[1]).toBe(-8);
    expect(trace.finalRegisters[3]).toBe(-2);
    expect(trace.finalRegisters[4]).toBe(0x3ffffffe);
    expect(trace.finalRegisters[5]).toBe(8);
    expect(trace.finalRegisters[6]).toBe(1);
    expect(trace.finalRegisters[7]).toBe(0);
    expect(trace.finalRegisters[8]).toBe(0); // Flushed
    expect(trace.finalRegisters[9]).toBe(42);
    expect(trace.finalRegisters[10]).toBe(12 * 4); // JAL at index 11 -> pc+4 = 48
    expect(trace.finalRegisters[11]).toBe(0); // Flushed
    expect(trace.finalRegisters[12]).toBe(0); // Skipped
    expect(trace.finalRegisters[0]).toBe(0); // x0 hardwired zero

    // Verify 32-bit signed overflow wrap-around (0x7FFFFFFF + 1 = -2147483648)
    const overflowAsm = assemble(`
      ADDI x1, x0, 1
      ADDI x2, x0, 31
      SLL  x3, x1, x2     # 1 << 31 = -2147483648 (0x80000000)
      ADDI x4, x3, -1     # -2147483648 - 1 = 2147483647 (0x7FFFFFFF)
      ADD  x5, x4, x1     # 2147483647 + 1 = -2147483648
    `);
    expect(overflowAsm.success).toBe(true);
    const overflowTrace = simulatePipeline(overflowAsm.instructions, { forwardingEnabled: true });
    expect(overflowTrace.finalRegisters[3]).toBe(-2147483648);
    expect(overflowTrace.finalRegisters[4]).toBe(2147483647);
    expect(overflowTrace.finalRegisters[5]).toBe(-2147483648);
  });

  it('never counts stalled bubbles or flushed instructions in instructionsRetired or CPI', () => {
    const asm = assemble(`
      LW   x1, 0(x0)      # retired #1
      ADD  x2, x1, x1     # retired #2 (causes 1 Load-Use bubble)
      BEQ  x2, x2, done   # retired #3 (taken -> flushes 2 speculative instructions)
      ADDI x3, x0, 111    # flushed
      ADDI x4, x0, 222    # flushed
    done:
      ADDI x5, x0, 7      # retired #4
    `);
    expect(asm.success).toBe(true);

    const trace = simulatePipeline(asm.instructions, {
      forwardingEnabled: true,
      initialMemory: { 0: 5 },
    });

    expect(trace.completed).toBe(true);
    expect(trace.finalMetrics.instructionsRetired).toBe(4);
    expect(trace.finalMetrics.stallCycles).toBe(1);
    expect(trace.finalMetrics.flushEvents).toBe(1);
    expect(trace.finalMetrics.squashedInstructions).toBe(2);
    expect(trace.finalRegisters[2]).toBe(10);
    expect(trace.finalRegisters[3]).toBe(0);
    expect(trace.finalRegisters[4]).toBe(0);
    expect(trace.finalRegisters[5]).toBe(7);
    expect(trace.finalMetrics.cpi).toBeCloseTo(trace.finalMetrics.cycle / 4, 3);
  });

  it('prioritizes EX/MEM forwarding over MEM/WB forwarding when both write the same register', () => {
    const asm = assemble(`
      ADDI x1, x0, 10
      ADDI x1, x1, 5      # x1 = 15 (newer value in EX/MEM)
      ADD  x2, x1, x1     # must receive 15 (NOT stale 10 from MEM/WB) -> x2 = 30
    `);
    expect(asm.success).toBe(true);

    const fwdOn = simulatePipeline(asm.instructions, { forwardingEnabled: true });
    const fwdOff = simulatePipeline(asm.instructions, { forwardingEnabled: false });

    expect(fwdOn.finalRegisters[1]).toBe(15);
    expect(fwdOn.finalRegisters[2]).toBe(30);
    expect(fwdOff.finalRegisters[1]).toBe(15);
    expect(fwdOff.finalRegisters[2]).toBe(30);
  });

  it('computes expected Fibonacci sequence terms in Data Memory', () => {
    const fibPreset = PRESET_PROGRAMS.find((p) => p.id === 'fibonacci')!;
    const asm = assemble(fibPreset.code);
    expect(asm.success).toBe(true);

    const trace = simulatePipeline(asm.instructions, { forwardingEnabled: true });
    expect(trace.completed).toBe(true);
    expect(trace.finalMemory[0]).toBe(1);
    expect(trace.finalMemory[4]).toBe(1);
    expect(trace.finalMemory[8]).toBe(2);
    expect(trace.finalMemory[12]).toBe(3);
    expect(trace.finalMemory[16]).toBe(5);
    expect(trace.finalMemory[20]).toBe(8);
    expect(trace.finalMemory[24]).toBe(13);
    expect(trace.finalRegisters[6]).toBe(13);
  });

  it('gives taken-branch control flush priority over wrong-path ID RAW stalls when forwarding is off', () => {
    const asm = assemble(`
      ADDI x1, x0, 5
      BEQ  x0, x0, skip   # Always taken!
      ADD  x2, x1, x1     # Wrong path: has RAW dep on x1, MUST be flushed (never stalled/executed)
      ADDI x3, x0, 99     # Wrong path: MUST be flushed
    skip:
      ADDI x4, x1, 10     # x4 = 15
    `);
    expect(asm.success).toBe(true);

    const trace = simulatePipeline(asm.instructions, { forwardingEnabled: false });
    expect(trace.completed).toBe(true);
    expect(trace.finalRegisters[1]).toBe(5);
    expect(trace.finalRegisters[2]).toBe(0);
    expect(trace.finalRegisters[3]).toBe(0);
    expect(trace.finalRegisters[4]).toBe(15);
    expect(trace.finalMetrics.instructionsRetired).toBe(3); // ADDI x1, BEQ, ADDI x4
    expect(trace.finalMetrics.stallCycles).toBe(0);
    expect(trace.finalMetrics.flushEvents).toBe(1);
  });

  it('executes SLT vs SLTU, SLTIU sign-extended unsigned compare, SLLI/SRLI/SRAI, and BLTU/BGEU accurately', () => {
    const asm = assemble(`
      ADDI  x1, x0, -1       # 0xFFFFFFFF (signed -1, unsigned 4294967295)
      ADDI  x2, x0, 1        # 0x00000001
      SLT   x3, x1, x2       # signed: -1 < 1 -> 1
      SLTU  x4, x1, x2       # unsigned: 0xFFFFFFFF < 1 -> 0
      SLTU  x5, x2, x1       # unsigned: 1 < 0xFFFFFFFF -> 1
      SLTIU x6, x2, -1       # sign-ext(-1)=0xFFFFFFFF -> unsigned 1 < 0xFFFFFFFF -> 1
      SLTIU x7, x1, -1       # unsigned 0xFFFFFFFF < 0xFFFFFFFF -> 0
      SLTIU x8, x0, 1        # unsigned 0 < 1 -> 1 (SEQZ idiom)
      ADDI  x9, x0, -16      # 0xFFFFFFF0
      SLLI  x10, x2, 4       # 1 << 4 = 16
      SRLI  x11, x9, 2       # 0xFFFFFFF0 >>> 2 = 0x3FFFFFFC
      SRAI  x12, x9, 2       # -16 >> 2 = -4
      BLTU  x1, x2, fail     # unsigned 0xFFFFFFFF < 1 -> NOT TAKEN
      BGEU  x1, x2, pass     # unsigned 0xFFFFFFFF >= 1 -> TAKEN
    fail:
      ADDI  x13, x0, 999     # must be flushed/skipped
    pass:
      ADDI  x14, x0, 77
    `);
    expect(asm.success).toBe(true);

    const fwdOn = simulatePipeline(asm.instructions, { forwardingEnabled: true });
    const fwdOff = simulatePipeline(asm.instructions, { forwardingEnabled: false });

    expect(fwdOn.completed).toBe(true);
    expect(fwdOn.finalRegisters).toEqual(fwdOff.finalRegisters);
    expect(fwdOn.finalRegisters[3]).toBe(1);
    expect(fwdOn.finalRegisters[4]).toBe(0);
    expect(fwdOn.finalRegisters[5]).toBe(1);
    expect(fwdOn.finalRegisters[6]).toBe(1);
    expect(fwdOn.finalRegisters[7]).toBe(0);
    expect(fwdOn.finalRegisters[8]).toBe(1);
    expect(fwdOn.finalRegisters[10]).toBe(16);
    expect(fwdOn.finalRegisters[11]).toBe(0x3ffffffc);
    expect(fwdOn.finalRegisters[12]).toBe(-4);
    expect(fwdOn.finalRegisters[13]).toBe(0);
    expect(fwdOn.finalRegisters[14]).toBe(77);
  });

  it('executes LUI (low 12 bits cleared), AUIPC (pc + imm<<12), and JALR (clears LSB of target)', () => {
    const asm = assemble(`
      LUI   x1, 0x12345      # PC=0x00: x1 = 0x12345000 (low 12 bits zero)
      AUIPC x2, 0x00002      # PC=0x04: x2 = 0x00002004
      ADDI  x3, x0, 21       # PC=0x08: odd address 21 (0x15); JALR with offset 0 clears LSB -> 20 (0x14)
      JALR  x4, 0(x3)        # PC=0x0C: link x4 = 0x10 (16), target = (21 + 0) & ~1 = 20 (0x14 = idx 5)
      ADDI  x5, x0, 999      # PC=0x10 (idx 4): MUST BE FLUSHED
      ADDI  x6, x0, 55       # PC=0x14 (idx 5): JALR lands here!
    `);
    expect(asm.success).toBe(true);

    const fwdOn = simulatePipeline(asm.instructions, { forwardingEnabled: true });
    const fwdOff = simulatePipeline(asm.instructions, { forwardingEnabled: false });

    expect(fwdOn.completed).toBe(true);
    expect(fwdOn.finalRegisters).toEqual(fwdOff.finalRegisters);
    expect(fwdOn.finalRegisters[1]).toBe(0x12345000);
    expect(fwdOn.finalRegisters[1] & 0xfff).toBe(0);
    expect(fwdOn.finalRegisters[2]).toBe(0x00002004);
    expect(fwdOn.finalRegisters[4]).toBe(0x10);
    expect(fwdOn.finalRegisters[5]).toBe(0); // Flushed
    expect(fwdOn.finalRegisters[6]).toBe(55);
  });

  it('executes FENCE as NOP and halts cleanly on ECALL and EBREAK with completed=true', () => {
    const ecallAsm = assemble(`
      ADDI  x1, x0, 12
      FENCE rw, rw
      ADDI  x2, x1, 8        # x2 = 20
      ECALL                  # Clean halt!
      ADDI  x3, x0, 999      # Must NOT execute
      ADDI  x4, x0, 888      # Must NOT execute
    `);
    expect(ecallAsm.success).toBe(true);

    const ecallOn = simulatePipeline(ecallAsm.instructions, { forwardingEnabled: true });
    const ecallOff = simulatePipeline(ecallAsm.instructions, { forwardingEnabled: false });

    expect(ecallOn.completed).toBe(true);
    expect(ecallOn.hitCycleLimit).toBe(false);
    expect(ecallOn.haltReason).toBe('ECALL');
    expect(ecallOn.haltDetail).toContain('ECALL');
    expect(ecallOn.finalRegisters).toEqual(ecallOff.finalRegisters);
    expect(ecallOn.finalRegisters[1]).toBe(12);
    expect(ecallOn.finalRegisters[2]).toBe(20);
    expect(ecallOn.finalRegisters[3]).toBe(0);
    expect(ecallOn.finalRegisters[4]).toBe(0);
    expect(ecallOn.finalMetrics.instructionsRetired).toBe(4); // ADDI, FENCE, ADDI, ECALL

    const ebreakAsm = assemble(`
      ADDI   x1, x0, 7
      EBREAK
      ADDI   x2, x0, 42
    `);
    expect(ebreakAsm.success).toBe(true);
    const ebreakTrace = simulatePipeline(ebreakAsm.instructions, { forwardingEnabled: true });
    expect(ebreakTrace.completed).toBe(true);
    expect(ebreakTrace.haltReason).toBe('EBREAK');
    expect(ebreakTrace.finalRegisters[1]).toBe(7);
    expect(ebreakTrace.finalRegisters[2]).toBe(0);
  });
});
