# GenHacks 2026 — Devpost Project Submission Copy

> Copy each section below directly into the corresponding field on your Devpost submission form.

---

## Project Name
**RV-Sight**

## Tagline
Interactive RISC-V (RV32I) 5-stage pipeline simulator, hazard visualizer, DAG instruction scheduler, and VCD waveform exporter—100% in your browser.

## Track
**AI, Agentic Systems, Cybersecurity, and Dev Tools** *(Dev Tools)*

---

## Inspiration

Every computer science and electrical engineering student—and every engineer working close to RISC-V silicon—eventually hits the same wall: CPU pipelining is notoriously hard to debug in your head. You read textbook diagrams about `EX→EX` forwarding, Load-Use bubbles, and branch flushes, yet when you want to test real RISC-V assembly, you either have to install heavy desktop EDA toolchains (Verilog simulators, cross-compilers, and GTKWave) or settle for barebones text emulators that hide what is happening inside the pipeline latches.

We built **RV-Sight** to bridge that gap: a zero-install, browser-native developer tool that gives you both **immediate visual intuition** (watch data bypass wires pulse and stalls vanish in real time) and **genuine hardware-engineering rigor** (cycle-accurate simulation, automated dependency-aware instruction scheduling, and industry-standard `.vcd` waveform export).

---

## What it does

**RV-Sight** is a complete client-side RISC-V (RV32I) pipeline analysis and optimization IDE:

1. **Real Two-Pass RV32I Assembler with Live Diagnostics**: Write or edit RISC-V assembly using `x0`–`x31` or standard ABI aliases (`zero`, `ra`, `sp`, `t0`–`t6`, `a0`–`a7`), labels, comments, and 22 core instructions (`ADD`, `SUB`, `AND`, `OR`, `XOR`, `SLT`, `SLL`, `SRL`, `SRA`, `ADDI`, `ANDI`, `ORI`, `XORI`, `SLTI`, `LW`, `SW`, `BEQ`, `BNE`, `BLT`, `BGE`, `JAL`, `NOP`). Toggle the `HEX` gutter to inspect exact 32-bit RV32I machine words, or get line-numbered English diagnostics on syntax errors.
2. **Cycle-Accurate 5-Stage Pipeline Datapath & Time-Travel Timeline**: Watch every instruction advance through `IF → ID → EX → MEM → WB` on an animated SVG datapath diagram and synchronized space-time Gantt chart. Toggle **Data Forwarding (`ON` / `OFF`)** live to see `EX/MEM → EX` and `MEM/WB → EX` bypass wires activate—or see how turning forwarding off injects RAW stall bubbles and drives up CPI (for example, on our `EX-EX Forwarding` preset, turning forwarding ON cuts execution from **23 cycles / 12 stalls / CPI 3.29** down to **11 cycles / 0 stalls / CPI 1.57**—a **52% cycle reduction** with identical final state).
3. **Structured Hazard Inspector**: Every detected hazard (`Load-Use Stall`, `RAW Stall`, `Control Flush`, and `Data Forwarding`) is explained in plain English using a **Cause → Action → Tip** breakdown so both hardware engineers and beginners immediately understand *why* the pipeline reacted and *how* to optimize it.
4. **One-Click DAG Instruction Scheduler (`Auto-Schedule / Optimize`)**: Analyzes RAW, WAR, WAW, and memory-alias dependencies within each basic block and reorders independent instructions into hazard delay slots. On our `Load-Use Hazard` preset, a single click eliminates both Load-Use stalls (**`15 → 13 cycles`**, **`2 → 0 stalls`**, **`CPI 1.67 → 1.44`**, **13.3% faster**), displays an **`Equivalence Verified`** badge after re-simulating both programs to prove every register and memory word matches identically, and lets you `Apply` or `Revert` in one click.
5. **Built-In IEEE 1364 `.VCD` Waveform Viewer & Shareable Links**: Inspect real digital timing waveforms (`10ns` clock, `pc`, `stall`, `flush`, `fwd_ex_ex`, `fwd_mem_ex`, and 32-bit register buses) directly inside the browser via our GTKWave-style **Waveform Viewer**—parsed live from the exact IEEE 1364-2001 `.vcd` output—or click **`Export .VCD`** to open in **GTKWave**, and click **`Share`** to copy a zero-backend URL encoding your assembly code and forwarding config.

---

## How we built it

We separated **RV-Sight** into two strictly decoupled layers using **TypeScript, React 19, Vite 8, Tailwind CSS v4, and Vitest**:

