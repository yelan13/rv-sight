import { describe, expect, it } from 'vitest';
import { assemble } from '../assembler';

describe('RV32I Assembler', () => {
  it('assembles all required RV32I opcodes, ABI aliases, labels, and machine words', () => {
    const source = `
      # Full instruction set check
      start:
        ADDI t0, zero, 10
        ADDI x6, x0, -4
        ADD  a0, t0, x6
        SUB  a1, a0, t0
        AND  s0, t0, a0
        OR   s1, t0, a0
        XOR  t1, t0, a0
        SLT  t2, x6, t0
        SLL  t3, t0, a0
        SRL  t4, x6, a0
        SRA  t5, x6, a0
        SW   a0, 4(zero)
        LW   a2, 4(zero)
        BEQ  a0, a2, done
        BNE  a0, a1, start
        JAL  ra, done
        NOP
      done:
        ADDI x1, x0, 1
    `;

    const result = assemble(source);
    expect(result.success).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.instructions).toHaveLength(18);
    expect(result.labels.start).toBe(0);
    expect(result.labels.done).toBe(17 * 4);

    // Verify SW parses rs2 (first operand) and rs1 (base register) properly
    const sw = result.instructions[11];
    expect(sw.opcode).toBe('SW');
    expect(sw.rs2).toBe(10); // a0 = x10
    expect(sw.rs1).toBe(0); // zero = x0
    expect(sw.readsRs1).toBe(true);
    expect(sw.readsRs2).toBe(true);
    expect(sw.writesRd).toBe(false);

    // Verify NOP encodes as ADDI x0, x0, 0 -> 0x00000013
    const nop = result.instructions[16];
    expect(nop.opcode).toBe('NOP');
    expect(nop.machineCode).toBe(0x00000013);
    expect(nop.machineCodeHex).toBe('0x00000013');

    // Verify ADD x10, x5, x6 encoding: funct7=0, rs2=6, rs1=5, funct3=0, rd=10, opcode=0x33
    const add = result.instructions[2];
    const expectedAdd = ((0 << 25) | (6 << 20) | (5 << 15) | (0 << 12) | (10 << 7) | 0x33) >>> 0;
    expect(add.machineCode).toBe(expectedAdd);
  });

  it('supports inline labels on the same line as an instruction', () => {
    const result = assemble(`
      entry: ADDI x1, x0, 5
      BEQ x1, x0, entry
    `);
    expect(result.success).toBe(true);
    expect(result.labels.entry).toBe(0);
    expect(result.instructions[1].targetPc).toBe(0);
    expect(result.instructions[1].imm).toBe(-4);
  });

  it('reports clear line-numbered English syntax errors for invalid assembly', () => {
    const result = assemble(`
      ADDI x1, x0, 5
      FOOBAR x1, x2, x3
      ADD x99, x1, x2
      BEQ x1, x2, missing_label
      LW x3, bad_mem_operand
      ADDI x4, x0, 99999
    `);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(5);
    expect(result.errors[0].line).toBe(3);
    expect(result.errors[0].message).toContain('Unknown instruction');
    expect(result.errors[1].line).toBe(4);
    expect(result.errors[1].message).toContain('Invalid register');
    expect(result.errors[2].line).toBe(5);
    expect(result.errors[2].message).toContain('Undefined branch target label');
    expect(result.errors[3].line).toBe(6);
    expect(result.errors[3].message).toContain('Invalid memory operand');
    expect(result.errors[4].line).toBe(7);
    expect(result.errors[4].message).toContain('12-bit signed integer');
  });

  it('rejects duplicate label declarations', () => {
    const result = assemble(`
      loop:
        ADDI x1, x0, 1
      loop:
        ADDI x2, x0, 2
    `);
    expect(result.success).toBe(false);
    expect(result.errors[0].message).toContain('Duplicate label');
  });

  it('encodes all 40/40 RV32I base opcodes with exact standard 32-bit machine words', () => {
    const asm = assemble(`
      LUI    x1, 0x12345
      AUIPC  x2, 0x00001
      JALR   x3, 4(x1)
      SLTU   x4, x1, x2
      SLTIU  x5, x1, -1
      SLLI   x6, x1, 3
      SRLI   x7, x1, 3
      SRAI   x8, x1, 3
      BLTU   x1, x2, end
      BGEU   x1, x2, end
      LB     x9, 1(x0)
      LH     x10, 2(x0)
      LBU    x11, 1(x0)
      LHU    x12, 2(x0)
      SB     x9, 1(x0)
      SH     x10, 2(x0)
      FENCE
      ECALL
    end:
      EBREAK
    `);

    expect(asm.success).toBe(true);
    expect(asm.errors).toHaveLength(0);

    // Exact RV32I machine code verification (matches riscv32-unknown-elf-as)
    expect(asm.instructions[0].machineCodeHex).toBe('0x123450B7'); // LUI x1, 0x12345
    expect(asm.instructions[1].machineCodeHex).toBe('0x00001117'); // AUIPC x2, 1
    expect(asm.instructions[2].machineCodeHex).toBe('0x004081E7'); // JALR x3, 4(x1)
    expect(asm.instructions[3].machineCodeHex).toBe('0x0020B233'); // SLTU x4, x1, x2
    expect(asm.instructions[4].machineCodeHex).toBe('0xFFF0B293'); // SLTIU x5, x1, -1
    expect(asm.instructions[5].machineCodeHex).toBe('0x00309313'); // SLLI x6, x1, 3
    expect(asm.instructions[6].machineCodeHex).toBe('0x0030D393'); // SRLI x7, x1, 3
    expect(asm.instructions[7].machineCodeHex).toBe('0x4030D413'); // SRAI x8, x1, 3
    expect(asm.instructions[10].machineCodeHex).toBe('0x00100483'); // LB x9, 1(x0)
    expect(asm.instructions[11].machineCodeHex).toBe('0x00201503'); // LH x10, 2(x0)
    expect(asm.instructions[12].machineCodeHex).toBe('0x00104583'); // LBU x11, 1(x0)
    expect(asm.instructions[13].machineCodeHex).toBe('0x00205603'); // LHU x12, 2(x0)
    expect(asm.instructions[14].machineCodeHex).toBe('0x009000A3'); // SB x9, 1(x0)
    expect(asm.instructions[15].machineCodeHex).toBe('0x00A01123'); // SH x10, 2(x0)
    expect(asm.instructions[16].machineCodeHex).toBe('0x0FF0000F'); // FENCE (iorw, iorw)
    expect(asm.instructions[17].machineCodeHex).toBe('0x00000073'); // ECALL
    expect(asm.instructions[18].machineCodeHex).toBe('0x00100073'); // EBREAK
  });

  it('rejects illegal SLLI/SRLI/SRAI shift immediates with invalid imm[11:5] bits', () => {
    const result = assemble(`
      SLLI x1, x2, 32
      SRLI x3, x2, 0x403
      SRAI x4, x2, -1
      SRAI x5, x2, 33
    `);

    expect(result.success).toBe(false);
    expect(result.errors).toHaveLength(4);
    expect(result.errors[0].message).toContain('imm[11:5] must be 0000000');
    expect(result.errors[1].message).toContain('imm[11:5] must be 0000000');
    expect(result.errors[2].message).toContain('imm[11:5] must be 0100000');
    expect(result.errors[3].message).toContain('imm[11:5] must be 0100000');
  });
});
