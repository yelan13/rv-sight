import type {
  CycleSnapshot,
  ForwardingPath,
  HaltReason,
  HazardEvent,
  ParsedInstruction,
  PipelineStage,
  SimulationConfig,
  SimulationMetrics,
  SimulationTrace,
  SlotStatus,
  StageSlot,
  TimelineRow,
} from '../types/rv32i';
import { formatHex32, formatRegister } from './registers';

interface IfIdLatch {
  valid: boolean;
  status: SlotStatus;
  inst: ParsedInstruction | null;
  instanceId: number | null;
  pc: number | null;
}

interface IdExLatch {
  valid: boolean;
  status: SlotStatus;
  inst: ParsedInstruction | null;
  instanceId: number | null;
  pc: number | null;
  rs1Val: number;
  rs2Val: number;
  imm: number;
}

interface ExMemLatch {
  valid: boolean;
  status: SlotStatus;
  inst: ParsedInstruction | null;
  instanceId: number | null;
  pc: number | null;
  aluResult: number;
  storeData: number;
  branchTaken: boolean;
  branchTarget: number;
}

interface MemWbLatch {
  valid: boolean;
  status: SlotStatus;
  inst: ParsedInstruction | null;
  instanceId: number | null;
  pc: number | null;
  aluResult: number;
  memData: number;
  writeValue: number;
}

function emptyIfId(status: SlotStatus = 'EMPTY'): IfIdLatch {
  return { valid: false, status, inst: null, instanceId: null, pc: null };
}

function emptyIdEx(status: SlotStatus = 'EMPTY'): IdExLatch {
  return {
    valid: false,
    status,
    inst: null,
    instanceId: null,
    pc: null,
    rs1Val: 0,
    rs2Val: 0,
    imm: 0,
  };
}

function emptyExMem(status: SlotStatus = 'EMPTY'): ExMemLatch {
  return {
    valid: false,
    status,
    inst: null,
    instanceId: null,
    pc: null,
    aluResult: 0,
    storeData: 0,
    branchTaken: false,
    branchTarget: 0,
  };
}

function emptyMemWb(status: SlotStatus = 'EMPTY'): MemWbLatch {
  return {
    valid: false,
    status,
    inst: null,
    instanceId: null,
    pc: null,
    aluResult: 0,
    memData: 0,
    writeValue: 0,
  };
}

function alignWordBase(byteAddr: number): number {
  return ((byteAddr >>> 0) & ~3) >>> 0;
}

function readByte(byteMem: Map<number, number>, byteAddr: number): number {
  return byteMem.get(byteAddr >>> 0) ?? 0;
}

function writeByte(
  byteMem: Map<number, number>,
  touchedWords: Set<number>,
  byteAddr: number,
  byteVal: number,
): number {
  const uAddr = byteAddr >>> 0;
  byteMem.set(uAddr, byteVal & 0xff);
  const wordBase = alignWordBase(uAddr);
  touchedWords.add(wordBase);
  return wordBase;
}

function readMemory(
  byteMem: Map<number, number>,
  byteAddr: number,
  width: 1 | 2 | 4,
  signed: boolean,
): number {
  const b0 = readByte(byteMem, byteAddr);
  if (width === 1) {
    return signed ? (b0 << 24) >> 24 : b0 & 0xff;
  }
  const b1 = readByte(byteMem, (byteAddr + 1) >>> 0);
  if (width === 2) {
    const u16 = b0 | (b1 << 8);
    return signed ? (u16 << 16) >> 16 : u16 & 0xffff;
  }
  const b2 = readByte(byteMem, (byteAddr + 2) >>> 0);
  const b3 = readByte(byteMem, (byteAddr + 3) >>> 0);
  return (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) | 0;
}

function writeMemory(
  byteMem: Map<number, number>,
  touchedWords: Set<number>,
  byteAddr: number,
  width: 1 | 2 | 4,
  value: number,
): number[] {
  const changedWords = new Set<number>();
  for (let i = 0; i < width; i++) {
    const wb = writeByte(
      byteMem,
      touchedWords,
      (byteAddr + i) >>> 0,
      (value >>> (i * 8)) & 0xff,
    );
    changedWords.add(wb);
  }
  return Array.from(changedWords);
}

function snapshotWordMemory(
  byteMem: Map<number, number>,
  touchedWords: Set<number>,
): Record<number, number> {
  const out: Record<number, number> = {};
  for (const wordAddr of touchedWords) {
    out[wordAddr] = readMemory(byteMem, wordAddr, 4, true);
  }
  return out;
}

