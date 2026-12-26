import type {
  OptimizationMove,
  OptimizationResult,
  ParsedInstruction,
  SimulationConfig,
} from '../types/rv32i';
import { assemble } from './assembler';
import { simulatePipeline } from './simulator';

interface SourceTokenLine {
  kind: 'passthrough' | 'instruction';
  text: string;
  lineNumber: number;
  labelPrefix?: string;
  instruction?: ParsedInstruction;
}

interface DagEdge {
  to: number;
  latency: number;
}

function areArchitecturalStatesEqual(
  regsA: number[],
  memA: Record<number, number>,
  regsB: number[],
  memB: Record<number, number>,
): boolean {
  if (regsA.length !== regsB.length) {
    return false;
  }
  for (let i = 0; i < regsA.length; i++) {
    if ((regsA[i] | 0) !== (regsB[i] | 0)) {
      return false;
    }
  }
  const allAddresses = new Set([...Object.keys(memA), ...Object.keys(memB)]);
  for (const addrKey of allAddresses) {
    const addr = Number(addrKey);
    if (((memA[addr] ?? 0) | 0) !== ((memB[addr] ?? 0) | 0)) {
      return false;
    }
  }
  return true;
}

function isDisjointStaticMemory(
  block: ParsedInstruction[],
  i: number,
  j: number,
): boolean {
  const a = block[i];
  const b = block[j];
  if (a.rs1 === null || b.rs1 === null || a.rs1 !== b.rs1) {
    return false;
  }
  const baseReg = a.rs1;
  // Base register must not be modified between i and j (x0 is always constant 0)
  if (baseReg !== 0) {
    for (let k = i + 1; k < j; k++) {
      if (block[k].writesRd && block[k].rd === baseReg) {
        return false;
      }
    }
  }
  const aStart = a.imm | 0;
  const aEnd = aStart + (a.memWidth || 4);
  const bStart = b.imm | 0;
  const bEnd = bStart + (b.memWidth || 4);
  return aEnd <= bStart || bEnd <= aStart;
}

function readsReg(inst: ParsedInstruction, reg: number): boolean {
  if (reg === 0) return false;
  return (inst.readsRs1 && inst.rs1 === reg) || (inst.readsRs2 && inst.rs2 === reg);
}

