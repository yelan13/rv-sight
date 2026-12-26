# GenHacks 2026 — Devpost Project Submission Copy

> Copy each section below directly into the corresponding field on your Devpost submission form.

---

## Project Name
**RV-Sight**

## Tagline
Interactive educational 5-stage RISC-V (RV32I) pipeline simulator, hazard visualizer, DAG instruction scheduler, and IEEE 1364 VCD waveform viewer—100% client-side.

## Track
**AI, Agentic Systems, Cybersecurity, and Dev Tools** *(Dev Tools)*

## Links
- **Live Demo:** https://yelan13.github.io/rv-sight/
- **GitHub Repository:** https://github.com/yelan13/rv-sight
- **Demo Video:** *(Add YouTube/Vimeo link with embedding enabled after upload)*

---

## Inspiration

Every computer science and electrical engineering student—and every engineer working close to RISC-V silicon—eventually hits the same wall: CPU pipelining is notoriously hard to debug in your head. You read textbook diagrams about `EX→EX` forwarding, Load-Use bubbles, and branch flushes, yet when you want to test real RISC-V assembly, you either have to install heavy desktop EDA toolchains (Verilog simulators, cross-compilers, and GTKWave) or settle for barebones text emulators that hide what is happening inside the pipeline latches.

We built **RV-Sight** to bridge that gap: a zero-install, browser-native developer tool that combines **immediate visual intuition** (watch data bypass wires pulse and stalls vanish in real time) with an **instruction-level 5-stage educational pipeline model**, deterministic basic-block instruction scheduling, and industry-standard `.vcd` waveform viewing and export.

---

## What it does

**RV-Sight** is a 100% client-side RISC-V (RV32I) pipeline analysis and optimization IDE shipped with **5 built-in presets** (`Load-Use Hazard`, `EX-EX Forwarding`, `Loop & Branch Flush`, `Fibonacci`, and `RV32I Base ISA`):

1. **Two-Pass RV32I Assembler (40/40 Base ISA + NOP)**: Write or edit RISC-V assembly using `x0`–`x31` or standard ABI aliases (`zero`, `ra`, `sp`, `t0`–`t6`, `a0`–`a7`), labels, comments, and all **40/40 RV32I base** instructions (excluding `FENCE.I`, Zicsr, and extensions) plus `NOP`. Toggle `ISA` for a quick opcode sheet, toggle `HEX` to inspect canonical 32-bit RV32I machine words, or read line-numbered English syntax diagnostics.
2. **Educational 5-Stage Pipeline Datapath & Time-Travel Timeline**: Watch every instruction advance through `IF → ID → EX → MEM → WB` (no caches, static predict-not-taken branch resolution in EX) on an animated SVG datapath diagram and synchronized space-time Gantt chart. Toggle **Forwarding (`ON` / `OFF`)** live to see `EX/MEM → EX` and `MEM/WB → EX` bypass wires activate—or see how disabling forwarding injects RAW stall bubbles and drives up CPI (on our `EX-EX Forwarding` preset, turning forwarding ON cuts execution from **23 cycles / 12 stalls / CPI 3.29** down to **11 cycles / 0 stalls / CPI 1.57**—a **52% cycle reduction** with identical final state).
3. **Byte-Addressed Little-Endian Memory & Structured Hazard Inspector**: Models a sparse byte-addressed little-endian 32-bit address space supporting `LB`/`LH`/`LBU`/`LHU`/`SB`/`SH`/`LW`/`SW` and transparent **unaligned split access** (including cross-word boundaries and 32-bit unsigned wrap-around). Every detected hazard (`Load-Use Stall`, `RAW Stall`, `Control Flush`, `Data Forwarding`, and `ECALL`/`EBREAK` halt) is explained in plain English using a **Cause → Action → Tip** breakdown.
4. **One-Click DAG Instruction Scheduler (`Auto-Schedule / Optimize`)**: Analyzes RAW, WAR, WAW, and byte-interval memory-alias dependencies within each basic block and reorders independent instructions into hazard delay slots. On our `Load-Use Hazard` preset, a single click eliminates both Load-Use stalls (**`15 → 13 cycles`**, **`2 → 0 stalls`**, **`CPI 1.67 → 1.44`**, **13.3% faster**), re-simulates both versions to verify final registers and memory match before applying (**`Equivalence Verified`**), and lets you `Apply` or `Revert` in one click.
5. **Built-In IEEE 1364 `.VCD` Waveform Viewer & Shareable Links**: Inspect real digital timing waveforms (`10ns` clock, `pc`, `stall`, `flush`, `fwd_ex_ex`, `fwd_mem_ex`, and 32-bit register buses) directly inside the browser via our GTKWave-style **Waveform Viewer**—parsed live from the exact IEEE 1364-2001 `.vcd` output—or click **`Export .VCD`** to open in **GTKWave**, and click **`Share`** to copy a zero-backend URL encoding your assembly code and forwarding config.

---

## How we built it

We separated **RV-Sight** into two strictly decoupled layers using **TypeScript, React 19, Vite 8, Tailwind CSS v4, Vitest, and Playwright**:

