# RV-Sight

**A browser-native, cycle-accurate RISC-V (RV32I) 5-stage pipeline simulator, interactive hazard visualizer, basic-block instruction scheduler, and IEEE 1364 `.vcd` waveform exporter.**

[![Built with Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![React + TypeScript](https://img.shields.io/badge/React_19-TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vitest](https://img.shields.io/badge/Vitest-15%2F15_Passing-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)
[![Zero Backend](https://img.shields.io/badge/Deployment-100%25_Client--Side-10B981)](#deployment)

> **Live Demo:** `[Insert your Vercel / GitHub Pages URL here]`  
> **Demo Video:** `[Insert your YouTube / Vimeo link here]`  
> **Hackathon Track:** GenHacks — *AI, Agentic Systems, Cybersecurity, and Dev Tools*

![RV-Sight Dark Engineering IDE](docs/screenshot.png)

---

## Why RV-Sight?

Understanding and optimizing pipelined CPUs usually requires installing heavy desktop toolchains (Verilog simulators, cross-compilers, and waveform viewers) or staring at static textbook diagrams. **RV-Sight** brings a real, cycle-accurate RV32I 5-stage microarchitecture directly into the browser with zero installation—combining an interactive assembly IDE, animated datapath visualization, deterministic compiler-grade instruction scheduling, an in-browser IEEE 1364 digital waveform viewer, and one-click `.vcd` export.

## Core Highlights

- **Real Two-Pass RV32I Assembler (`src/core/assembler.ts`)**
  - Supports `ADD`, `SUB`, `AND`, `OR`, `XOR`, `SLT`, `SLL`, `SRL`, `SRA`, `ADDI`, `ANDI`, `ORI`, `XORI`, `SLTI`, `LW`, `SW`, `BEQ`, `BNE`, `BLT`, `BGE`, `JAL`, and `NOP`.
  - Supports labels (including inline labels), `#` / `//` comments, numeric (`x0`–`x31`) and standard RISC-V ABI register aliases (`zero`, `ra`, `sp`, `t0`–`t6`, `s0`–`s11`, `a0`–`a7`), canonical 32-bit machine-code encoding (`HEX` toggle), and line-accurate English syntax diagnostics.
- **Cycle-Accurate 5-Stage Pipeline Simulator (`src/core/simulator.ts`)**
  - Models `IF → IF/ID → ID → ID/EX → EX → EX/MEM → MEM → MEM/WB → WB` with a split-cycle register file (WB writes in the first half-cycle before ID reads), hardwired `x0 = 0`, and a 500-cycle infinite-loop safety cap with live UI warning.
  - **One-Click Data Forwarding Toggle (`ON` / `OFF`)**: Implements `EX/MEM → EX` (higher priority) and `MEM/WB → EX` bypass paths covering **both source operands (`rs1` and `rs2`)**—including `SW` base address (`rs1`) and store data (`rs2`).
  - **Strict Hardware Semantics**: Enforces 32-bit two's complement ALU arithmetic and signed/unsigned shifts (`SRA` vs `SRL`), static Predict-Not-Taken branch resolution in EX (flushing 2 wrong-path instructions on taken branches), and accurate CPI computation that never counts stall bubbles or flushed instructions as retired.
- **Basic-Block DAG Instruction Scheduler (`src/core/optimizer.ts`)**
  - Partitions assembly into basic blocks bounded by labels and control-flow instructions, builds a dependency DAG (RAW, WAR, WAW, and alias-safe memory ordering), and runs heuristic list scheduling to fill Load-Use and RAW delay slots.
  - **100% Automated Equivalence Verification**: Re-simulates both the original and scheduled programs and verifies every register (`x0`–`x31`) and every word of Data Memory match identically before presenting Before/After `Cycles`, `Stalls`, `CPI`, and `Speedup %`.
- **Built-In IEEE 1364 `.vcd` Waveform Viewer & Exporter (`src/core/vcdExporter.ts` + `VcdWaveformModal.tsx`)**
  - Exports real simulation traces to IEEE 1364-2001 `.vcd` files with `1ns` timescale, `10ns` clock period (`5ns` half-cycle toggling), strict 1-bit scalar (`0<id>`/`1<id>`) and 32-bit unsigned binary bus (`b<32-bit> <id>`) encoding—ready for **GTKWave** AND inspectable immediately in-browser via RV-Sight's built-in GTKWave-style **Digital Waveform Viewer** (plus raw IEEE 1364 source tab).

![RV-Sight Built-In IEEE 1364 VCD Waveform Viewer](docs/waveform-preview.png)

- **Interactive Dark Engineering IDE & Zero-Backend Sharing (`src/components/`)**
  - Synchronized stage-highlighted assembly editor, animated SVG datapath diagram, clickable time-travel Gantt timeline, collapsible Register/Data Memory diff inspector (with full 32-bit `HEX` layout), structured `Cause / Action / Tip` Hazard Inspector, keyboard shortcuts (`Space`, `←/→`, `R`), and one-click **`Share`** URL hash links encoding your assembly and forwarding config.

---

## Verified Benchmark Results (Built-In Presets)

All metrics below are computed live by RV-Sight's deterministic simulation engine (verified by Vitest):

| Preset Program | Configuration | Cycles | Instructions Retired | Stall Cycles | Flushed Ops | Final CPI | Key Takeaway |
| --- | --- | :---: | :---: | :---: | :---: | :---: | --- |
| **Load-Use Hazard** | Forwarding ON (Original) | 15 | 9 | 2 | 0 | 1.67 | 2 unavoidable Load-Use stalls after `LW` |
| **Load-Use Hazard** | Forwarding ON (**Auto-Scheduled**) | **13** | 9 | **0** | 0 | **1.44** | **13.3% faster** (`-2 stalls`), Equivalence Verified |
| **EX-EX Forwarding** | Forwarding OFF | 23 | 7 | 12 | 0 | 3.29 | 12 RAW stall bubbles across back-to-back ALU + `SW` |
| **EX-EX Forwarding** | Forwarding ON | **11** | 7 | **0** | 0 | **1.57** | **52% cycle reduction** (`-12 cycles`), identical state |
| **Loop & Branch Flush** | Forwarding ON | 27 | 17 | 0 | 6 | 1.59 | 3 taken `BNE` iterations × 2 wrong-path ops flushed |
| **Fibonacci** | Forwarding ON | 70 | 54 | 0 | 6 | 1.30 | Writes `F(1)..F(7) = 1, 1, 2, 3, 5, 8, 13` to `MEM[0x00..0x18]` |

---

## System Architecture

```mermaid
flowchart LR
  Editor["RV32I Assembly Editor"] --> Asm["Two-Pass Assembler\n(assembler.ts)"]
  Asm --> Sim["Cycle-Accurate 5-Stage Simulator\n(simulator.ts)"]
  Asm --> Opt["Basic-Block DAG Scheduler\n(optimizer.ts)"]
  Opt -->|"Before/After Equivalence Check"| Sim
  Sim -->|"CycleSnapshot[] + Timeline + Hazards"| UI["Dark Engineering IDE\n(SVG Datapath, Gantt, State, Inspector)"]
  Sim -->|"Real Signal Trace"| VCD["IEEE 1364 .VCD Exporter\n(vcdExporter.ts)"]
  VCD -->|"Download .vcd"| GTK["GTKWave / EDA Waveform Viewers"]
```

### Project Structure

```text
rv-sight/
├── index.html
├── vite.config.ts               # Relative base ('./') for Vercel & GitHub Pages
├── vitest.config.ts
├── docs/
│   ├── DEVPOST_SUBMISSION.md    # GenHacks Devpost project submission copy
│   └── DEMO_SCRIPT.md           # ~2.5-minute video demo storyboard & narration
└── src/
    ├── types/rv32i.ts           # Instruction, pipeline, hazard, and trace schemas
    ├── presets/programs.ts      # 4 curated RV32I demo programs
    ├── core/
    │   ├── registers.ts         # x0-x31 & ABI parser + 32-bit formatters
    │   ├── assembler.ts         # Two-pass RV32I assembler & 32-bit encoder
    │   ├── simulator.ts         # Cycle-accurate 5-stage pipeline engine
    │   ├── optimizer.ts         # Basic-block DAG list scheduler + equivalence verifier
    │   ├── vcdExporter.ts       # IEEE 1364-2001 .vcd generator
    │   └── __tests__/           # 15 Vitest hardware verification unit tests
    └── components/
        ├── TopToolbar.tsx       # Presets, transport, Forwarding toggle, KPIs, VCD export
        ├── AssemblyEditor.tsx   # Stage-highlighted editor, HEX view, diagnostics
        ├── DatapathDiagram.tsx  # Animated 5-stage SVG datapath & forwarding wires
        ├── PipelineTimeline.tsx # Interactive click-to-seek Gantt chart
        ├── StateInspector.tsx   # Collapsible x0-x31 register & data memory monitor
        └── HazardOptimizerPanel.tsx # Scheduler diff card & structured Hazard Inspector
```

---

## Getting Started Locally

### Prerequisites
- Node.js 20+ and npm 10+

### Install & Run

```bash
# Install dependencies
npm install

# Start local development server
npm run dev

# Run all 15 Vitest unit tests (assembler, simulator, optimizer, VCD format)
npm test

# Run static linting (oxlint)
npm run lint

# Type-check and build production bundle into dist/
npm run build
```

## Deployment

RV-Sight is 100% client-side with zero backend or API keys required. `vite.config.ts` is configured with `base: './'`, so the static output in `dist/` deploys cleanly on:

- **Vercel**: Import the GitHub repository, keep the Vite framework preset (`npm run build`, output `dist`), and deploy.
- **GitHub Pages**: Publish the `dist/` folder via GitHub Actions (`actions/deploy-pages`) with zero additional path configuration.

---

## Open-Source Libraries & AI Tools Disclosure

In compliance with GenHacks submission rules, we disclose the open-source packages and development tools used to build RV-Sight:

- **Open-Source Libraries & Frameworks**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React (icons), Vitest (unit testing), and Oxlint (linting).
- **Typography**: Google Fonts (`Inter` and `JetBrains Mono`).
- **AI Development Tools**: AI coding assistance was used during development for accelerating React/Tailwind UI component scaffolding, drafting documentation templates, and expanding edge-case unit test coverage. All microarchitectural specifications, RV32I pipeline hazard rules, DAG scheduling constraints, and final verification were designed, reviewed, and validated by the author.

---

## License

MIT License. Built for **GenHacks 2026**.
