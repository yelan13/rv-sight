import { describe, expect, it } from 'vitest';
import { assemble } from '../assembler';
import { simulatePipeline } from '../simulator';
import { exportTraceToVcd, parseVcdForPreview } from '../vcdExporter';

describe('IEEE 1364 VCD Waveform Exporter', () => {
  it('generates a strict IEEE 1364-2001 VCD with 10ns clock toggles, scalar formatting, and 32-bit unsigned buses', () => {
    const asm = assemble(`
      ADDI x1, x0, -1     # 0xFFFFFFFF (tests 32-bit two's complement binary bus output)
      ADDI x2, x1, 6      # x2 = 5 (EX->EX forwarding)
      SW   x2, 0(x0)
    `);
    expect(asm.success).toBe(true);

    const trace = simulatePipeline(asm.instructions, { forwardingEnabled: true });
    const vcd = exportTraceToVcd(trace, new Date('2026-12-25T00:00:00.000Z'));
    const lines = vcd.trim().split('\n');

    // 1. Validate required IEEE 1364 header sections
    expect(vcd).toContain('$date');
    expect(vcd).toContain('$version');
    expect(vcd).toContain('$timescale');
    expect(vcd).toContain('1ns');
    expect(vcd).toContain('$scope module rv_sight_top $end');
    expect(vcd).toContain('$upscope $end');
    expect(vcd).toContain('$enddefinitions $end');
    expect(vcd).toContain('$dumpvars');

    // 2. Parse $var declarations to extract exact widths and unique IDs
    const varWidths = new Map<string, number>();
    let clkId = '';
    let regX1Id = '';

    for (const line of lines) {
      const m = /^\$var wire (\d+) ([!-~]+) (\S+) \$end$/.exec(line);
      if (m) {
        const width = Number.parseInt(m[1], 10);
        const id = m[2];
        const name = m[3];
        expect(varWidths.has(id)).toBe(false); // IDs must be strictly unique
        varWidths.set(id, width);
        if (name === 'clk') clkId = id;
        if (name === 'reg_x1') regX1Id = id;
      }
    }

    expect(clkId).not.toBe('');
    expect(regX1Id).not.toBe('');
    expect(varWidths.get(clkId)).toBe(1);
    expect(varWidths.get(regX1Id)).toBe(32);

    // 3. Validate all body lines after $enddefinitions $end
    const endDefIdx = lines.indexOf('$enddefinitions $end');
    expect(endDefIdx).toBeGreaterThan(0);

    let lastTimestamp = -1;
    let inDumpvars = false;
    const clkEdges: Array<{ time: number; val: string }> = [];
    let sawNegativeOneBus = false;

    for (let i = endDefIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (line === '$dumpvars') {
        inDumpvars = true;
        continue;
      }
      if (line === '$end') {
        expect(inDumpvars).toBe(true);
        inDumpvars = false;
        continue;
      }
      if (line.startsWith('#')) {
        const ts = Number.parseInt(line.slice(1), 10);
        expect(Number.isNaN(ts)).toBe(false);
        expect(ts).toBeGreaterThan(lastTimestamp);
        lastTimestamp = ts;
        continue;
      }

      // Multi-bit vector format: `b<32 bits> <id>`
      if (line.startsWith('b')) {
        const vecMatch = /^b([01]{32}) ([!-~]+)$/.exec(line);
        expect(vecMatch, `Invalid vector value line: "${line}"`).not.toBeNull();
        const bits = vecMatch![1];
        const id = vecMatch![2];
        expect(varWidths.get(id)).toBe(32);
        if (id === regX1Id && bits === '11111111111111111111111111111111') {
          sawNegativeOneBus = true;
        }
        continue;
      }

      // 1-bit scalar format: `0<id>` or `1<id>` (NO space)
      const scalarMatch = /^([01])([!-~]+)$/.exec(line);
      expect(scalarMatch, `Invalid scalar value line: "${line}"`).not.toBeNull();
      const bit = scalarMatch![1];
      const id = scalarMatch![2];
      expect(varWidths.get(id)).toBe(1);

      if (id === clkId) {
        clkEdges.push({ time: lastTimestamp, val: bit });
      }
    }

    // 4. Verify real 10ns clock toggling (rising at 0, 10, 20... falling at 5, 15, 25...)
    expect(clkEdges.length).toBe(trace.snapshots.length * 2);
    for (let c = 0; c < trace.snapshots.length; c++) {
      expect(clkEdges[c * 2]).toEqual({ time: c * 10, val: '1' });
      expect(clkEdges[c * 2 + 1]).toEqual({ time: c * 10 + 5, val: '0' });
    }

    // 5. Verify negative 32-bit value (-1) appeared as 32-bit unsigned 1s bus
    expect(sawNegativeOneBus).toBe(true);
    expect(lastTimestamp).toBe(trace.snapshots.length * 10);

    // 6. Verify round-trip parsing for built-in Waveform Viewer
    const parsed = parseVcdForPreview(vcd);
    expect(parsed.timescale).toBe('1ns');
    expect(parsed.endTime).toBe(trace.snapshots.length * 10);
    const clkParsed = parsed.signals.find((s) => s.name === 'clk');
    expect(clkParsed?.transitions.length).toBe(trace.snapshots.length * 2);
    const x1Parsed = parsed.signals.find((s) => s.name === 'reg_x1');
    expect(x1Parsed?.transitions.some((t) => t.unsignedValue === 0xffffffff)).toBe(true);
  });
});
