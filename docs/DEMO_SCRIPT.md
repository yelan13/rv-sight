# RV-Sight — Demo Video Storyboard & Voiceover Script (~1m 45s)

> **GenHacks Video Specifications:**
> - Target length: **90–120 seconds** (~1:45 at a crisp, natural pace; well under the 3-minute limit).
> - Resolution: **1920×1080** @ 30fps (`H.264 / yuv420p / faststart`) with smooth real-time cursor motion, click ripples, intro title card, and outro card with GitHub + Live Demo URLs.
> - Upload to **YouTube or Vimeo** with **embedding turned ON**, and attach `rv-sight-demo.srt` as English captions.

---

## Part 1: Timestamped Recording Storyboard

| Time | On-Screen Action | Spoken Narration (English) |
| --- | --- | --- |
| **0:00 – 0:13** | **Intro Title Card** (`RV-Sight` + subtitle + badges) fades smoothly into the live 1920×1080 IDE on `Load-Use Hazard` (`C5/15`). Glide cursor across the 5-stage SVG datapath and click `Step Forward` (`C5 → C6 → C7`) to show live pipeline flow. | "Meet RV-Sight—an educational 5-stage pipeline simulator, hazard visualizer, instruction scheduler, and IEEE 1364 VCD waveform viewer for RISC-V RV32I, running 100% client-side in your browser." |
| **0:13 – 0:35** | Click **`EX-EX Forwarding`** preset. Hover KPI (`11 cycles, 0 stalls, CPI 1.57`), step forward to show green `EX→EX` and cyan `MEM→EX` bypass wires. Click **`Forwarding`** OFF (`23 cycles, 12 stalls, CPI 3.29`), then click **`Forwarding`** back ON and step forward to restore active bypass arcs. | "On this back-to-back ALU and store-word chain, Data Forwarding finishes in eleven cycles with zero stalls—bypassing EX-MEM and MEM-WB operands, including both store-word source registers. Disable Forwarding, and twelve RAW stall bubbles more than double execution to twenty-three cycles, pushing CPI from 1.57 to 3.29. Turn it back on, and every bypass wire lights up live." |
| **0:35 – 0:59** | Click **`Load-Use Hazard`** preset, glide over orange `STL` cells (`C3`, `C6`), and click **`Auto-Schedule / Optimize`**. Hover the green report card (`13.3% Faster`, `15→13 cycles`, `2→0 stalls`, `CPI 1.67→1.44`, `Equivalence Verified`), click **`Apply Schedule to Editor`**, and step forward across `C2–C6` with zero stalls. | "Even with forwarding, a Load-Use hazard after load-word still forces a one-cycle stall. Clicking Auto-Schedule builds a basic-block dependency DAG, fills both delay slots with independent instructions, and re-simulates both versions to verify final registers and memory match before applying. Stalls drop from two to zero, cycles fall from fifteen to thirteen, and CPI drops from 1.67 to 1.44—13.3 percent faster." |
| **0:59 – 1:20** | Click **`Loop & Branch Flush`** (show red `BRANCH TAKEN → FLUSH IF/ID` arc), click **`Fibonacci`** → **`Run to End`** → **`Data Memory`** tab (`1, 1, 2, 3, 5, 8, 13`), click `C5` column to time-travel, then click **`RV32I Base ISA`** preset and toggle **`HEX`** to show 32-bit machine words and `HALT: ECALL`. | "RV-Sight models Predict-Not-Taken branch flushes, byte-addressed little-endian memory with unaligned split access, and all 40-of-40 RV32I base instructions. Jump to the end of Fibonacci to inspect seven sequence values in Data Memory, click any cycle column to time-travel, or inspect canonical 32-bit machine code and clean ECALL halts in our RV32I Base preset." |
| **1:20 – 1:45** | Switch to **`Load-Use Hazard`**, click **`Waveform`** to open the **IEEE 1364 .VCD Waveform Viewer**, sweep across `10ns clk`, `stall`, `fwd_ex_ex`, and 32-bit `reg_x1`–`reg_x8`, preview **`Raw IEEE 1364`** briefly (~2.5s with scroll), click **`Download .VCD`**, close modal, click **`Share`**, and transition into the **Outro Card** with GitHub and Live Demo URLs. | "Finally, inspect real digital timing in the built-in IEEE 1364 VCD Waveform Viewer—rendered directly from raw VCD output—download traces for GTKWave, or copy a shareable link in one click. Backed by 24 unit tests and 3 end-to-end tests, RV-Sight brings RISC-V pipelines to life right in your browser. Try the live demo on GitHub Pages!" |

---

## Part 2: Pure English Voiceover Script (Ready for Direct Narration / TTS)

> Word count: **~259 words** (~1 minute 40 seconds of narration, ~1 minute 45 seconds total with intro/outro cards). No timestamps or stage cues.

Meet RV-Sight—an educational 5-stage pipeline simulator, hazard visualizer, instruction scheduler, and IEEE 1364 VCD waveform viewer for RISC-V RV32I, running 100% client-side in your browser.

On this back-to-back ALU and store-word chain, Data Forwarding finishes in eleven cycles with zero stalls—bypassing EX-MEM and MEM-WB operands, including both store-word source registers. Disable Forwarding, and twelve RAW stall bubbles more than double execution to twenty-three cycles, pushing CPI from 1.57 to 3.29. Turn it back on, and every bypass wire lights up live.

Even with forwarding, a Load-Use hazard after load-word still forces a one-cycle stall. Clicking Auto-Schedule builds a basic-block dependency DAG, fills both delay slots with independent instructions, and re-simulates both versions to verify final registers and memory match before applying. Stalls drop from two to zero, cycles fall from fifteen to thirteen, and CPI drops from 1.67 to 1.44—13.3 percent faster.

RV-Sight models Predict-Not-Taken branch flushes, byte-addressed little-endian memory with unaligned split access, and all 40-of-40 RV32I base instructions. Jump to the end of Fibonacci to inspect seven sequence values in Data Memory, click any cycle column to time-travel, or inspect canonical 32-bit machine code and clean ECALL halts in our RV32I Base preset.

Finally, inspect real digital timing in the built-in IEEE 1364 VCD Waveform Viewer—rendered directly from raw VCD output—download traces for GTKWave, or copy a shareable link in one click. Backed by 24 unit tests and 3 end-to-end tests, RV-Sight brings RISC-V pipelines to life right in your browser. Try the live demo on GitHub Pages!
