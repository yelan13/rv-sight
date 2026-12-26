import type { SimulationTrace } from '../types/rv32i';
import { toUnsigned32Binary } from './registers';

interface VcdSignalDef {
  name: string;
  width: number;
  id: string;
}

/**
 * Generate printable IEEE 1364 VCD identifier codes using ASCII 33 ('!') to 126 ('~').
 */
function makeVcdId(index: number): string {
  const BASE = 94;
  const OFFSET = 33;
  let n = index;
  let result = '';
  do {
    result = String.fromCharCode(OFFSET + (n % BASE)) + result;
    n = Math.floor(n / BASE) - 1;
  } while (n >= 0);
  return result;
}

function formatVcdValue(width: number, value: number, id: string): string {
  if (width === 1) {
    return `${value ? '1' : '0'}${id}`;
  }
  return `b${toUnsigned32Binary(value)} ${id}`;
}

/**
 * Export a real simulation trace to an IEEE 1364-2001 compliant .vcd waveform file
 * ready to open directly in GTKWave.
 *
 * Conventions:
 * - Timescale: 1ns
 * - Clock period: 10ns (rising edge at 10*k ns, falling edge at 10*k + 5 ns)
 * - 1-bit scalars: `0<id>` / `1<id>` (no whitespace)
 * - 32-bit buses:  `b<32-bit unsigned binary> <id>` (single space before id)
 */
export function exportTraceToVcd(trace: SimulationTrace, generatedAt?: Date): string {
  const timestamp = (generatedAt ?? new Date()).toISOString();
  const lines: string[] = [];

  // Identify active registers (any non-zero or written register during simulation)
  const activeRegSet = new Set<number>();
  for (const snap of trace.snapshots) {
    for (const regIdx of snap.changedRegisters) {
      if (regIdx > 0) activeRegSet.add(regIdx);
    }
    for (let r = 1; r < 32; r++) {
      if ((snap.registers[r] | 0) !== 0) {
        activeRegSet.add(r);
      }
    }
  }
  const activeRegs = Array.from(activeRegSet).sort((a, b) => a - b);

  // Register VCD signals
  let idCounter = 0;
  const defs: VcdSignalDef[] = [];
  const addSignal = (name: string, width: number): VcdSignalDef => {
    const def: VcdSignalDef = { name, width, id: makeVcdId(idCounter++) };
    defs.push(def);
    return def;
  };

  const clkSig = addSignal('clk', 1);
  const pcSig = addSignal('pc', 32);
  const stallSig = addSignal('stall', 1);
  const flushSig = addSignal('flush', 1);
  const fwdExSig = addSignal('fwd_ex_ex', 1);
  const fwdMemSig = addSignal('fwd_mem_ex', 1);

  const ifValidSig = addSignal('if_valid', 1);
  const idValidSig = addSignal('id_valid', 1);
  const exValidSig = addSignal('ex_valid', 1);
  const memValidSig = addSignal('mem_valid', 1);
  const wbValidSig = addSignal('wb_valid', 1);

  const ifPcSig = addSignal('if_pc', 32);
  const idPcSig = addSignal('id_pc', 32);
  const exPcSig = addSignal('ex_pc', 32);
  const memPcSig = addSignal('mem_pc', 32);
  const wbPcSig = addSignal('wb_pc', 32);

  const retiredSig = addSignal('instructions_retired', 32);

  const regSigs = activeRegs.map((regIdx) => ({
    regIdx,
    def: addSignal(`reg_x${regIdx}`, 32),
  }));

  // Header
  lines.push('$date');
  lines.push(`   ${timestamp}`);
  lines.push('$end');
  lines.push('$version');
  lines.push('   RV-Sight 1.0 (RISC-V RV32I 5-Stage Pipeline Simulator)');
  lines.push('$end');
  lines.push('$timescale');
  lines.push('   1ns');
  lines.push('$end');
  lines.push('$scope module rv_sight_top $end');

  for (const def of defs) {
    lines.push(`$var wire ${def.width} ${def.id} ${def.name} $end`);
  }

  lines.push('$upscope $end');
  lines.push('$enddefinitions $end');

  if (trace.snapshots.length === 0) {
    lines.push('#0');
    lines.push('$dumpvars');
    for (const def of defs) {
      lines.push(formatVcdValue(def.width, 0, def.id));
    }
    lines.push('$end');
    return `${lines.join('\n')}\n`;
  }

  // Value tracking for delta emission after #0
  const lastValues = new Map<string, string>();

  const extractSignalMap = (snapIndex: number): Array<{ def: VcdSignalDef; val: number }> => {
    const snap = trace.snapshots[snapIndex];
    const hasExFwd = snap.forwardingPaths.some((p) => p.from === 'EX_MEM') ? 1 : 0;
    const hasMemFwd = snap.forwardingPaths.some((p) => p.from === 'MEM_WB') ? 1 : 0;

    const entries: Array<{ def: VcdSignalDef; val: number }> = [
      { def: pcSig, val: snap.pc },
      { def: stallSig, val: snap.stalled ? 1 : 0 },
      { def: flushSig, val: snap.flushed ? 1 : 0 },
      { def: fwdExSig, val: hasExFwd },
      { def: fwdMemSig, val: hasMemFwd },
      { def: ifValidSig, val: snap.stages.IF.status === 'VALID' ? 1 : 0 },
      { def: idValidSig, val: snap.stages.ID.status === 'VALID' ? 1 : 0 },
      { def: exValidSig, val: snap.stages.EX.status === 'VALID' ? 1 : 0 },
      { def: memValidSig, val: snap.stages.MEM.status === 'VALID' ? 1 : 0 },
      { def: wbValidSig, val: snap.stages.WB.status === 'VALID' ? 1 : 0 },
      { def: ifPcSig, val: snap.stages.IF.pc ?? 0 },
      { def: idPcSig, val: snap.stages.ID.pc ?? 0 },
      { def: exPcSig, val: snap.stages.EX.pc ?? 0 },
      { def: memPcSig, val: snap.stages.MEM.pc ?? 0 },
      { def: wbPcSig, val: snap.stages.WB.pc ?? 0 },
      { def: retiredSig, val: snap.metrics.instructionsRetired },
    ];

    for (const { regIdx, def } of regSigs) {
      entries.push({ def, val: snap.registers[regIdx] | 0 });
    }

    return entries;
  };

  for (let i = 0; i < trace.snapshots.length; i++) {
    const tRise = i * 10;
    const tFall = tRise + 5;
    const values = extractSignalMap(i);

    if (i === 0) {
      lines.push(`#${tRise}`);
      lines.push('$dumpvars');
      const clkHigh = formatVcdValue(1, 1, clkSig.id);
      lines.push(clkHigh);
      lastValues.set(clkSig.id, clkHigh);

      for (const { def, val } of values) {
        const encoded = formatVcdValue(def.width, val, def.id);
        lines.push(encoded);
        lastValues.set(def.id, encoded);
      }
      lines.push('$end');
    } else {
      lines.push(`#${tRise}`);
      const clkHigh = formatVcdValue(1, 1, clkSig.id);
      lines.push(clkHigh);
      lastValues.set(clkSig.id, clkHigh);

      for (const { def, val } of values) {
        const encoded = formatVcdValue(def.width, val, def.id);
        if (lastValues.get(def.id) !== encoded) {
          lines.push(encoded);
          lastValues.set(def.id, encoded);
        }
      }
    }

    // Half-cycle falling clock edge
    lines.push(`#${tFall}`);
    const clkLow = formatVcdValue(1, 0, clkSig.id);
    lines.push(clkLow);
    lastValues.set(clkSig.id, clkLow);
  }

  // Final timestamp so the last clock low half-period renders in full width
  lines.push(`#${trace.snapshots.length * 10}`);

  return `${lines.join('\n')}\n`;
}

