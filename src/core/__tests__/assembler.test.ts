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
});