- **Deterministic Core Engine (`src/core/`)**: Pure, zero-DOM TypeScript modules covering the two-pass RV32I assembler (`assembler.ts`), cycle-accurate 5-stage simulator (`simulator.ts`), basic-block DAG list scheduler (`optimizer.ts`), and IEEE 1364 `.vcd` exporter (`vcdExporter.ts`). Every cycle produces an immutable `CycleSnapshot`, powering instant scrubbing, step-back, and time-travel across the entire execution trace.
- **Dark Engineering IDE (`src/components/`)**: Built for a dense, single-screen 1080p/900p developer layout with synchronized editor stage gutters, a custom SVG datapath with animated CSS dash-flow wires, clickable Gantt chart columns, collapsible `x0`–`x31` register and word-addressed memory monitors (with `DEC`/`HEX` formatting and live write highlighting), and global keyboard shortcuts (`Space`, `←/→`, `R`).
- **Automated Hardware Verification (`src/core/__tests__/`)**: Verified with 15 Vitest unit tests checking instruction encoding, forwarding vs. non-forwarding architectural equivalence across all 4 presets, `SW` dual-operand forwarding, 32-bit two's complement edge cases, CPI retirement accuracy, optimizer alias safety, and strict `.vcd` regex format validation.

---

## Challenges we ran into

- **Store-Word (`SW`) Dual-Operand Hazards**: Many simplified classroom simulators forget that `SW rs2, offset(rs1)` reads *two* source registers—both the base address (`rs1`) and the store payload (`rs2`). Ensuring our hazard unit detects Load-Use and RAW dependencies on *both* `rs1` and `rs2`, and forwards `rs2` cleanly into `EX/MEM.storeData` while the ALU computes `rs1 + imm`, took careful microarchitectural design and dedicated unit tests.
- **Control Flush Priority Over Wrong-Path Stalls**: When Data Forwarding is OFF and a taken branch resolves in `EX`, a speculative wrong-path instruction sitting in `ID` might have a RAW dependency on an earlier instruction. In real hardware, the branch flush must take priority over stalling the wrong-path instruction; we caught and verified this subtle interaction in both the simulator and our test suite.
- **Exact 32-Bit Two's Complement Arithmetic in JavaScript**: JavaScript numbers are IEEE-754 floats, so we rigorously enforced 32-bit signed (`| 0`) vs. unsigned (`>>> 0`) boundaries for wrap-around overflow (`0x7FFFFFFF + 1 = -2147483648`), arithmetic vs. logical right shifts (`SRA` vs. `SRL`), and signed comparisons (`SLT`, `BLT`, `BGE`).
- **Safe Instruction Scheduling & GTKWave `.vcd` Compliance**: To make the optimizer genuinely trustworthy, we implemented static disjoint-address checking for `LW`/`SW` plus mandatory dual-simulation equivalence verification. For `.vcd` export, we strictly enforced IEEE 1364 rules—no spaces in 1-bit scalars (`0!`/`1!`), exact 32-bit unsigned binary with a single space for vectors (`b000...1010 "`), and real half-cycle `clk` edges—so GTKWave parses exports with zero warnings.

---

## Accomplishments that we're proud of

- **Zero fake data, zero backend dependencies**: Every CPI metric, forwarding pulse, register change, speedup percentage, and `.vcd` waveform is computed from real cycle-accurate simulation directly in the browser.
- **Compiler-grade optimizer with proof of correctness**: Rather than blindly rearranging lines, our DAG list scheduler proves `Equivalence Verified` across all 32 registers and full Data Memory on every optimization run.
- **Built for both experts and learners**: Hardcore hardware engineers get 32-bit machine code inspection, `SW` dual-source forwarding, and GTKWave `.vcd` export, while newcomers get plain-English `Cause / Action / Tip` explanations and instant visual feedback.

---

## What we learned

Building a cycle-accurate microarchitecture simulator taught us how delicate the boundary between pipeline control signals actually is—especially around split-cycle register files, `EX/MEM` vs. `MEM/WB` forwarding priority when two in-flight instructions target the same `rd`, and ensuring bubbles or squashed instructions never corrupt `instructionsRetired` or CPI. We also learned how much visual clarity matters: deduplicating simultaneous `rs1 & rs2` forwarding badges and landing users on an active forwarding/flush cycle makes complex hardware concepts click in under five seconds.

---

## What's next for RV-Sight

- **Dynamic Branch Prediction**: Add selectable 1-bit, 2-bit saturating counter, and Branch Target Buffer (BTB) predictors to compare branch misprediction penalties live.
- **Memory Hierarchy & Cache Simulator**: Extend the `MEM` stage with a configurable L1 Data Cache (direct-mapped / set-associative) showing cache hits, misses, and AMAT impact.
- **Expanded ISA & Interactive Benchmarks**: Add `JALR`, `LUI`, `AUIPC`, and RV32M (`MUL`/`DIV`), plus a built-in benchmark suite for side-by-side ISA and branch-predictor experiments.

---

## Built With
`TypeScript`, `React`, `Vite`, `Tailwind CSS`, `Vitest`, `SVG`, `RISC-V`, `HTML5`, `CSS3`

---

## Open-Source Libraries & AI Tools Disclosure

In accordance with GenHacks rules, the following open-source tools and development aids were used:
- **Open-Source Libraries**: React 19, TypeScript, Vite, Tailwind CSS, Lucide React, Vitest, and Oxlint.
- **AI Tools**: AI coding assistants were used to help generate React/Tailwind UI boilerplate, polish documentation, and scaffold additional unit test cases. All core RISC-V pipeline architecture decisions, hazard rules, DAG scheduling logic, and final verification were authored and reviewed by the team during the GenHacks submission period.
