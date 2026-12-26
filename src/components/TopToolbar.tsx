import {
  Activity,
  AlertTriangle,
  Check,
  Cpu,
  Download,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SkipBack,
  SkipForward,
  Zap,
} from 'lucide-react';
import type { CycleSnapshot, HaltReason, PresetProgram, SimulationMetrics } from '../types/rv32i';

interface TopToolbarProps {
  presets: PresetProgram[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
  forwardingEnabled: boolean;
  onToggleForwarding: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onReset: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onJumpToEnd: () => void;
  playbackSpeed: number;
  onChangeSpeed: (speed: number) => void;
  currentCycleIndex: number;
  totalCycles: number;
  onSeekCycle: (index: number) => void;
  currentSnapshot: CycleSnapshot | null;
  finalMetrics: SimulationMetrics;
  counterpartMetrics: SimulationMetrics | null;
  onPreviewVcd: () => void;
  onExportVcd: () => void;
  vcdExported: boolean;
  onShareUrl: () => void;
  shareCopied: boolean;
  hasErrors: boolean;
  hitCycleLimit: boolean;
  haltReason: HaltReason | null;
  isOptimizedApplied: boolean;
}

const SPEEDS = [0.5, 1, 2];

export function TopToolbar({
  presets,
  activePresetId,
  onSelectPreset,
  forwardingEnabled,
  onToggleForwarding,
  isPlaying,
  onTogglePlay,
  onReset,
  onStepBack,
  onStepForward,
  onJumpToEnd,
  playbackSpeed,
  onChangeSpeed,
  currentCycleIndex,
  totalCycles,
  onSeekCycle,
  currentSnapshot,
  finalMetrics,
  counterpartMetrics,
  onPreviewVcd,
  onExportVcd,
  vcdExported,
  onShareUrl,
  shareCopied,
  hasErrors,
  hitCycleLimit,
  haltReason,
  isOptimizedApplied,
}: TopToolbarProps) {
  const currentCycle = currentSnapshot?.cycle ?? 0;
  const retiredSoFar = currentSnapshot?.metrics.instructionsRetired ?? 0;
  const stallsSoFar = currentSnapshot?.metrics.stallCycles ?? 0;
  const squashedTotal = finalMetrics.squashedInstructions;

  // Real comparison delta between current forwarding mode and opposite mode
  const cycleDelta =
    counterpartMetrics && counterpartMetrics.cycle > 0
      ? counterpartMetrics.cycle - finalMetrics.cycle
      : 0;
  const speedupVsCounterpart =
    counterpartMetrics && counterpartMetrics.cycle > 0 && cycleDelta > 0
      ? Math.round((cycleDelta / counterpartMetrics.cycle) * 100)
      : 0;

  return (
    <header className="flex-none select-none border-b border-slate-800/90 bg-[#0d131f]">
      {/* Row 1: Brand + Presets + Forwarding Toggle + Waveform + VCD Export + Share */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 px-3 py-2">
        {/* Brand */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-sky-500/15 text-sky-400 ring-1 ring-sky-400/30">
              <Cpu className="h-4 w-4" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <h1 className="text-[15px] font-bold tracking-tight text-slate-100">
                RV-Sight
              </h1>
              <span className="font-mono-code rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-sky-400">
                RV32I
              </span>
            </div>
          </div>

          <div className="hidden h-4 w-px bg-slate-800 lg:block" />

          {/* Preset Pills */}
          <nav aria-label="Preset assembly programs" className="flex flex-wrap items-center gap-1">
            {presets.map((preset) => {
              const active = preset.id === activePresetId;
              return (
                <button
                  key={preset.id}
                  id={`preset-${preset.id}`}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  title={preset.description}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[11.5px] font-medium transition-colors ${
                    active
                      ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/40'
                      : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-200'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Controls: Forwarding Toggle + Waveform Preview + Export VCD + Share */}
        <div className="flex items-center gap-1.5">
          <button
            id="btn-toggle-forwarding"
            type="button"
            onClick={onToggleForwarding}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all ${
              forwardingEnabled
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/20'
                : 'bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/40 hover:bg-orange-500/20'
            }`}
            title="Toggle EX->EX and MEM->EX hardware data forwarding paths"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Forwarding</span>
            <span
              className={`font-mono-code rounded px-1.5 py-0.5 text-[10px] font-bold ${
                forwardingEnabled
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-orange-500 text-slate-950'
              }`}
            >
              {forwardingEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            id="btn-preview-vcd"
            type="button"
            onClick={onPreviewVcd}
            disabled={hasErrors || totalCycles === 0}
            className="flex cursor-pointer items-center gap-1.5 rounded-md bg-slate-800/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-700/80 transition-colors hover:bg-slate-700/90 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            title="Inspect live IEEE 1364 digital waveforms in-browser"
          >
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <span>Waveform</span>
          </button>

          <button
            id="btn-export-vcd"
            type="button"
            onClick={onExportVcd}
            disabled={hasErrors || totalCycles === 0}
            className="flex cursor-pointer items-center gap-1.5 rounded-md bg-slate-800/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-700/80 transition-colors hover:bg-slate-700/90 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            title="Export IEEE 1364-2001 .vcd waveform file for GTKWave"
          >
            {vcdExported ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Exported</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5 text-sky-400" />
                <span>Export .VCD</span>
              </>
            )}
          </button>

          <button
            id="btn-share-url"
            type="button"
            onClick={onShareUrl}
            className="flex cursor-pointer items-center gap-1.5 rounded-md bg-slate-800/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-700/80 transition-colors hover:bg-slate-700/90 hover:text-white"
            title="Copy shareable URL encoding current assembly code & forwarding setting"
          >
            {shareCopied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5 text-slate-400" />
                <span>Share</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Playback Transport + Scrubber + Real-Time KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0a0f18] px-3 py-1.5">
        {/* Transport + Speed + Scrubber */}
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md bg-[#111827] p-0.5 ring-1 ring-slate-800">
            <button
              id="btn-reset"
              type="button"
              onClick={onReset}
              disabled={totalCycles === 0}
              title="Reset to Cycle 1 (Shortcut: R)"
              className="cursor-pointer rounded px-2 py-1 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              id="btn-step-back"
              type="button"
              onClick={onStepBack}
              disabled={currentCycleIndex <= 0}
              title="Previous Cycle (Shortcut: Left Arrow)"
              className="cursor-pointer rounded px-2 py-1 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              id="btn-play-pause"
              type="button"
              onClick={onTogglePlay}
              disabled={hasErrors || totalCycles === 0}
              title="Play / Pause (Shortcut: Space)"
              className={`flex cursor-pointer items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-35 ${
                isPlaying
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
              }`}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              id="btn-step-forward"
              type="button"
              onClick={onStepForward}
              disabled={totalCycles === 0 || currentCycleIndex >= totalCycles - 1}
              title="Next Cycle (Shortcut: Right Arrow)"
              className="cursor-pointer rounded px-2 py-1 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
            <button
              id="btn-jump-end"
              type="button"
              onClick={onJumpToEnd}
              disabled={totalCycles === 0 || currentCycleIndex >= totalCycles - 1}
              title="Run to Final Cycle"
              className="cursor-pointer rounded px-2 py-1 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
            >
              <FastForward className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Speed selector */}
          <div className="flex items-center rounded-md bg-[#111827] p-0.5 ring-1 ring-slate-800">
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onChangeSpeed(spd)}
                className={`font-mono-code cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                  playbackSpeed === spd
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          {/* Cycle scrubber */}
          <div className="flex items-center gap-2 pl-1">
            <span className="font-mono-code text-[11px] font-semibold text-slate-400">
              C{currentCycle}
              <span className="text-slate-600">/{totalCycles}</span>
            </span>
            <input
              id="cycle-scrubber"
              type="range"
              min={0}
              max={Math.max(0, totalCycles - 1)}
              value={Math.min(currentCycleIndex, Math.max(0, totalCycles - 1))}
              disabled={totalCycles <= 1}
              onChange={(e) => onSeekCycle(Number(e.target.value))}
              aria-label="Simulation cycle scrubber"
              className="h-1.5 w-28 cursor-pointer accent-sky-400 sm:w-36"
            />
          </div>
        </div>

        {/* Real-Time Pipeline KPI Strip */}
        <div className="flex items-center gap-2">
          <KpiPill
            label="Cycles"
            value={`${currentCycle} / ${finalMetrics.cycle}`}
            tone="neutral"
          />
          <KpiPill
            label="Retired"
            value={`${retiredSoFar} / ${finalMetrics.instructionsRetired}`}
            tone="sky"
          />
          <KpiPill
            label="Stalls"
            value={`${stallsSoFar} / ${finalMetrics.stallCycles}`}
            tone={finalMetrics.stallCycles > 0 ? 'orange' : 'emerald'}
          />
          {squashedTotal > 0 && (
            <KpiPill label="Flushed" value={`${squashedTotal} ops`} tone="red" />
          )}
          {haltReason && (
            <span
              id="badge-halt-reason"
              title={`Simulation halted cleanly via ${haltReason}`}
              className="font-mono-code rounded-md bg-amber-500/15 px-2 py-1 text-[10.5px] font-semibold text-amber-300 ring-1 ring-amber-500/40"
            >
              HALT: {haltReason}
            </span>
          )}
          {hitCycleLimit && (
            <span
              id="badge-cycle-limit"
              title="Simulation paused at 500-cycle safety cap (possible infinite loop)"
              className="flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-1 text-[10.5px] font-semibold text-amber-300 ring-1 ring-amber-500/40"
            >
              <AlertTriangle className="h-3 w-3" />
              <span>500-Cycle Cap</span>
            </span>
          )}
          <div className="flex items-center gap-2 rounded-md bg-[#111827] px-2.5 py-1 ring-1 ring-slate-800">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Final CPI
            </span>
            <span className="font-mono-code text-xs font-bold text-slate-100">
              {finalMetrics.cpi > 0 ? finalMetrics.cpi.toFixed(2) : '—'}
            </span>
            {forwardingEnabled && speedupVsCounterpart > 0 && (
              <span
                className="font-mono-code rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300"
                title={`Compared to Data Forwarding OFF (${counterpartMetrics?.cycle} cycles, CPI ${counterpartMetrics?.cpi.toFixed(2)})`}
              >
                -{cycleDelta} cyc vs OFF ({speedupVsCounterpart}%)
              </span>
            )}
            {!forwardingEnabled && counterpartMetrics && finalMetrics.cycle > counterpartMetrics.cycle && (
              <span
                className="font-mono-code rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-orange-300"
                title={`Enabling Data Forwarding saves ${finalMetrics.cycle - counterpartMetrics.cycle} cycles`}
              >
                +{finalMetrics.cycle - counterpartMetrics.cycle} cyc penalty
              </span>
            )}
            {isOptimizedApplied && (
              <span className="font-mono-code rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                SCHEDULED
              </span>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

interface KpiPillProps {
  label: string;
  value: string;
  tone: 'neutral' | 'sky' | 'orange' | 'emerald' | 'red';
}

function KpiPill({ label, value, tone }: KpiPillProps) {
  const toneClass =
    tone === 'orange'
      ? 'text-orange-300'
      : tone === 'emerald'
        ? 'text-emerald-300'
        : tone === 'red'
          ? 'text-rose-300'
          : tone === 'sky'
            ? 'text-sky-300'
            : 'text-slate-100';

  return (
    <div className="flex items-center gap-1.5 rounded-md bg-[#111827] px-2.5 py-1 ring-1 ring-slate-800">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </span>
      <span className={`font-mono-code text-xs font-bold ${toneClass}`}>{value}</span>
    </div>
  );
}