export interface ParsedVcdTransition {
  time: number;
  /** Raw binary string ("0"/"1" for 1-bit scalars, 32-bit binary for vectors) */
  bits: string;
  /** Unsigned 32-bit integer value */
  unsignedValue: number;
}

export interface ParsedVcdSignal {
  id: string;
  name: string;
  width: number;
  transitions: ParsedVcdTransition[];
}

export interface ParsedVcdData {
  timescale: string;
  endTime: number;
  signals: ParsedVcdSignal[];
}

/**
 * Parse an IEEE 1364-2001 VCD text payload back into structured signal timelines
 * for the built-in browser Waveform Preview (ensuring preview renders directly
 * from the exact exported VCD artifact with zero mock data).
 */
export function parseVcdForPreview(vcdText: string): ParsedVcdData {
  const lines = vcdText.split(/\r?\n/);
  const signals: ParsedVcdSignal[] = [];
  const signalById = new Map<string, ParsedVcdSignal>();

  let timescale = '1ns';
  let inTimescale = false;
  let inBody = false;
  let currentTime = 0;
  let endTime = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (!inBody) {
      if (line === '$timescale') {
        inTimescale = true;
        continue;
      }
      if (inTimescale) {
        if (line === '$end') {
          inTimescale = false;
        } else {
          timescale = line;
        }
        continue;
      }
      const varMatch = /^\$var\s+\w+\s+(\d+)\s+([!-~]+)\s+(\S+)\s+\$end$/.exec(line);
      if (varMatch) {
        const sig: ParsedVcdSignal = {
          width: Number.parseInt(varMatch[1], 10),
          id: varMatch[2],
          name: varMatch[3],
          transitions: [],
        };
        signals.push(sig);
        signalById.set(sig.id, sig);
        continue;
      }
      if (line === '$enddefinitions $end') {
        inBody = true;
      }
      continue;
    }

    if (line === '$dumpvars' || line === '$end') {
      continue;
    }
    if (line.startsWith('#')) {
      const ts = Number.parseInt(line.slice(1), 10);
      if (!Number.isNaN(ts)) {
        currentTime = ts;
        if (ts > endTime) endTime = ts;
      }
      continue;
    }

    if (line.startsWith('b')) {
      const vecMatch = /^b([01]+)\s+([!-~]+)$/.exec(line);
      if (vecMatch) {
        const bits = vecMatch[1];
        const sig = signalById.get(vecMatch[2]);
        if (sig) {
          sig.transitions.push({
            time: currentTime,
            bits,
            unsignedValue: Number.parseInt(bits, 2) >>> 0,
          });
        }
      }
      continue;
    }

    const scalarMatch = /^([01])([!-~]+)$/.exec(line);
    if (scalarMatch) {
      const bit = scalarMatch[1];
      const sig = signalById.get(scalarMatch[2]);
      if (sig) {
        sig.transitions.push({
          time: currentTime,
          bits: bit,
          unsignedValue: bit === '1' ? 1 : 0,
        });
      }
    }
  }

  return { timescale, endTime, signals };
}

