# RV-Sight

**A browser-native educational 5-stage RISC-V (RV32I) pipeline simulator, interactive hazard visualizer, basic-block DAG instruction scheduler, and IEEE 1364 `.vcd` waveform viewer/exporter.**

[![Built with Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![React + TypeScript](https://img.shields.io/badge/React_19-TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vitest](https://img.shields.io/badge/Vitest-24%2F24_Passing-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)
[![Playwright E2E](https://img.shields.io/badge/Playwright-3%2F3_E2E-2EAD33?logo=playwright&logoColor=white)](https://playwright.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Live Demo:** https://yelan13.github.io/rv-sight/  
> **Demo Video:** https://youtu.be/Vo_XUf790uI  
> **Hackathon Track:** GenHacks — *AI, Agentic Systems, Cybersecurity, and Dev Tools*

![RV-Sight Dark Engineering IDE](docs/screenshot.png)

---

## Overview

**RV-Sight** is a client-side web application for inspecting how a classic 5-stage in-order RISC-V pipeline (`IF → ID → EX → MEM → WB`) executes RV32I assembly instructions. It pairs an interactive assembly editor with an animated SVG datapath, a clickable cycle-by-cycle Gantt timeline, a basic-block list scheduler, and an IEEE 1364-2001 `.vcd` waveform viewer/exporter—requiring no backend or local toolchain installation.

## Core Capabilities

- **Two-Pass RV32I Assembler (`src/core/assembler.ts`)**
  - Implements **40/40 RV32I base** integer instructions (excluding `FENCE.I` / Zifencei, CSRs / Zicsr, and standard extensions) plus the `NOP` pseudo-instruction:
    - **U / J / Jump**: `LUI`, `AUIPC`, `JAL`, `JALR`
    - **Branch**: `BEQ`, `BNE`, `BLT`, `BGE`, `BLTU`, `BGEU`
    - **Load / Store**: `LB`, `LH`, `LW`, `LBU`, `LHU`, `SB`, `SH`, `SW`
    - **ALU / Shift**: `ADD`, `SUB`, `SLL`, `SLT`, `SLTU`, `XOR`, `SRL`, `SRA`, `OR`, `AND`, `ADDI`, `SLTI`, `SLTIU`, `XORI`, `ORI`, `ANDI`, `SLLI`, `SRLI`, `SRAI`
    - **System / Sync**: `FENCE`, `ECALL`, `EBREAK` (+ `NOP`)
  - Supports labels (including inline labels), `#` / `//` comments, `x0`–`x31` and standard RISC-V ABI register aliases, canonical 32-bit RV32I machine-code encoding (`HEX` column), strict `SLLI`/`SRLI`/`SRAI` `imm[11:5]` validation, and line-accurate English syntax diagnostics.
- **Educational 5-Stage Pipeline Model (`src/core/simulator.ts`)**
  - Models an instruction-level 5-stage educational pipeline (`IF → IF/ID → ID → ID/EX → EX → EX/MEM → MEM → MEM/WB → WB`) with no caches, no dynamic branch predictor (static predict-not-taken resolved in EX), a split-cycle register file (WB writes in the first half-cycle before ID reads), hardwired `x0 = 0`, clean halt on `ECALL`/`EBREAK`, `FENCE` treated as a NOP/barrier, and a 500-cycle infinite-loop safety cap.
  - **Toggleable Data Forwarding (`ON` / `OFF`)**: Models `EX/MEM → EX` (higher priority) and `MEM/WB → EX` forwarding paths covering both source operands (`rs1` and `rs2`), including `SB`/`SH`/`SW` base address (`rs1`) and store payload (`rs2`), plus `JALR` (`rs1`).
  - **32-Bit Semantics & Accurate CPI**: Enforces 32-bit two's complement arithmetic, signed vs. unsigned comparisons (`SLT`/`SLTU`, sign-extended `SLTIU`, `BLT`/`BLTU`, `BGE`/`BGEU`), `JALR` target LSB clearing (`& ~1`), and CPI calculation where only retired architectural instructions (never bubbles or flushed wrong-path ops) increment `instructionsRetired`.
- **Byte-Addressed Little-Endian Memory Model**
  - Stores data memory in a sparse byte-addressed little-endian map across the 32-bit unsigned address space (`0x00000000`–`0xFFFFFFFF`).
  - Supports sign-extending (`LB`, `LH`, `LW`) and zero-extending (`LBU`, `LHU`) loads as well as partial stores (`SB`, `SH`, `SW`).
  - **Unaligned & Out-of-Bounds Policy**: Uses **transparent little-endian split access** for unaligned halfword/word accesses (including cross-word boundaries and 32-bit unsigned `>>> 0` address wrap-around such as `LW` at `0xFFFFFFFE`). Unwritten addresses read as `0x00` and never throw out-of-bounds exceptions; UI and trace snapshots reconstruct affected 4-byte-aligned words in little-endian order.
- **Basic-Block DAG Instruction Scheduler (`src/core/optimizer.ts`)**
  - Partitions assembly into basic blocks bounded by labels, branches/jumps, `FENCE`, and `ECALL`/`EBREAK`; builds a dependency DAG (RAW, WAR, WAW, and byte-interval memory alias ordering); and applies heuristic list scheduling to fill Load-Use and RAW delay slots.
  - **Automated Final-State Equivalence Check**: Re-simulates both the original and rescheduled programs under the active pipeline configuration and verifies that final `x0`–`x31` registers and final data memory match identically before reporting `Cycles`, `Stalls`, `CPI`, and `Speedup %`.
- **Built-In IEEE 1364 `.vcd` Waveform Viewer & Exporter (`src/core/vcdExporter.ts` + `VcdWaveformModal.tsx`)**
  - Generates IEEE 1364-2001 `.vcd` traces (`1ns` timescale, `10ns` clock period with `5ns` half-cycle edges, scalar `0<id>`/`1<id>`, and 32-bit unsigned binary buses `b<32-bit> <id>`) compatible with **GTKWave**, and parses the exact generated `.vcd` output into an in-browser digital waveform viewer.

![RV-Sight Built-In IEEE 1364 VCD Waveform Viewer](docs/waveform-preview.png)

- **Dark Engineering IDE & Shareable URLs (`src/components/`)**
  - Stage-highlighted assembly editor with `ISA` quick-reference drawer and `HEX` machine-code gutter, animated SVG datapath, click-to-seek Gantt timeline, collapsible Register (`DEC` / full 32-bit `HEX`) and Data Memory inspector, structured `Cause / Action / Tip` Hazard Inspector, keyboard shortcuts (`Space`, `←/→`, `R`), and URL-hash **`Share`** links (`#rv=...`).

---

## Verified Preset Measurements

All numbers below are produced directly by the simulator and verified by our Vitest benchmark test (with key flows also covered by Playwright E2E):

| Preset Program | Configuration | Cycles | Instructions Retired | Stall Cycles | Flushed Ops | Final CPI | Notes |
| --- | --- | :---: | :---: | :---: | :---: | :---: | --- |
| **Load-Use Hazard** | Forwarding ON (Original) | 15 | 9 | 2 | 0 | 1.67 | 2 Load-Use stalls after `LW` |
| **Load-Use Hazard** | Forwarding ON (**Auto-Scheduled**) | **13** | 9 | **0** | 0 | **1.44** | **13.3% faster** (`-2 stalls`), final state verified |
| **EX-EX Forwarding** | Forwarding OFF | 23 | 7 | 12 | 0 | 3.29 | 12 RAW bubbles across back-to-back ALU + `SW` |
| **EX-EX Forwarding** | Forwarding ON | **11** | 7 | **0** | 0 | **1.57** | **52% cycle reduction** (`-12 cycles`), identical final state |
| **Loop & Branch Flush** | Forwarding ON | 27 | 17 | 0 | 6 | 1.59 | 3 taken `BNE` iterations × 2 wrong-path ops flushed |
| **Fibonacci** | Forwarding ON | 70 | 54 | 0 | 6 | 1.30 | Stores `F(1)..F(7) = 1, 1, 2, 3, 5, 8, 13` into `MEM[0x00..0x18]` |
| **RV32I Base ISA** | Forwarding ON | 26 | 17 | 1 | 4 | 1.53 | `LUI/AUIPC`, `SB/SH/LB/LBU/LHU`, `SLTU/SLTIU`, `JALR`, `FENCE`, `ECALL` halt |
| **RV32I Base ISA** | Forwarding OFF | 31 | 17 | 6 | 4 | 1.82 | Identical final registers & memory, clean `HALT: ECALL` |

---

## System Architecture

```mermaid
flowchart LR
  Editor["RV32I Assembly Editor"] --> Asm["Two-Pass Assembler\n(assembler.ts)"]
  Asm --> Sim["5-Stage Pipeline Simulator\n(simulator.ts)"]
  Asm --> Opt["Basic-Block DAG Scheduler\n(optimizer.ts)"]
  Opt -->|"Before/After State Check"| Sim
  Sim -->|"CycleSnapshot[] + Timeline + Hazards"| UI["Dark Engineering IDE\n(SVG Datapath, Gantt, State, Inspector)"]
  Sim -->|"Signal Trace"| VCD["IEEE 1364 .VCD Exporter\n(vcdExporter.ts)"]
  VCD -->|"In-Browser Viewer / Download .vcd"| GTK["Built-In Viewer & GTKWave"]
```

---

## Limitations

To keep the microarchitectural model transparent and educational, RV-Sight has the following explicit limitations:

- **Assembly-Only Input (No ELF Loading)**: Supports hand-written RV32I assembly and built-in presets only. Loading compiled **ELF** (`.elf`) binaries, object files, or linker scripts is **not supported**.
- **ISA Scope**: Implements the **40/40 RV32I base** integer instruction set (+ `NOP`). Does **not** support `FENCE.I` (Zifencei), CSR instructions (Zicsr), privileged instructions (`MRET`/`SRET`/`WFI`), or standard extensions (`M`, `A`, `F`, `D`, `C`).
- **Simplified Pipeline Microarchitecture**: Models an instructional 5-stage in-order pipeline with **no instruction/data caches**, **no TLB/virtual memory**, **no dynamic branch predictor** (static predict-not-taken resolved in EX), and fixed 1-cycle memory latency.
- **No Traps, Exceptions, or Interrupts**: `ECALL` and `EBREAK` perform a clean simulation halt rather than trapping into a supervisor/machine exception handler; misaligned memory accesses use transparent split access instead of raising an address-misaligned exception.
- **Static Intra-Block Scheduling Only**: The DAG scheduler reorders instructions strictly within individual basic blocks and does not perform cross-branch scheduling, register renaming, or loop unrolling.

---

## Getting Started Locally

### Prerequisites
- Node.js 20+ and npm 10+
- Chrome (for running Playwright E2E tests via `channel: 'chrome'`)

### Commands

```bash
# Install dependencies
npm install

# Start local development server
npm run dev

# Run static linting (oxlint)
npm run lint

# Run Vitest unit test suite (24 tests)
npm test

# Type-check and build production bundle into dist/
npm run build

# Build and run Playwright E2E tests against preview (requires Chrome)
npm run test:e2e
```

## Deployment

RV-Sight is 100% client-side (`vite.config.ts` uses `base: './'`), so the static output in `dist/` deploys cleanly to **GitHub Pages** or **Vercel** with no backend or environment variables.

---

## Project Status

RV-Sight is an **educational and learning-focused open-source project** created for interactive exploration of RISC-V pipelining, data/control hazards, and basic-block instruction scheduling. Maintenance is **best-effort**: pull requests and bug reports are welcome, though prompt issue turnaround or a long-term feature roadmap is not guaranteed.

---

## Open-Source Libraries & AI Tools Disclosure

- **Open-Source Libraries & Tools**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Vitest, Playwright, and Oxlint.
- **Typography**: Google Fonts (`Inter` and `JetBrains Mono`).
- **AI Assistance**: AI coding assistants were used to help draft React/Tailwind UI component layouts, styling boilerplate, documentation sections, and additional test scaffolding. Architecture choices, RV32I ISA encoding specifications, byte-addressed memory semantics, pipeline hazard rules, and final verification were defined and reviewed by the project maintainer (`yelan13`).

---

## License

Licensed under the [MIT License](LICENSE) (Copyright © 2026 yelan13).