function executeAluAndBranch(
  inst: ParsedInstruction,
  rs1Val: number,
  rs2Val: number,
): {
  aluResult: number;
  storeData: number;
  branchTaken: boolean;
  branchTarget: number;
  systemHalt: boolean;
} {
  const a = rs1Val | 0;
  const b = rs2Val | 0;
  const imm = inst.imm | 0;

  let aluResult = 0;
  let storeData = b;
  let branchTaken = false;
  let branchTarget = 0;
  let systemHalt = false;

  switch (inst.opcode) {
    case 'ADD':
      aluResult = (a + b) | 0;
      break;
    case 'SUB':
      aluResult = (a - b) | 0;
      break;
    case 'AND':
      aluResult = (a & b) | 0;
      break;
    case 'OR':
      aluResult = (a | b) | 0;
      break;
    case 'XOR':
      aluResult = (a ^ b) | 0;
      break;
    case 'SLT':
      aluResult = a < b ? 1 : 0;
      break;
    case 'SLTU':
      aluResult = (a >>> 0) < (b >>> 0) ? 1 : 0;
      break;
    case 'SLL':
      aluResult = (a << (b & 0x1f)) | 0;
      break;
    case 'SRL':
      aluResult = (a >>> (b & 0x1f)) | 0;
      break;
    case 'SRA':
      aluResult = (a >> (b & 0x1f)) | 0;
      break;
    case 'ADDI':
      aluResult = (a + imm) | 0;
      break;
    case 'ANDI':
      aluResult = (a & imm) | 0;
      break;
    case 'ORI':
      aluResult = (a | imm) | 0;
      break;
    case 'XORI':
      aluResult = (a ^ imm) | 0;
      break;
    case 'SLTI':
      aluResult = a < imm ? 1 : 0;
      break;
    case 'SLTIU':
      // RV32I spec: sign-extend 12-bit immediate to 32-bit, then compare as unsigned
      aluResult = (a >>> 0) < (imm >>> 0) ? 1 : 0;
      break;
    case 'SLLI':
      aluResult = (a << (imm & 0x1f)) | 0;
      break;
    case 'SRLI':
      aluResult = (a >>> (imm & 0x1f)) | 0;
      break;
    case 'SRAI':
      aluResult = (a >> (imm & 0x1f)) | 0;
      break;
    case 'LUI':
      // U-type: low 12 bits guaranteed zero
      aluResult = (imm & ~0xfff) | 0;
      break;
    case 'AUIPC':
      aluResult = (inst.pc + (imm & ~0xfff)) | 0;
      break;
    case 'LB':
    case 'LH':
    case 'LW':
    case 'LBU':
    case 'LHU':
      aluResult = (a + imm) | 0;
      break;
    case 'SB':
    case 'SH':
    case 'SW':
      aluResult = (a + imm) | 0;
      storeData = b;
      break;
    case 'BEQ':
      branchTaken = a === b;
      branchTarget = inst.targetPc ?? ((inst.pc + imm) | 0);
      break;
    case 'BNE':
      branchTaken = a !== b;
      branchTarget = inst.targetPc ?? ((inst.pc + imm) | 0);
      break;
    case 'BLT':
      branchTaken = a < b;
      branchTarget = inst.targetPc ?? ((inst.pc + imm) | 0);
      break;
    case 'BGE':
      branchTaken = a >= b;
      branchTarget = inst.targetPc ?? ((inst.pc + imm) | 0);
      break;
    case 'BLTU':
      branchTaken = (a >>> 0) < (b >>> 0);
      branchTarget = inst.targetPc ?? ((inst.pc + imm) | 0);
      break;
    case 'BGEU':
      branchTaken = (a >>> 0) >= (b >>> 0);
      branchTarget = inst.targetPc ?? ((inst.pc + imm) | 0);
      break;
    case 'JAL':
      aluResult = (inst.pc + 4) | 0;
      branchTaken = true;
      branchTarget = inst.targetPc ?? ((inst.pc + imm) | 0);
      break;
    case 'JALR':
      aluResult = (inst.pc + 4) | 0;
      branchTaken = true;
      // RV32I spec: clear least-significant bit of computed target address
      branchTarget = ((a + imm) & ~1) | 0;
      break;
    case 'FENCE':
    case 'NOP':
      aluResult = 0;
      break;
    case 'ECALL':
    case 'EBREAK':
      aluResult = 0;
      systemHalt = true;
      break;
  }

  return { aluResult, storeData, branchTaken, branchTarget, systemHalt };
}

function makeSlot(
  stage: PipelineStage,
  status: SlotStatus,
  inst: ParsedInstruction | null,
  instanceId: number | null,
  pc: number | null,
  detail?: string,
): StageSlot {
  return { stage, status, instruction: inst, instanceId, pc, detail };
}

/**
 * Educational 5-stage RV32I pipeline model (IF -> ID -> EX -> MEM -> WB;
 * no caches, static predict-not-taken branch resolution in EX).
 *
 * Key hardware guarantees:
 * - Split-cycle register file: WB writes in the first half of the cycle before ID reads.
 * - Register x0 is hardwired to 0.
 * - Full forwarding (EX/MEM -> EX with priority over MEM/WB -> EX) covers rs1 and rs2
 *   for R-type, branches, and SW (both base address rs1 and store value rs2).
 * - With forwarding enabled, only Load-Use hazards trigger a 1-cycle stall bubble.
 * - With forwarding disabled, all RAW dependencies against EX or MEM trigger stalls.
 * - Static predict-not-taken: branches/JAL resolve in EX and flush wrong-path IF & ID ops.
 * - Instructions retired strictly counts valid architectural instructions completing WB.
 */
