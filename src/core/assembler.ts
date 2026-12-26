import type {
  AssemblerError,
  AssemblyResult,
  BranchOpcode,
  ITypeAluOpcode,
  Opcode,
  ParsedInstruction,
  RTypeOpcode,
} from '../types/rv32i';
import { formatHex32, parseRegister } from './registers';

const R_TYPE_SPEC: Record<RTypeOpcode, { funct3: number; funct7: number }> = {
  ADD: { funct3: 0x0, funct7: 0x00 },
  SUB: { funct3: 0x0, funct7: 0x20 },
  SLL: { funct3: 0x1, funct7: 0x00 },
  SLT: { funct3: 0x2, funct7: 0x00 },
  XOR: { funct3: 0x4, funct7: 0x00 },
  SRL: { funct3: 0x5, funct7: 0x00 },
  SRA: { funct3: 0x5, funct7: 0x20 },
  OR: { funct3: 0x6, funct7: 0x00 },
  AND: { funct3: 0x7, funct7: 0x00 },
};

const I_ALU_SPEC: Record<ITypeAluOpcode, { funct3: number }> = {
  ADDI: { funct3: 0x0 },
  SLTI: { funct3: 0x2 },
  XORI: { funct3: 0x4 },
  ORI: { funct3: 0x6 },
  ANDI: { funct3: 0x7 },
};

const BRANCH_SPEC: Record<BranchOpcode, { funct3: number }> = {
  BEQ: { funct3: 0x0 },
  BNE: { funct3: 0x1 },
  BLT: { funct3: 0x4 },
  BGE: { funct3: 0x5 },
};

const LABEL_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

interface RawLineEntry {
  lineNumber: number;
  originalLine: string;
  codeText: string;
  comment?: string;
  pc: number;
  index: number;
}

function splitComment(line: string): { code: string; comment?: string } {
  const hashIdx = line.indexOf('#');
  const slashIdx = line.indexOf('//');
  let cutIdx = -1;

  if (hashIdx !== -1 && slashIdx !== -1) {
    cutIdx = Math.min(hashIdx, slashIdx);
  } else if (hashIdx !== -1) {
    cutIdx = hashIdx;
  } else if (slashIdx !== -1) {
    cutIdx = slashIdx;
  }

  if (cutIdx === -1) {
    return { code: line.trim() };
  }

  return {
    code: line.slice(0, cutIdx).trim(),
    comment: line.slice(cutIdx).trim(),
  };
}

function parseIntegerImmediate(token: string): number | null {
  const trimmed = token.trim();
  if (!/^[+-]?(?:0x[0-9a-fA-F]+|\d+)$/.test(trimmed)) {
    return null;
  }
  const value = trimmed.toLowerCase().startsWith('0x') ||
    trimmed.toLowerCase().startsWith('-0x') ||
    trimmed.toLowerCase().startsWith('+0x')
    ? Number.parseInt(trimmed, 16)
    : Number.parseInt(trimmed, 10);

  return Number.isNaN(value) ? null : value;
}

function parseMemoryOperand(token: string): { offset: number; baseReg: number } | null {
  const match = /^([+-]?(?:0x[0-9a-fA-F]+|\d+))\s*\(\s*([A-Za-z0-9_]+)\s*\)$/.exec(
    token.trim(),
  );
  if (!match) {
    return null;
  }
  const offset = parseIntegerImmediate(match[1]);
  const baseReg = parseRegister(match[2]);
  if (offset === null || baseReg === null) {
    return null;
  }
  return { offset, baseReg };
}