- **Deterministic Core Engine (`src/core/`)**: Pure, zero-DOM TypeScript modules covering the two-pass RV32I assembler (`assembler.ts`), educational 5-stage pipeline model (`simulator.ts`), basic-block DAG list scheduler (`optimizer.ts`), and IEEE 1364 `.vcd` exporter/parser (`vcdExporter.ts`). Every cycle produces an immutable `CycleSnapshot`, powering instant scrubbing, step-back, and time-travel across the entire execution trace.
- **Dark Engineering IDE (`src/components/`)**: Built for a dense, single-screen desktop layout (with narrow-screen scrolling) featuring synchronized editor stage gutters, a custom SVG datapath with animated CSS dash-flow wires, clickable Gantt chart columns, collapsible `x0`–`x31` register and data memory monitors (`DEC` / full 32-bit `HEX`), an in-browser `.vcd` waveform modal, and global keyboard shortcuts (`Space`, `←/→`, `R`).
- **Automated Verification & CI (`src/core/__tests__/`, `e2e/`, `.github/workflows/ci.yml`)**: Verified with 24 Vitest unit tests (40/40 RV32I encoding, `SLLI`/`SRLI`/`SRAI` validation, byte-addressed little-endian memory & cross-word split access, `SW`/`SB`/`SH` dual-operand forwarding, `LB`/`LH` load-use stalls, `ECALL`/`EBREAK` halt, README benchmark metrics, and strict `.vcd` format checks) plus 3 Playwright E2E tests running in GitHub Actions CI.

---

## Challenges we ran into

- **Store (`SB`/`SH`/`SW`) Dual-Operand Hazards**: Many simplified classroom simulators forget that store instructions read *two* source registers—both the base address (`rs1`) and the store payload (`rs2`). Ensuring our hazard unit detects Load-Use and RAW dependencies on *both* `rs1` and `rs2`, and forwards `rs2` cleanly into `EX/MEM.storeData` while the ALU computes `rs1 + imm`, took careful microarchitectural design and dedicated unit tests.
- **Byte-Addressed Little-Endian Memory with Unaligned Split Access**: Upgrading from word-aligned storage to full byte-addressed little-endian memory (`LB`/`LH`/`LBU`/`LHU`/`SB`/`SH`) required handling cross-word accesses (such as `SH` at `0x03` and `LW` wrapping around `0xFFFFFFFE` via `>>> 0`) while reconstructing 4-byte-aligned words cleanly for the memory inspector and preserving backward compatibility.
- **Control Flush & System Halt Priority**: When Data Forwarding is OFF and a taken branch or `ECALL`/`EBREAK` resolves in `EX`, a speculative wrong-path instruction sitting in `ID` may have a RAW dependency on an earlier instruction. In hardware, the flush/halt must take priority over stalling the wrong-path instruction; we modeled and unit-tested this interaction explicitly.
- **Safe Instruction Scheduling & GTKWave `.vcd` Compliance**: Our DAG scheduler checks exact byte-range intervals for static memory alias safety and runs an automated final-state equivalence check across registers and memory before accepting any schedule. For `.vcd` export, we strictly enforced IEEE 1364 scalar and 32-bit vector formatting rules and verified them via round-trip parsing.

---

## Accomplishments that we're proud of

- **100% client-side, deterministic simulation**: Every CPI metric, forwarding pulse, register/memory diff, speedup percentage, and `.vcd` waveform is computed live from our TypeScript pipeline engine directly in the browser with no backend or API keys.
- **Complete 40/40 RV32I base ISA with automated verification**: Covers all 40 base integer instructions (+ `NOP`), byte-addressed little-endian memory, 24 Vitest unit tests, 3 Playwright E2E tests, and green GitHub Actions CI.
- **Built for both experts and learners**: Hardware engineers get 32-bit machine-code inspection, `SW` dual-source forwarding, and IEEE 1364 `.vcd` viewing/export, while students get plain-English `Cause / Action / Tip` explanations and instant visual before/after feedback.

---

## What we learned

Building an educational 5-stage pipeline simulator highlighted how delicate pipeline control interactions really are—especially split-cycle register files, `EX/MEM` vs. `MEM/WB` forwarding priority when two in-flight instructions target the same `rd`, `SLTIU` sign-extension prior to unsigned comparison, `JALR` LSB masking, and keeping bubbles or flushed instructions out of `instructionsRetired`. We also learned how strongly clear visual hierarchy—such as deduplicating simultaneous `rs1 & rs2` forwarding badges and providing an in-browser waveform viewer—accelerates understanding.

---

## What's next for RV-Sight

- **Dynamic Branch Prediction**: Add selectable 1-bit, 2-bit saturating counter, and Branch Target Buffer (BTB) predictors to compare branch misprediction penalties live.
- **Memory Hierarchy & Cache Simulator**: Extend the `MEM` stage with a configurable L1 Data Cache (direct-mapped / set-associative) showing cache hits, misses, and AMAT impact.
- **Expanded Extensions**: Add RV32M (`MUL`/`DIV`) and optional CSR / trap-handler support for deeper systems-programming labs.

---

## Built With
`TypeScript`, `React`, `Vite`, `Tailwind CSS`, `Vitest`, `Playwright`, `SVG`, `RISC-V`, `HTML5`, `CSS3`

---

## Open-Source Libraries & AI Tools Disclosure

In accordance with GenHacks rules, the following open-source tools and development aids were used:
- **Open-Source Libraries**: React 19, TypeScript, Vite, Tailwind CSS, Lucide React, Vitest, Playwright, and Oxlint.
- **AI Tools**: AI coding assistants were used to help generate React/Tailwind UI boilerplate, polish documentation, and scaffold additional unit/E2E test cases. Core RISC-V pipeline architecture decisions, 40/40 ISA specifications, byte-addressed memory semantics, DAG scheduling rules, and final verification were directed and reviewed by the team during the GenHacks submission period.
