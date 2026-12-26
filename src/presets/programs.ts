import type { PresetProgram } from '../types/rv32i';

export const PRESET_PROGRAMS: PresetProgram[] = [
  {
    id: 'load-use',
    name: 'Load-Use Hazard',
    badge: 'Optimizable',
    description:
      'Demonstrates unavoidable 1-cycle Load-Use stalls after LW even with Data Forwarding enabled—and how Auto-Schedule eliminates them completely.',
    recommendedForwarding: true,
    initialMemory: {
      0: 14,
      4: 26,
      8: 50,
      12: 7,
    },
    code: `# Load-Use Hazard & Scheduling
# Init MEM: [0]=14,[4]=26,[8]=50
LW   x1, 0(x0)    # x1 = 14
ADD  x2, x1, x1   # Load-Use! 28
LW   x3, 4(x0)    # x3 = 26
ADD  x4, x3, x2   # Load-Use! 54
ADDI x5, x0, 10   # Indep op #1
ADDI x6, x0, 5    # Indep op #2
ADD  x7, x5, x6   # x7 = 15
ADD  x8, x4, x7   # x8 = 69
SW   x8, 16(x0)   # MEM[0x10]=69`,
  },
  {
    id: 'ex-forwarding',
    name: 'EX-EX Forwarding',
    badge: 'Data Path',
    description:
      'Back-to-back ALU dependency chain + SW store-data forwarding. Toggle Data Forwarding ON vs OFF to compare stall bubbles and CPI.',
    recommendedForwarding: true,
    code: `# Back-to-Back ALU Chain
# Toggle Forwarding ON vs OFF
ADDI x1, x0, 12   # x1 = 12
ADDI x2, x1, 8    # EX->EX: 20
ADD  x3, x2, x1   # EX+MEM: 32
SUB  x4, x3, x2   # EX+MEM: 12
XOR  x5, x4, x3   # EX+MEM: 44
OR   x6, x5, x1   # EX->EX: 44
SW   x6, 0(x0)    # Fwd rs2->MEM`,
  },
  {
    id: 'branch-flush',
    name: 'Loop & Branch Flush',
    badge: 'Control Hazard',
    description:
      'Countdown accumulation loop demonstrating Predict-Not-Taken control hazards that flush 2 speculative instructions on every taken branch.',
    recommendedForwarding: true,
    code: `# Loop & Control Hazard Flush
# Taken BNE flushes IF & ID
ADDI x1, x0, 0    # sum = 0
ADDI x2, x0, 1    # term = 1
ADDI x3, x0, 5    # bound = 5
loop:
  ADD  x1, x1, x2 # sum += term
  ADDI x2, x2, 1  # term++
  BNE  x2, x3, loop
SW   x1, 0(x0)    # MEM[0] = 10
ADDI x4, x1, 90   # x4 = 100`,
  },
  {
    id: 'fibonacci',
    name: 'Fibonacci',
    badge: 'Full Program',
    description:
      'Generates F(1)..F(7) = 1, 1, 2, 3, 5, 8, 13 and writes each term to Data Memory while exercising forwarding, loops, and memory ops.',
    recommendedForwarding: true,
    code: `# Fibonacci F(1)..F(7) -> MEM
# 1, 1, 2, 3, 5, 8, 13
ADDI x1, x0, 0    # prev = 0
ADDI x2, x0, 1    # curr = 1
ADDI x4, x0, 7    # count = 7
ADDI x5, x0, 0    # ptr = 0x00
fib_loop:
  SW   x2, 0(x5)  # MEM[ptr]=curr
  ADD  x3, x1, x2 # next=prev+cur
  ADD  x1, x2, x0 # prev = curr
  ADD  x2, x3, x0 # curr = next
  ADDI x5, x5, 4  # ptr += 4
  ADDI x4, x4, -1 # count--
  BNE  x4, x0, fib_loop
LW   x6, 24(x0)   # x6 = F(7)=13`,
  },
];