function scheduleBasicBlock(
  block: ParsedInstruction[],
  trailingControl: ParsedInstruction | null,
  forwardingEnabled: boolean,
): ParsedInstruction[] {
  const n = block.length;
  if (n <= 1) {
    return [...block];
  }

  const adj: DagEdge[][] = Array.from({ length: n }, () => []);
  const inDegree = new Array<number>(n).fill(0);

  const addEdge = (from: number, to: number, latency: number) => {
    const existing = adj[from].find((e) => e.to === to);
    if (existing) {
      if (latency > existing.latency) {
        existing.latency = latency;
      }
      return;
    }
    adj[from].push({ to, latency });
    inDegree[to]++;
  };

  const aluLatency = forwardingEnabled ? 1 : 3;
  const loadLatency = forwardingEnabled ? 2 : 3;

  for (let i = 0; i < n; i++) {
    const a = block[i];
    for (let j = i + 1; j < n; j++) {
      const b = block[j];

      // 1. RAW (True Data Dependency): a writes rd -> b reads rd
      if (a.writesRd && a.rd !== null && readsReg(b, a.rd)) {
        addEdge(i, j, a.memRead ? loadLatency : aluLatency);
      }

      // 2. WAR (Anti-Dependency): a reads reg -> b writes reg
      if (b.writesRd && b.rd !== null && readsReg(a, b.rd)) {
        addEdge(i, j, 1);
      }

      // 3. WAW (Output Dependency): a writes rd -> b writes same rd
      if (a.writesRd && b.writesRd && a.rd !== null && a.rd === b.rd) {
        addEdge(i, j, 1);
      }

      // 4. Memory Ordering Dependency (preserve alias order for SW/LW unless provably disjoint)
      const bothMem = (a.memRead || a.memWrite) && (b.memRead || b.memWrite);
      const anyWrite = a.memWrite || b.memWrite;
      if (bothMem && anyWrite && !isDisjointStaticMemory(block, i, j)) {
        addEdge(i, j, 1);
      }

      // 5. Keep explicit NOPs anchored relative to surrounding instructions only if needed?
      // Actually allow independent instructions to move around explicit NOPs freely.
    }
  }

  // Compute critical-path height from each node to block exit (including trailing control op)
  const height = new Array<number>(n).fill(1);
  for (let i = n - 1; i >= 0; i--) {
    const instI = block[i];
    let h = 1;
    // Extra priority if this instruction feeds the trailing branch/jump
    if (
      trailingControl &&
      instI.writesRd &&
      instI.rd !== null &&
      readsReg(trailingControl, instI.rd)
    ) {
      h = Math.max(h, instI.memRead ? loadLatency + 1 : aluLatency + 1);
    }
    for (const edge of adj[i]) {
      h = Math.max(h, edge.latency + height[edge.to]);
    }
    height[i] = h;
  }

  // Heuristic list scheduling
  const scheduled = new Array<boolean>(n).fill(false);
  const readyTime = new Array<number>(n).fill(0);
  const order: number[] = [];
  let currentTime = 0;

  while (order.length < n) {
    const available: number[] = [];
    for (let i = 0; i < n; i++) {
      if (!scheduled[i] && inDegree[i] === 0) {
        available.push(i);
      }
    }

    if (available.length === 0) {
      // Safety fallback (DAG is strictly acyclic since i < j)
      break;
    }

    // Separate instructions that can issue now with zero stall
    let candidates = available.filter((idx) => readyTime[idx] <= currentTime);
    if (candidates.length === 0) {
      // Unavoidable pipeline stall: advance to earliest ready time
      const minReady = Math.min(...available.map((idx) => readyTime[idx]));
      currentTime = minReady;
      candidates = available.filter((idx) => readyTime[idx] <= currentTime);
    }

    // Rank candidates:
    // 1) Highest critical-path height (schedules LW and long latency chains early)
    // 2) Prefer LW over ALU when heights tie so its delay slot can be filled
    // 3) Preserve original program order on ties (minimal churn)
    candidates.sort((a, b) => {
      if (height[b] !== height[a]) return height[b] - height[a];
      if (block[a].memRead !== block[b].memRead) return block[a].memRead ? -1 : 1;
      return a - b;
    });

    const chosen = candidates[0];
    scheduled[chosen] = true;
    order.push(chosen);

    for (const edge of adj[chosen]) {
      inDegree[edge.to]--;
      const earliest = currentTime + edge.latency;
      if (earliest > readyTime[edge.to]) {
        readyTime[edge.to] = earliest;
      }
    }

    currentTime++;
  }

  return order.map((idx) => block[idx]);
}

function formatInstructionLine(inst: ParsedInstruction, indent: string): string {
  const commentSuffix = inst.comment ? `  ${inst.comment}` : '';
  return `${indent}${inst.raw}${commentSuffix}`;
}

/**
 * Basic-block DAG instruction scheduler (optimizer) for RV32I pipelines.
 * Reorders independent instructions within each basic block to fill Load-Use
 * and RAW hazard delay slots, then runs the real simulator on both programs
 * to verify 100% architectural equivalence (registers + data memory) and
 * measure exact before/after CPI improvement.
 */