export function simulatePipeline(
  instructions: ParsedInstruction[],
  config: SimulationConfig,
): SimulationTrace {
  const maxCycles = config.maxCycles ?? 500;
  const forwardingEnabled = config.forwardingEnabled;

  // Architectural register file (signed 32-bit integers, x0 hardwired to 0)
  const regs = new Array<number>(32).fill(0);
  if (config.initialRegisters) {
    for (const [regStr, val] of Object.entries(config.initialRegisters)) {
      const idx = Number.parseInt(regStr, 10);
      if (idx >= 1 && idx <= 31) {
        regs[idx] = val | 0;
      }
    }
  }

  // Byte-addressed little-endian sparse data memory (32-bit unsigned byte address -> uint8)
  const byteMemory = new Map<number, number>();
  const touchedWordAddrs = new Set<number>();
  if (config.initialMemory) {
    for (const [addrStr, val] of Object.entries(config.initialMemory)) {
      const baseAddr = alignWordBase(Number.parseInt(addrStr, 10));
      writeMemory(byteMemory, touchedWordAddrs, baseAddr, 4, val | 0);
    }
  }

  let pc = 0;
  let ifId: IfIdLatch = emptyIfId();
  let idEx: IdExLatch = emptyIdEx();
  let exMem: ExMemLatch = emptyExMem();
  let memWb: MemWbLatch = emptyMemWb();

  const snapshots: CycleSnapshot[] = [];
  const timeline: TimelineRow[] = [];
  const timelineMap = new Map<number, TimelineRow>();
  const allHazards: HazardEvent[] = [];

  let nextInstanceId = 1;
  let cycle = 0;
  let instructionsRetired = 0;
  let stallCycles = 0;
  let flushEvents = 0;
  let squashedInstructions = 0;
  let forwardingCount = 0;
  let hazardSeq = 1;
  let fetchHalted = false;
  let haltReason: HaltReason | null = null;
  let haltDetail: string | null = null;

  const isPcInBounds = (addr: number): boolean =>
    addr >= 0 && addr % 4 === 0 && addr / 4 < instructions.length;

  const isPipelineEmpty = (): boolean =>
    !ifId.valid && !idEx.valid && !exMem.valid && !memWb.valid;

  while (cycle < maxCycles) {
    if (instructions.length === 0) {
      break;
    }
    if (cycle > 0 && (fetchHalted || !isPcInBounds(pc)) && isPipelineEmpty()) {
      break;
    }

    cycle++;
    const currentCycleHazards: HazardEvent[] = [];
    const currentCycleForwards: ForwardingPath[] = [];
    const changedRegisters: number[] = [];
    const changedMemoryAddresses: number[] = [];

    // =========================================================================
    // 1. WB STAGE (First half of cycle: writes register file before ID reads)
    // =========================================================================
    let wbDetail: string | undefined;
    if (memWb.valid && memWb.inst) {
      const wbInst = memWb.inst;
      if (wbInst.writesRd && wbInst.rd !== null && wbInst.rd !== 0) {
        regs[wbInst.rd] = memWb.writeValue | 0;
        changedRegisters.push(wbInst.rd);
        wbDetail = `${formatRegister(wbInst.rd)} <- ${regs[wbInst.rd]}`;
      } else if (wbInst.isSystemHalt) {
        wbDetail = `Halted (${wbInst.opcode})`;
      } else {
        wbDetail = wbInst.memWrite ? 'Store Complete' : 'Retired';
      }
      regs[0] = 0; // Hardwire x0 = 0
      instructionsRetired++;
      if (memWb.instanceId !== null) {
        const row = timelineMap.get(memWb.instanceId);
        if (row) {
          row.cells[cycle] = 'WB';
        }
      }
    } else if (memWb.status === 'BUBBLE') {
      wbDetail = 'Bubble';
    } else if (memWb.status === 'FLUSH') {
      wbDetail = 'Flushed';
    }

    const wbSlot = makeSlot('WB', memWb.status, memWb.inst, memWb.instanceId, memWb.pc, wbDetail);

    // =========================================================================
    // 2. MEM STAGE
    // =========================================================================
    let nextMemWb: MemWbLatch;
    let memDetail: string | undefined;

    if (exMem.valid && exMem.inst) {
      const memInst = exMem.inst;
      const byteAddr = exMem.aluResult >>> 0;
      let memData = 0;
      let writeValue = exMem.aluResult | 0;

      if (memInst.memRead && memInst.memWidth !== 0) {
        memData = readMemory(byteMemory, byteAddr, memInst.memWidth, memInst.memSigned);
        writeValue = memData;
        memDetail = `Read${memInst.memWidth}B [${formatHex32(byteAddr)}] = ${memData}`;
      } else if (memInst.memWrite && memInst.memWidth !== 0) {
        const affectedWords = writeMemory(
          byteMemory,
          touchedWordAddrs,
          byteAddr,
          memInst.memWidth,
          exMem.storeData | 0,
        );
        changedMemoryAddresses.push(...affectedWords);
        const mask =
          memInst.memWidth === 1 ? 0xff : memInst.memWidth === 2 ? 0xffff : 0xffffffff;
        const writtenVal =
          memInst.memWidth === 4 ? (exMem.storeData | 0) : (exMem.storeData & mask) >>> 0;
        memDetail = `Write${memInst.memWidth}B [${formatHex32(byteAddr)}] <- ${writtenVal}`;
      } else if (memInst.isSystemHalt) {
        memDetail = `Drain (${memInst.opcode})`;
      } else {
        memDetail = memInst.writesRd ? `Pass ${writeValue}` : 'Pass-through';
      }

      if (exMem.instanceId !== null) {
        const row = timelineMap.get(exMem.instanceId);
        if (row) {
          row.cells[cycle] = 'MEM';
        }
      }

      nextMemWb = {
        valid: true,
        status: 'VALID',
        inst: memInst,
        instanceId: exMem.instanceId,
        pc: exMem.pc,
        aluResult: exMem.aluResult | 0,
        memData,
        writeValue,
      };
    } else {
      nextMemWb = emptyMemWb(exMem.status === 'VALID' ? 'EMPTY' : exMem.status);
      if (exMem.status === 'BUBBLE') memDetail = 'Bubble';
      if (exMem.status === 'FLUSH') memDetail = 'Flushed';
    }

    const memSlot = makeSlot(
      'MEM',
      exMem.status,
      exMem.inst,
      exMem.instanceId,
      exMem.pc,
      memDetail,
    );

    // =========================================================================
    // 3. EX STAGE (With EX/MEM -> EX and MEM/WB -> EX Data Forwarding)
    // =========================================================================
    let nextExMem: ExMemLatch;
    let exDetail: string | undefined;
    let branchTaken = false;
    let branchTarget = 0;
    let systemHaltTriggered = false;

    if (idEx.valid && idEx.inst) {
      const exInst = idEx.inst;
      let effRs1 = idEx.rs1Val | 0;
      let effRs2 = idEx.rs2Val | 0;

      if (forwardingEnabled) {
        // Resolve forwarding for rs1 (EX/MEM has higher priority than MEM/WB)
        if (exInst.readsRs1 && exInst.rs1 !== null && exInst.rs1 !== 0) {
          if (
            exMem.valid &&
            exMem.inst &&
            exMem.inst.writesRd &&
            !exMem.inst.memRead &&
            exMem.inst.rd === exInst.rs1
          ) {
            effRs1 = exMem.aluResult | 0;
            const fwd: ForwardingPath = {
              from: 'EX_MEM',
              to: 'EX_RS1',
              register: exInst.rs1,
              value: effRs1,
              producerInstruction: exMem.inst,
              consumerInstruction: exInst,
            };
            currentCycleForwards.push(fwd);
            forwardingCount++;
            currentCycleHazards.push({
              id: `hz-${hazardSeq++}`,
              cycle,
              type: 'DATA_FORWARDING',
              register: exInst.rs1,
              producerLine: exMem.inst.line,
              consumerLine: exInst.line,
              producerText: exMem.inst.display,
              consumerText: exInst.display,
              title: `EX→EX Forwarding on ${formatRegister(exInst.rs1)}`,
              explanation: `Forwarded ${formatRegister(exInst.rs1)} = ${effRs1} directly from EX/MEM (${exMem.inst.display}) to EX operand rs1 of ${exInst.display}, avoiding a 2-cycle RAW stall.`,
              severity: 'success',
            });
          } else if (
            memWb.valid &&
            memWb.inst &&
            memWb.inst.writesRd &&
            memWb.inst.rd === exInst.rs1
          ) {
            effRs1 = memWb.writeValue | 0;
            const fwd: ForwardingPath = {
              from: 'MEM_WB',
              to: 'EX_RS1',
              register: exInst.rs1,
              value: effRs1,
              producerInstruction: memWb.inst,
              consumerInstruction: exInst,
            };
            currentCycleForwards.push(fwd);
            forwardingCount++;
            currentCycleHazards.push({
              id: `hz-${hazardSeq++}`,
              cycle,
              type: 'DATA_FORWARDING',
              register: exInst.rs1,
              producerLine: memWb.inst.line,
              consumerLine: exInst.line,
              producerText: memWb.inst.display,
              consumerText: exInst.display,
              title: `MEM→EX Forwarding on ${formatRegister(exInst.rs1)}`,
              explanation: `Forwarded ${formatRegister(exInst.rs1)} = ${effRs1} from MEM/WB (${memWb.inst.display}) to EX operand rs1 of ${exInst.display}.`,
              severity: 'success',
            });
          }
        }

        // Resolve forwarding for rs2 (covers R-type, Branches, and SB/SH/SW store data!)
        if (exInst.readsRs2 && exInst.rs2 !== null && exInst.rs2 !== 0) {
          if (
            exMem.valid &&
            exMem.inst &&
            exMem.inst.writesRd &&
            !exMem.inst.memRead &&
            exMem.inst.rd === exInst.rs2
          ) {
            effRs2 = exMem.aluResult | 0;
            const fwd: ForwardingPath = {
              from: 'EX_MEM',
              to: 'EX_RS2',
              register: exInst.rs2,
              value: effRs2,
              producerInstruction: exMem.inst,
              consumerInstruction: exInst,
            };
            currentCycleForwards.push(fwd);
            forwardingCount++;
            const role = exInst.memWrite
              ? `${exInst.opcode} store-data operand rs2`
              : 'EX operand rs2';
            currentCycleHazards.push({
              id: `hz-${hazardSeq++}`,
              cycle,
              type: 'DATA_FORWARDING',
              register: exInst.rs2,
              producerLine: exMem.inst.line,
              consumerLine: exInst.line,
              producerText: exMem.inst.display,
              consumerText: exInst.display,
              title: `EX→EX Forwarding on ${formatRegister(exInst.rs2)}`,
              explanation: `Forwarded ${formatRegister(exInst.rs2)} = ${effRs2} directly from EX/MEM (${exMem.inst.display}) to ${role} of ${exInst.display}, avoiding a RAW stall.`,
              severity: 'success',
            });
          } else if (
            memWb.valid &&
            memWb.inst &&
            memWb.inst.writesRd &&
            memWb.inst.rd === exInst.rs2
          ) {
            effRs2 = memWb.writeValue | 0;
            const fwd: ForwardingPath = {
              from: 'MEM_WB',
              to: 'EX_RS2',
              register: exInst.rs2,
              value: effRs2,
              producerInstruction: memWb.inst,
              consumerInstruction: exInst,
            };
            currentCycleForwards.push(fwd);
            forwardingCount++;
            const role = exInst.memWrite
              ? `${exInst.opcode} store-data operand rs2`
              : 'EX operand rs2';
            currentCycleHazards.push({
              id: `hz-${hazardSeq++}`,
              cycle,
              type: 'DATA_FORWARDING',
              register: exInst.rs2,
              producerLine: memWb.inst.line,
              consumerLine: exInst.line,
              producerText: memWb.inst.display,
              consumerText: exInst.display,
              title: `MEM→EX Forwarding on ${formatRegister(exInst.rs2)}`,
              explanation: `Forwarded ${formatRegister(exInst.rs2)} = ${effRs2} from MEM/WB (${memWb.inst.display}) to ${role} of ${exInst.display}.`,
              severity: 'success',
            });
          }
        }
      }

      const exec = executeAluAndBranch(exInst, effRs1, effRs2);
      branchTaken = exec.branchTaken;
      branchTarget = exec.branchTarget;
      systemHaltTriggered = exec.systemHalt;

      if (exInst.isSystemHalt) {
        exDetail = `HALT (${exInst.opcode})`;
      } else if (exInst.isFence) {
        exDetail = 'FENCE (NOP)';
      } else if (exInst.isBranch) {
        exDetail = branchTaken
          ? `TAKEN → ${exInst.targetLabel ?? formatHex32(branchTarget)}`
          : 'Not Taken';
      } else if (exInst.isJump) {
        exDetail = `JUMP → ${exInst.targetLabel ?? formatHex32(branchTarget)}`;
      } else if (exInst.memRead || exInst.memWrite) {
        exDetail = `Addr = ${formatHex32(exec.aluResult)}`;
      } else if (exInst.isNop) {
        exDetail = 'NOP';
      } else {
        exDetail = `ALU = ${exec.aluResult}`;
      }

      if (idEx.instanceId !== null) {
        const row = timelineMap.get(idEx.instanceId);
        if (row) {
          row.cells[cycle] = 'EX';
        }
      }

      nextExMem = {
        valid: true,
        status: 'VALID',
        inst: exInst,
        instanceId: idEx.instanceId,
        pc: idEx.pc,
        aluResult: exec.aluResult | 0,
        storeData: exec.storeData | 0,
        branchTaken,
        branchTarget,
      };
    } else {
      nextExMem = emptyExMem(idEx.status === 'VALID' ? 'EMPTY' : idEx.status);
      if (idEx.status === 'BUBBLE') exDetail = 'Bubble';
      if (idEx.status === 'FLUSH') exDetail = 'Flushed';
    }

    const exSlot = makeSlot('EX', idEx.status, idEx.inst, idEx.instanceId, idEx.pc, exDetail);

    // =========================================================================
    // 4. HAZARD DETECTION, SYSTEM HALT & CONTROL RESOLUTION (ID + IF STAGES)
    // =========================================================================
    let stalled = false;
    let flushed = false;
    let nextIdEx: IdExLatch = emptyIdEx();
    let nextIfId: IfIdLatch = emptyIfId();
    let nextPc = pc;
    let idSlot: StageSlot;
    let ifSlot: StageSlot;

    if (systemHaltTriggered && idEx.inst) {
      // ECALL/EBREAK halts fetch cleanly and flushes younger speculative ops in IF & ID
      fetchHalted = true;
      haltReason = idEx.inst.opcode === 'EBREAK' ? 'EBREAK' : 'ECALL';
      haltDetail = `Execution halted cleanly by ${haltReason} at PC ${formatHex32(idEx.inst.pc)} (Cycle ${cycle}).`;

      const squashedList: string[] = [];

      if (ifId.valid && ifId.inst) {
        flushed = true;
        squashedInstructions++;
        squashedList.push(ifId.inst.display);
        if (ifId.instanceId !== null) {
          const row = timelineMap.get(ifId.instanceId);
          if (row) {
            row.cells[cycle] = 'FLUSH';
          }
        }
      }

      let fetchedWrongInst: ParsedInstruction | null = null;
      let fetchedWrongInstanceId: number | null = null;
      if (isPcInBounds(pc)) {
        flushed = true;
        fetchedWrongInst = instructions[pc / 4];
        fetchedWrongInstanceId = nextInstanceId++;
        squashedInstructions++;
        squashedList.push(fetchedWrongInst.display);
        const flushedRow: TimelineRow = {
          instanceId: fetchedWrongInstanceId,
          instruction: fetchedWrongInst,
          fetchCycle: cycle,
          cells: { [cycle]: 'FLUSH' },
        };
        timeline.push(flushedRow);
        timelineMap.set(fetchedWrongInstanceId, flushedRow);
      }

      idSlot = makeSlot(
        'ID',
        ifId.valid ? 'FLUSH' : 'EMPTY',
        ifId.inst,
        ifId.instanceId,
        ifId.pc,
        ifId.valid ? `FLUSHED (${haltReason})` : undefined,
      );
      ifSlot = makeSlot(
        'IF',
        fetchedWrongInst ? 'FLUSH' : 'EMPTY',
        fetchedWrongInst,
        fetchedWrongInstanceId,
        fetchedWrongInst ? pc : null,
        fetchedWrongInst ? `FLUSHED (${haltReason})` : 'Halted',
      );

      nextIdEx = emptyIdEx(ifId.valid ? 'FLUSH' : 'EMPTY');
      nextIfId = emptyIfId(fetchedWrongInst ? 'FLUSH' : 'EMPTY');
      nextPc = pc;

      currentCycleHazards.push({
        id: `hz-${hazardSeq++}`,
        cycle,
        type: 'SYSTEM_HALT',
        producerLine: idEx.inst.line,
        producerText: idEx.inst.display,
        title: `Program Halted (${haltReason})`,
        explanation:
          squashedList.length > 0
            ? `${haltReason} reached EX at PC ${formatHex32(idEx.inst.pc)}. Stopped instruction fetch, flushed ${squashedList.length} younger speculative op(s) [${squashedList.join('; ')}], and drained older instructions cleanly.`
            : `${haltReason} reached EX at PC ${formatHex32(idEx.inst.pc)}. Stopped instruction fetch and drained remaining pipeline stages cleanly.`,
        severity: 'warning',
      });
    } else if (branchTaken && idEx.inst) {
      // Control hazard takes precedence over ID data hazards: squash wrong-path IF & ID ops
      flushed = true;
      flushEvents++;

      const squashedList: string[] = [];

      if (ifId.valid && ifId.inst) {
        squashedInstructions++;
        squashedList.push(ifId.inst.display);
        if (ifId.instanceId !== null) {
          const row = timelineMap.get(ifId.instanceId);
          if (row) {
            row.cells[cycle] = 'FLUSH';
          }
        }
      }

      let fetchedWrongInst: ParsedInstruction | null = null;
      let fetchedWrongInstanceId: number | null = null;
      if (!fetchHalted && isPcInBounds(pc)) {
        fetchedWrongInst = instructions[pc / 4];
        fetchedWrongInstanceId = nextInstanceId++;
        squashedInstructions++;
        squashedList.push(fetchedWrongInst.display);
        const flushedRow: TimelineRow = {
          instanceId: fetchedWrongInstanceId,
          instruction: fetchedWrongInst,
          fetchCycle: cycle,
          cells: { [cycle]: 'FLUSH' },
        };
        timeline.push(flushedRow);
        timelineMap.set(fetchedWrongInstanceId, flushedRow);
      }

      idSlot = makeSlot(
        'ID',
        ifId.valid ? 'FLUSH' : 'EMPTY',
        ifId.inst,
        ifId.instanceId,
        ifId.pc,
        ifId.valid ? 'FLUSHED (Wrong Path)' : undefined,
      );
      ifSlot = makeSlot(
        'IF',
        fetchedWrongInst ? 'FLUSH' : 'EMPTY',
        fetchedWrongInst,
        fetchedWrongInstanceId,
        fetchedWrongInst ? pc : null,
        fetchedWrongInst ? 'FLUSHED (Wrong Path)' : undefined,
      );

      nextIdEx = emptyIdEx('FLUSH');
      nextIfId = emptyIfId('FLUSH');
      nextPc = branchTarget;

      const targetDisplay = idEx.inst.targetLabel
        ? `${idEx.inst.targetLabel} (${formatHex32(branchTarget)})`
        : formatHex32(branchTarget);
      const squashedSummary =
        squashedList.length > 0
          ? `Flushed ${squashedList.length} speculative instruction(s) [${squashedList.join('; ')}].`
          : 'Redirected fetch PC to the branch target.';

      currentCycleHazards.push({
        id: `hz-${hazardSeq++}`,
        cycle,
        type: 'CONTROL_FLUSH',
        producerLine: idEx.inst.line,
        producerText: idEx.inst.display,
        title: `Control Hazard Flush (${idEx.inst.opcode})`,
        explanation: `${idEx.inst.display} resolved TAKEN in EX toward ${targetDisplay}. ${squashedSummary}`,
        severity: 'danger',
      });
    } else {
      // Check data hazards for the instruction currently in ID (ifId)
      if (ifId.valid && ifId.inst) {
        const idInst = ifId.inst;
        const srcRegs: number[] = [];
        if (idInst.readsRs1 && idInst.rs1 !== null && idInst.rs1 !== 0) {
          srcRegs.push(idInst.rs1);
        }
        if (idInst.readsRs2 && idInst.rs2 !== null && idInst.rs2 !== 0) {
          srcRegs.push(idInst.rs2);
        }

        if (forwardingEnabled) {
          // With full EX/MEM and MEM/WB forwarding, ONLY Load-Use requires a 1-cycle stall
          if (
            idEx.valid &&
            idEx.inst &&
            idEx.inst.memRead &&
            idEx.inst.writesRd &&
            idEx.inst.rd !== null &&
            idEx.inst.rd !== 0 &&
            srcRegs.includes(idEx.inst.rd)
          ) {
            stalled = true;
            const conflictReg = idEx.inst.rd;
            const isStoreData = idInst.memWrite && idInst.rs2 === conflictReg;
            const usageNote = isStoreData
              ? `to store into memory via ${idInst.opcode}`
              : `as an EX input`;

            currentCycleHazards.push({
              id: `hz-${hazardSeq++}`,
              cycle,
              type: 'LOAD_USE_STALL',
              register: conflictReg,
              producerLine: idEx.inst.line,
              consumerLine: idInst.line,
              producerText: idEx.inst.display,
              consumerText: idInst.display,
              title: `Load-Use Stall on ${formatRegister(conflictReg)}`,
              explanation: `${idInst.display} needs ${formatRegister(conflictReg)} ${usageNote}, but ${idEx.inst.display} is still in EX and will not read Data Memory until MEM. Inserted 1 stall bubble so MEM→EX forwarding can supply the loaded value next cycle.`,
              severity: 'warning',
            });
          }
        } else {
          // Without forwarding, any RAW dependency against EX or MEM must stall until WB finishes
          let conflictProducer: ParsedInstruction | null = null;
          let conflictStage: 'EX' | 'MEM' | null = null;
          let conflictReg: number | null = null;

          if (
            idEx.valid &&
            idEx.inst &&
            idEx.inst.writesRd &&
            idEx.inst.rd !== null &&
            idEx.inst.rd !== 0 &&
            srcRegs.includes(idEx.inst.rd)
          ) {
            conflictProducer = idEx.inst;
            conflictStage = 'EX';
            conflictReg = idEx.inst.rd;
          } else if (
            exMem.valid &&
            exMem.inst &&
            exMem.inst.writesRd &&
            exMem.inst.rd !== null &&
            exMem.inst.rd !== 0 &&
            srcRegs.includes(exMem.inst.rd)
          ) {
            conflictProducer = exMem.inst;
            conflictStage = 'MEM';
            conflictReg = exMem.inst.rd;
          }

          if (conflictProducer && conflictStage && conflictReg !== null) {
            stalled = true;
            currentCycleHazards.push({
              id: `hz-${hazardSeq++}`,
              cycle,
              type: 'RAW_STALL',
              register: conflictReg,
              producerLine: conflictProducer.line,
              consumerLine: idInst.line,
              producerText: conflictProducer.display,
              consumerText: idInst.display,
              title: `RAW Data Hazard Stall on ${formatRegister(conflictReg)}`,
              explanation: `Forwarding is OFF: ${idInst.display} in ID reads ${formatRegister(conflictReg)}, which is still being computed by ${conflictProducer.display} in ${conflictStage}. Pipeline stalled (bubble inserted into EX) until WB updates the register file.`,
              severity: 'warning',
            });
          }
        }
      }

      if (stalled) {
        stallCycles++;

        // Hold IF/ID and PC, insert Bubble into ID/EX
        nextIdEx = emptyIdEx('BUBBLE');
        nextIfId = ifId;
        nextPc = pc;

        if (ifId.instanceId !== null) {
          const row = timelineMap.get(ifId.instanceId);
          if (row) {
            row.cells[cycle] = 'STALL';
          }
        }

        idSlot = makeSlot(
          'ID',
          'BUBBLE',
          ifId.inst,
          ifId.instanceId,
          ifId.pc,
          'STALLED (RAW Wait)',
        );

        const heldInst = !fetchHalted && isPcInBounds(pc) ? instructions[pc / 4] : null;
        ifSlot = makeSlot(
          'IF',
          heldInst ? 'BUBBLE' : 'EMPTY',
          heldInst,
          null,
          heldInst ? pc : null,
          heldInst ? 'STALLED (PC Held)' : undefined,
        );
      } else {
        // Normal ID stage progression (reads updated regs after WB's first-half write)
        if (ifId.valid && ifId.inst) {
          const idInst = ifId.inst;
          const rs1Val = idInst.rs1 !== null ? (regs[idInst.rs1] | 0) : 0;
          const rs2Val = idInst.rs2 !== null ? (regs[idInst.rs2] | 0) : 0;

          if (ifId.instanceId !== null) {
            const row = timelineMap.get(ifId.instanceId);
            if (row) {
              row.cells[cycle] = 'ID';
            }
          }

          nextIdEx = {
            valid: true,
            status: 'VALID',
            inst: idInst,
            instanceId: ifId.instanceId,
            pc: ifId.pc,
            rs1Val,
            rs2Val,
            imm: idInst.imm | 0,
          };

          const readSummary: string[] = [];
          if (idInst.readsRs1 && idInst.rs1 !== null) {
            readSummary.push(`x${idInst.rs1}=${rs1Val}`);
          }
          if (idInst.readsRs2 && idInst.rs2 !== null) {
            readSummary.push(`x${idInst.rs2}=${rs2Val}`);
          }
          idSlot = makeSlot(
            'ID',
            'VALID',
            idInst,
            ifId.instanceId,
            ifId.pc,
            readSummary.length > 0 ? readSummary.join(', ') : 'Decoded',
          );
        } else {
          nextIdEx = emptyIdEx(ifId.status === 'VALID' ? 'EMPTY' : ifId.status);
          idSlot = makeSlot(
            'ID',
            ifId.status,
            null,
            null,
            null,
            ifId.status === 'FLUSH' ? 'Flushed' : undefined,
          );
        }

        // Normal IF stage progression
        if (!fetchHalted && isPcInBounds(pc)) {
          const fetchedInst = instructions[pc / 4];
          const instanceId = nextInstanceId++;
          const newRow: TimelineRow = {
            instanceId,
            instruction: fetchedInst,
            fetchCycle: cycle,
            cells: { [cycle]: 'IF' },
          };
          timeline.push(newRow);
          timelineMap.set(instanceId, newRow);

          nextIfId = {
            valid: true,
            status: 'VALID',
            inst: fetchedInst,
            instanceId,
            pc,
          };
          ifSlot = makeSlot(
            'IF',
            'VALID',
            fetchedInst,
            instanceId,
            pc,
            `PC = ${formatHex32(pc)}`,
          );
          nextPc = (pc + 4) | 0;
        } else {
          nextIfId = emptyIfId('EMPTY');
          ifSlot = makeSlot(
            'IF',
            'EMPTY',
            null,
            null,
            null,
            fetchHalted ? `Halted (${haltReason})` : undefined,
          );
          nextPc = pc;
        }
      }
    }

    allHazards.push(...currentCycleHazards);

    const metrics: SimulationMetrics = {
      cycle,
      instructionsRetired,
      stallCycles,
      flushEvents,
      squashedInstructions,
      forwardingCount,
      cpi: instructionsRetired > 0 ? Number((cycle / instructionsRetired).toFixed(3)) : 0,
    };

    snapshots.push({
      cycle,
      pc,
      stages: {
        IF: ifSlot,
        ID: idSlot,
        EX: exSlot,
        MEM: memSlot,
        WB: wbSlot,
      },
      forwardingPaths: currentCycleForwards,
      hazards: currentCycleHazards,
      stalled,
      flushed,
      halted: fetchHalted,
      haltReason,
      registers: [...regs],
      changedRegisters,
      memory: snapshotWordMemory(byteMemory, touchedWordAddrs),
      changedMemoryAddresses,
      metrics,
    });

    // Advance pipeline latches on clock edge
    pc = nextPc;
    ifId = nextIfId;
    idEx = nextIdEx;
    exMem = nextExMem;
    memWb = nextMemWb;
  }

  const completed =
    instructions.length === 0 || ((fetchHalted || !isPcInBounds(pc)) && isPipelineEmpty());
  const hitCycleLimit = !completed && cycle >= maxCycles;

  const finalMetrics: SimulationMetrics =
    snapshots.length > 0
      ? snapshots[snapshots.length - 1].metrics
      : {
          cycle: 0,
          instructionsRetired: 0,
          stallCycles: 0,
          flushEvents: 0,
          squashedInstructions: 0,
          forwardingCount: 0,
          cpi: 0,
        };

  return {
    snapshots,
    timeline,
    allHazards,
    finalRegisters: [...regs],
    finalMemory: snapshotWordMemory(byteMemory, touchedWordAddrs),
    finalMetrics,
    completed,
    hitCycleLimit,
    haltReason,
    haltDetail,
    forwardingEnabled,
  };
}