function encodeRType(funct7: number, rs2: number, rs1: number, funct3: number, rd: number): number {
  return (
    (((funct7 & 0x7f) << 25) |
      ((rs2 & 0x1f) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((funct3 & 0x7) << 12) |
      ((rd & 0x1f) << 7) |
      0x33) >>>
    0
  );
}

function encodeIType(imm: number, rs1: number, funct3: number, rd: number, opcodeBits: number): number {
  return (
    (((imm & 0xfff) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((funct3 & 0x7) << 12) |
      ((rd & 0x1f) << 7) |
      (opcodeBits & 0x7f)) >>>
    0
  );
}

function encodeSType(imm: number, rs2: number, rs1: number, funct3: number): number {
  const imm11_5 = (imm >>> 5) & 0x7f;
  const imm4_0 = imm & 0x1f;
  return (
    ((imm11_5 << 25) |
      ((rs2 & 0x1f) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((funct3 & 0x7) << 12) |
      (imm4_0 << 7) |
      0x23) >>>
    0
  );
}

function encodeBType(imm: number, rs2: number, rs1: number, funct3: number): number {
  const bit12 = (imm >>> 12) & 0x1;
  const bits10_5 = (imm >>> 5) & 0x3f;
  const bits4_1 = (imm >>> 1) & 0xf;
  const bit11 = (imm >>> 11) & 0x1;
  return (
    ((bit12 << 31) |
      (bits10_5 << 25) |
      ((rs2 & 0x1f) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((funct3 & 0x7) << 12) |
      (bits4_1 << 8) |
      (bit11 << 7) |
      0x63) >>>
    0
  );
}

function encodeJType(imm: number, rd: number): number {
  const bit20 = (imm >>> 20) & 0x1;
  const bits10_1 = (imm >>> 1) & 0x3ff;
  const bit11 = (imm >>> 11) & 0x1;
  const bits19_12 = (imm >>> 12) & 0xff;
  return (
    ((bit20 << 31) |
      (bits10_1 << 21) |
      (bit11 << 20) |
      (bits19_12 << 12) |
      ((rd & 0x1f) << 7) |
      0x6f) >>>
    0
  );
}

function splitOperands(operandStr: string): string[] {
  if (!operandStr.trim()) {
    return [];
  }
  return operandStr
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function isSigned12Bit(value: number): boolean {
  return value >= -2048 && value <= 2047;
}

/**
 * Two-pass RV32I assembler supporting labels, ABI register aliases,
 * canonical 32-bit machine code encoding, and line-accurate English diagnostics.
 */
export function assemble(source: string): AssemblyResult {
  const lines = source.split(/\r?\n/);
  const labels: Record<string, number> = {};
  const entries: RawLineEntry[] = [];
  const errors: AssemblerError[] = [];

  // Pass 1: Collect labels and instruction positions
  let instructionIndex = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const originalLine = lines[i];
    const { code, comment } = splitComment(originalLine);

    if (!code) {
      continue;
    }

    let remaining = code;

    // Allow one or more labels on a line, optionally followed by an instruction
    while (true) {
      const colonIdx = remaining.indexOf(':');
      if (colonIdx === -1) {
        break;
      }
      const labelCandidate = remaining.slice(0, colonIdx).trim();
      // Guard against colons that are not label declarations
      if (/\s/.test(labelCandidate)) {
        break;
      }
      if (!LABEL_REGEX.test(labelCandidate)) {
        errors.push({
          line: lineNumber,
          message: `Invalid label name "${labelCandidate}". Labels must start with a letter or underscore and contain only letters, digits, or underscores.`,
          sourceLine: originalLine,
        });
        remaining = remaining.slice(colonIdx + 1).trim();
        continue;
      }
      if (labelCandidate in labels) {
        errors.push({
          line: lineNumber,
          message: `Duplicate label "${labelCandidate}". Each label must be unique.`,
          sourceLine: originalLine,
        });
      } else {
        labels[labelCandidate] = instructionIndex * 4;
      }
      remaining = remaining.slice(colonIdx + 1).trim();
    }

    if (!remaining) {
      continue;
    }

    entries.push({
      lineNumber,
      originalLine,
      codeText: remaining,
      comment,
      pc: instructionIndex * 4,
      index: instructionIndex,
    });
    instructionIndex++;
  }

  // Pass 2: Parse instructions, validate operands, resolve labels, and encode machine words
  const instructions: ParsedInstruction[] = [];

  for (const entry of entries) {
    const firstSpaceIdx = entry.codeText.search(/\s/);
    const mnemonicRaw =
      firstSpaceIdx === -1 ? entry.codeText : entry.codeText.slice(0, firstSpaceIdx);
    const operandPart =
      firstSpaceIdx === -1 ? '' : entry.codeText.slice(firstSpaceIdx + 1).trim();
    const opcode = mnemonicRaw.toUpperCase() as Opcode;
    const operands = splitOperands(operandPart);

    // Pseudo-instruction: NOP -> ADDI x0, x0, 0
    if (opcode === 'NOP') {
      if (operands.length !== 0) {
        errors.push({
          line: entry.lineNumber,
          message: `NOP takes no operands, but received "${operandPart}".`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const machineCode = encodeIType(0, 0, 0x0, 0, 0x13);
      instructions.push({
        index: entry.index,
        pc: entry.pc,
        line: entry.lineNumber,
        raw: entry.codeText,
        display: 'NOP',
        opcode: 'NOP',
        format: 'I',
        rd: 0,
        rs1: 0,
        rs2: null,
        imm: 0,
        machineCode,
        machineCodeHex: formatHex32(machineCode),
        readsRs1: false,
        readsRs2: false,
        writesRd: false,
        memRead: false,
        memWrite: false,
        isBranch: false,
        isJump: false,
        isNop: true,
        comment: entry.comment,
      });
      continue;
    }

    // R-type ALU instructions
    if (opcode in R_TYPE_SPEC) {
      const rOp = opcode as RTypeOpcode;
      if (operands.length !== 3) {
        errors.push({
          line: entry.lineNumber,
          message: `${rOp} expects 3 operands (rd, rs1, rs2), but got ${operands.length}.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const rd = parseRegister(operands[0]);
      const rs1 = parseRegister(operands[1]);
      const rs2 = parseRegister(operands[2]);
      if (rd === null || rs1 === null || rs2 === null) {
        const bad = [operands[0], operands[1], operands[2]].find(
          (tok) => parseRegister(tok) === null,
        );
        errors.push({
          line: entry.lineNumber,
          message: `Invalid register "${bad}" in ${rOp} instruction. Use x0-x31 or standard RISC-V ABI names.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const spec = R_TYPE_SPEC[rOp];
      const machineCode = encodeRType(spec.funct7, rs2, rs1, spec.funct3, rd);
      instructions.push({
        index: entry.index,
        pc: entry.pc,
        line: entry.lineNumber,
        raw: entry.codeText,
        display: `${rOp} x${rd}, x${rs1}, x${rs2}`,
        opcode: rOp,
        format: 'R',
        rd,
        rs1,
        rs2,
        imm: 0,
        machineCode,
        machineCodeHex: formatHex32(machineCode),
        readsRs1: true,
        readsRs2: true,
        writesRd: rd !== 0,
        memRead: false,
        memWrite: false,
        isBranch: false,
        isJump: false,
        isNop: false,
        comment: entry.comment,
      });
      continue;
    }

    // I-type ALU instructions
    if (opcode in I_ALU_SPEC) {
      const iOp = opcode as ITypeAluOpcode;
      if (operands.length !== 3) {
        errors.push({
          line: entry.lineNumber,
          message: `${iOp} expects 3 operands (rd, rs1, imm), but got ${operands.length}.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const rd = parseRegister(operands[0]);
      const rs1 = parseRegister(operands[1]);
      const imm = parseIntegerImmediate(operands[2]);
      if (rd === null || rs1 === null) {
        const bad = rd === null ? operands[0] : operands[1];
        errors.push({
          line: entry.lineNumber,
          message: `Invalid register "${bad}" in ${iOp} instruction. Use x0-x31 or standard RISC-V ABI names.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      if (imm === null || !isSigned12Bit(imm)) {
        errors.push({
          line: entry.lineNumber,
          message: `Invalid immediate "${operands[2]}" in ${iOp}. Expected a 12-bit signed integer between -2048 and 2047.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const spec = I_ALU_SPEC[iOp];
      const machineCode = encodeIType(imm, rs1, spec.funct3, rd, 0x13);
      instructions.push({
        index: entry.index,
        pc: entry.pc,
        line: entry.lineNumber,
        raw: entry.codeText,
        display: `${iOp} x${rd}, x${rs1}, ${imm}`,
        opcode: iOp,
        format: 'I',
        rd,
        rs1,
        rs2: null,
        imm: imm | 0,
        machineCode,
        machineCodeHex: formatHex32(machineCode),
        readsRs1: true,
        readsRs2: false,
        writesRd: rd !== 0,
        memRead: false,
        memWrite: false,
        isBranch: false,
        isJump: false,
        isNop: false,
        comment: entry.comment,
      });
      continue;
    }

    // Load Word: LW rd, offset(rs1)
    if (opcode === 'LW') {
      if (operands.length !== 2) {
        errors.push({
          line: entry.lineNumber,
          message: `LW expects 2 operands in the form "LW rd, offset(rs1)", but got ${operands.length}.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const rd = parseRegister(operands[0]);
      const memOp = parseMemoryOperand(operands[1]);
      if (rd === null) {
        errors.push({
          line: entry.lineNumber,
          message: `Invalid destination register "${operands[0]}" in LW instruction.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      if (!memOp || !isSigned12Bit(memOp.offset)) {
        errors.push({
          line: entry.lineNumber,
          message: `Invalid memory operand "${operands[1]}" in LW. Expected "offset(rs1)" with a 12-bit signed offset (-2048 to 2047).`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const machineCode = encodeIType(memOp.offset, memOp.baseReg, 0x2, rd, 0x03);
      instructions.push({
        index: entry.index,
        pc: entry.pc,
        line: entry.lineNumber,
        raw: entry.codeText,
        display: `LW x${rd}, ${memOp.offset}(x${memOp.baseReg})`,
        opcode: 'LW',
        format: 'I',
        rd,
        rs1: memOp.baseReg,
        rs2: null,
        imm: memOp.offset | 0,
        machineCode,
        machineCodeHex: formatHex32(machineCode),
        readsRs1: true,
        readsRs2: false,
        writesRd: rd !== 0,
        memRead: true,
        memWrite: false,
        isBranch: false,
        isJump: false,
        isNop: false,
        comment: entry.comment,
      });
      continue;
    }

    // Store Word: SW rs2, offset(rs1)
    if (opcode === 'SW') {
      if (operands.length !== 2) {
        errors.push({
          line: entry.lineNumber,
          message: `SW expects 2 operands in the form "SW rs2, offset(rs1)", but got ${operands.length}.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const rs2 = parseRegister(operands[0]);
      const memOp = parseMemoryOperand(operands[1]);
      if (rs2 === null) {
        errors.push({
          line: entry.lineNumber,
          message: `Invalid source register "${operands[0]}" in SW instruction.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      if (!memOp || !isSigned12Bit(memOp.offset)) {
        errors.push({
          line: entry.lineNumber,
          message: `Invalid memory operand "${operands[1]}" in SW. Expected "offset(rs1)" with a 12-bit signed offset (-2048 to 2047).`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const machineCode = encodeSType(memOp.offset, rs2, memOp.baseReg, 0x2);
      instructions.push({
        index: entry.index,
        pc: entry.pc,
        line: entry.lineNumber,
        raw: entry.codeText,
        display: `SW x${rs2}, ${memOp.offset}(x${memOp.baseReg})`,
        opcode: 'SW',
        format: 'S',
        rd: null,
        rs1: memOp.baseReg,
        rs2,
        imm: memOp.offset | 0,
        machineCode,
        machineCodeHex: formatHex32(machineCode),
        readsRs1: true,
        readsRs2: true,
        writesRd: false,
        memRead: false,
        memWrite: true,
        isBranch: false,
        isJump: false,
        isNop: false,
        comment: entry.comment,
      });
      continue;
    }

    // Conditional Branches: BEQ, BNE, BLT, BGE rs1, rs2, target
    if (opcode in BRANCH_SPEC) {
      const bOp = opcode as BranchOpcode;
      if (operands.length !== 3) {
        errors.push({
          line: entry.lineNumber,
          message: `${bOp} expects 3 operands (rs1, rs2, label_or_offset), but got ${operands.length}.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }
      const rs1 = parseRegister(operands[0]);
      const rs2 = parseRegister(operands[1]);
      if (rs1 === null || rs2 === null) {
        const bad = rs1 === null ? operands[0] : operands[1];
        errors.push({
          line: entry.lineNumber,
          message: `Invalid register "${bad}" in ${bOp} instruction.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }

      const targetToken = operands[2];
      let offset: number | null = null;
      let targetLabel: string | undefined;
      let targetPc: number | undefined;

      if (targetToken in labels) {
        targetLabel = targetToken;
        targetPc = labels[targetToken];
        offset = targetPc - entry.pc;
      } else {
        const parsedOffset = parseIntegerImmediate(targetToken);
        if (parsedOffset !== null) {
          offset = parsedOffset;
          targetPc = (entry.pc + parsedOffset) | 0;
        } else {
          errors.push({
            line: entry.lineNumber,
            message: `Undefined branch target label "${targetToken}" in ${bOp}.`,
            sourceLine: entry.originalLine,
          });
          continue;
        }
      }

      if (offset < -4096 || offset > 4094 || offset % 2 !== 0) {
        errors.push({
          line: entry.lineNumber,
          message: `Branch offset ${offset} is out of range or misaligned. Must be an even byte offset in [-4096, 4094].`,
          sourceLine: entry.originalLine,
        });
        continue;
      }

      const spec = BRANCH_SPEC[bOp];
      const machineCode = encodeBType(offset, rs2, rs1, spec.funct3);
      instructions.push({
        index: entry.index,
        pc: entry.pc,
        line: entry.lineNumber,
        raw: entry.codeText,
        display: `${bOp} x${rs1}, x${rs2}, ${targetLabel ?? offset}`,
        opcode: bOp,
        format: 'B',
        rd: null,
        rs1,
        rs2,
        imm: offset | 0,
        targetLabel,
        targetPc,
        machineCode,
        machineCodeHex: formatHex32(machineCode),
        readsRs1: true,
        readsRs2: true,
        writesRd: false,
        memRead: false,
        memWrite: false,
        isBranch: true,
        isJump: false,
        isNop: false,
        comment: entry.comment,
      });
      continue;
    }

    // Unconditional Jump and Link: JAL rd, target  (or pseudo JAL target -> rd = x1)
    if (opcode === 'JAL') {
      let rd: number | null;
      let targetToken: string;

      if (operands.length === 2) {
        rd = parseRegister(operands[0]);
        targetToken = operands[1];
        if (rd === null) {
          errors.push({
            line: entry.lineNumber,
            message: `Invalid link register "${operands[0]}" in JAL instruction.`,
            sourceLine: entry.originalLine,
          });
          continue;
        }
      } else if (operands.length === 1) {
        rd = 1; // Default ra (x1)
        targetToken = operands[0];
      } else {
        errors.push({
          line: entry.lineNumber,
          message: `JAL expects "JAL rd, target" or "JAL target", but got ${operands.length} operands.`,
          sourceLine: entry.originalLine,
        });
        continue;
      }

      let offset: number | null = null;
      let targetLabel: string | undefined;
      let targetPc: number | undefined;

      if (targetToken in labels) {
        targetLabel = targetToken;
        targetPc = labels[targetToken];
        offset = targetPc - entry.pc;
      } else {
        const parsedOffset = parseIntegerImmediate(targetToken);
        if (parsedOffset !== null) {
          offset = parsedOffset;
          targetPc = (entry.pc + parsedOffset) | 0;
        } else {
          errors.push({
            line: entry.lineNumber,
            message: `Undefined jump target label "${targetToken}" in JAL.`,
            sourceLine: entry.originalLine,
          });
          continue;
        }
      }

      if (offset < -1048576 || offset > 1048574 || offset % 2 !== 0) {
        errors.push({
          line: entry.lineNumber,
          message: `Jump offset ${offset} is out of range or misaligned. Must be an even byte offset in [-1048576, 1048574].`,
          sourceLine: entry.originalLine,
        });
        continue;
      }

      const machineCode = encodeJType(offset, rd);
      instructions.push({
        index: entry.index,
        pc: entry.pc,
        line: entry.lineNumber,
        raw: entry.codeText,
        display: `JAL x${rd}, ${targetLabel ?? offset}`,
        opcode: 'JAL',
        format: 'J',
        rd,
        rs1: null,
        rs2: null,
        imm: offset | 0,
        targetLabel,
        targetPc,
        machineCode,
        machineCodeHex: formatHex32(machineCode),
        readsRs1: false,
        readsRs2: false,
        writesRd: rd !== 0,
        memRead: false,
        memWrite: false,
        isBranch: false,
        isJump: true,
        isNop: false,
        comment: entry.comment,
      });
      continue;
    }

    errors.push({
      line: entry.lineNumber,
      message: `Unknown instruction "${mnemonicRaw}". Supported RV32I opcodes: ADD, SUB, AND, OR, XOR, SLT, SLL, SRL, SRA, ADDI, ANDI, ORI, XORI, SLTI, LW, SW, BEQ, BNE, BLT, BGE, JAL, NOP.`,
      sourceLine: entry.originalLine,
    });
  }

  return {
    success: errors.length === 0,
    instructions,
    labels,
    errors,
  };
}