export function optimizeAssembly(
  source: string,
  config: SimulationConfig,
): OptimizationResult {
  const originalAsm = assemble(source);
  if (!originalAsm.success || originalAsm.instructions.length === 0) {
    const emptyMetrics = {
      cycle: 0,
      instructionsRetired: 0,
      stallCycles: 0,
      flushEvents: 0,
      squashedInstructions: 0,
      forwardingCount: 0,
      cpi: 0,
    };
    return {
      optimizedCode: source,
      changed: false,
      moves: [],
      summary: 'Cannot optimize: fix assembly syntax errors first.',
      equivalenceVerified: true,
      before: emptyMetrics,
      after: emptyMetrics,
      cyclesSaved: 0,
      stallsSaved: 0,
      speedupPercent: 0,
    };
  }

  const beforeTrace = simulatePipeline(originalAsm.instructions, config);

  // Map 1-based source line numbers to assembled instructions
  const instByLine = new Map<number, ParsedInstruction>();
  for (const inst of originalAsm.instructions) {
    instByLine.set(inst.line, inst);
  }

  const lines = source.split(/\r?\n/);
  const tokens: SourceTokenLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const line = lines[i];
    const inst = instByLine.get(lineNumber);

    if (!inst) {
      tokens.push({ kind: 'passthrough', text: line, lineNumber });
      continue;
    }

    // Detect if this line also starts with a label (e.g., "loop: ADD x1, x2, x3")
    const codeBeforeComment = line.split(/#|\/\//)[0];
    const colonIdx = codeBeforeComment.indexOf(':');
    if (colonIdx !== -1 && !/\s/.test(codeBeforeComment.slice(0, colonIdx).trim())) {
      const labelPrefix = codeBeforeComment.slice(0, colonIdx + 1).trim();
      tokens.push({
        kind: 'passthrough',
        text: labelPrefix,
        lineNumber,
      });
      tokens.push({
        kind: 'instruction',
        text: line,
        lineNumber,
        labelPrefix,
        instruction: inst,
      });
    } else {
      tokens.push({
        kind: 'instruction',
        text: line,
        lineNumber,
        instruction: inst,
      });
    }
  }

  // Partition into basic blocks (bounded only by labels and branch/jump instructions)
  const outputLines: string[] = [];
  const moves: OptimizationMove[] = [];
  let currentBlock: { inst: ParsedInstruction; indent: string; leadingComments: string[] }[] = [];
  let pendingMidBlockComments: string[] = [];

  const flushBlock = (trailingControl: ParsedInstruction | null) => {
    if (currentBlock.length === 0) {
      if (pendingMidBlockComments.length > 0) {
        outputLines.push(...pendingMidBlockComments);
        pendingMidBlockComments = [];
      }
      return;
    }

    const origInsts = currentBlock.map((b) => b.inst);
    const metaByLine = new Map<number, { indent: string; leadingComments: string[] }>();
    for (const item of currentBlock) {
      metaByLine.set(item.inst.line, {
        indent: item.indent,
        leadingComments: item.leadingComments,
      });
    }

    const scheduled = scheduleBasicBlock(origInsts, trailingControl, config.forwardingEnabled);

    // Record meaningful instruction moves for UI explanation
    const origPos = new Map<number, number>();
    origInsts.forEach((inst, idx) => origPos.set(inst.line, idx));

    scheduled.forEach((inst, newIdx) => {
      const oldIdx = origPos.get(inst.line) ?? newIdx;
      if (newIdx < oldIdx) {
        const displaced = origInsts[newIdx];
        const reason = config.forwardingEnabled
          ? `Moved ahead of "${displaced.display}" to fill a Load-Use delay slot without violating data dependencies.`
          : `Moved ahead of "${displaced.display}" to hide RAW pipeline latency while forwarding is disabled.`;
        moves.push({
          instructionText: inst.display,
          originalLine: inst.line,
          reason,
        });
      }
      const meta = metaByLine.get(inst.line);
      if (meta && meta.leadingComments.length > 0) {
        outputLines.push(...meta.leadingComments);
      }
      outputLines.push(formatInstructionLine(inst, meta?.indent ?? ''));
    });

    if (pendingMidBlockComments.length > 0) {
      outputLines.push(...pendingMidBlockComments);
      pendingMidBlockComments = [];
    }

    currentBlock = [];
  };

  for (const tok of tokens) {
    if (tok.kind === 'passthrough') {
      const trimmed = tok.text.trim();
      const isLabelLine = /^[A-Za-z_][A-Za-z0-9_]*:$/.test(trimmed);
      if (isLabelLine) {
        flushBlock(null);
        outputLines.push(tok.text);
      } else if (currentBlock.length === 0) {
        outputLines.push(tok.text);
      } else if (trimmed.length > 0) {
        // Keep mid-block comments without breaking the basic block
        pendingMidBlockComments.push(tok.text);
      }
      continue;
    }

    const inst = tok.instruction!;
    const leadingMatch = /^(\s*)/.exec(tok.text);
    const indent = tok.labelPrefix ? '    ' : (leadingMatch?.[1] ?? '');

    if (inst.isBranch || inst.isJump || inst.isFence || inst.isSystemHalt) {
      flushBlock(inst.isBranch || inst.isJump ? inst : null);
      outputLines.push(formatInstructionLine(inst, indent));
    } else {
      currentBlock.push({
        inst,
        indent,
        leadingComments: pendingMidBlockComments,
      });
      pendingMidBlockComments = [];
    }
  }
  flushBlock(null);

  const candidateCode = outputLines.join('\n');
  const afterAsm = assemble(candidateCode);

  if (!afterAsm.success) {
    return {
      optimizedCode: source,
      changed: false,
      moves: [],
      summary: 'No safe instruction reordering found for this program.',
      equivalenceVerified: true,
      before: beforeTrace.finalMetrics,
      after: beforeTrace.finalMetrics,
      cyclesSaved: 0,
      stallsSaved: 0,
      speedupPercent: 0,
    };
  }

  const afterTrace = simulatePipeline(afterAsm.instructions, config);
  const equivalenceVerified = areArchitecturalStatesEqual(
    beforeTrace.finalRegisters,
    beforeTrace.finalMemory,
    afterTrace.finalRegisters,
    afterTrace.finalMemory,
  );

  const cyclesSaved = beforeTrace.finalMetrics.cycle - afterTrace.finalMetrics.cycle;
  const stallsSaved = beforeTrace.finalMetrics.stallCycles - afterTrace.finalMetrics.stallCycles;

  // Only adopt the schedule if it strictly improves cycle/stall count and passes equivalence check
  if (!equivalenceVerified || (cyclesSaved <= 0 && stallsSaved <= 0)) {
    return {
      optimizedCode: source,
      changed: false,
      moves: [],
      summary:
        beforeTrace.finalMetrics.stallCycles === 0
          ? 'Pipeline already has 0 stall cycles—no instruction rescheduling needed.'
          : 'No legal intra-block reordering can further reduce stalls without altering program dependencies.',
      equivalenceVerified,
      before: beforeTrace.finalMetrics,
      after: beforeTrace.finalMetrics,
      cyclesSaved: 0,
      stallsSaved: 0,
      speedupPercent: 0,
    };
  }

  const speedupPercent =
    beforeTrace.finalMetrics.cycle > 0
      ? Number(((cyclesSaved / beforeTrace.finalMetrics.cycle) * 100).toFixed(1))
      : 0;

  return {
    optimizedCode: candidateCode,
    changed: true,
    moves,
    summary: `Eliminated ${stallsSaved} stall cycle(s) and saved ${cyclesSaved} total cycle(s) (${speedupPercent}% faster, CPI ${beforeTrace.finalMetrics.cpi.toFixed(2)} → ${afterTrace.finalMetrics.cpi.toFixed(2)}). Architectural equivalence verified.`,
    equivalenceVerified,
    before: beforeTrace.finalMetrics,
    after: afterTrace.finalMetrics,
    cyclesSaved,
    stallsSaved,
    speedupPercent,
  };
}
