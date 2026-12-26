import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Undo2,
  Zap,
} from 'lucide-react';
import type {
  CycleSnapshot,
  HazardEvent,
  OptimizationResult,
} from '../types/rv32i';
import { formatRegister } from '../core/registers';

interface HazardOptimizerPanelProps {
  currentSnapshot: CycleSnapshot | null;
  allHazards: HazardEvent[];
  onSelectCycle: (cycleIndex: number) => void;
  forwardingEnabled: boolean;
  onRunOptimize: () => void;
  optimizationResult: OptimizationResult | null;
  onApplyOptimized: () => void;
  onRevertOptimized: () => void;
  canRevertOptimized: boolean;
  hasErrors: boolean;
}

function getStructuredHazardBreakdown(
  event: HazardEvent,
  forwardingEnabled: boolean,
): { cause: string; action: string; tip: string } {
  const regLabel = event.register !== undefined ? formatRegister(event.register) : 'operand';

  switch (event.type) {
    case 'LOAD_USE_STALL':
      return {
        cause: `${event.consumerText ?? 'Consumer'} reads ${regLabel} immediately after ${event.producerText ?? 'LW'}, whose loaded word is not ready until the end of MEM.`,
        action:
          'Inserted 1 bubble into ID/EX and froze PC + IF/ID so MEM→EX forwarding can deliver the loaded value next cycle.',
        tip: 'Click "Auto-Schedule / Optimize" above to move an independent instruction into the Load-Use delay slot and eliminate this stall.',
      };
    case 'RAW_STALL':
      return {
        cause: `Data Forwarding is OFF: ${event.consumerText ?? 'Consumer'} reads ${regLabel} before ${event.producerText ?? 'producer'} writes it back in WB.`,
        action:
          'Stalled IF and ID stages and injected a bubble into EX until the producer reaches WB.',
        tip: forwardingEnabled
          ? 'Reorder independent instructions between producer and consumer.'
          : 'Turn Data Forwarding ON in the top bar (or run Auto-Schedule) to eliminate this RAW stall.',
      };
    case 'CONTROL_FLUSH':
      return {
        cause: `${event.producerText ?? 'Branch'} resolved TAKEN in EX under static Predict-Not-Taken speculation.`,
        action:
          'Redirected PC to the branch target and flushed speculative instructions in IF and ID (2-cycle branch penalty).',
        tip: 'Reduce loop branch frequency via loop unrolling or place setup instructions outside the loop body.',
      };
    case 'DATA_FORWARDING': {
      const isLoadProducer = /^(LB|LH|LW|LBU|LHU)\s/i.test(event.producerText?.trim() ?? '');
      return {
        cause: `${event.consumerText ?? 'Consumer'} depends on ${regLabel} produced by ${event.producerText ?? 'earlier instruction'} still in the pipeline.`,
        action: event.explanation,
        tip: isLoadProducer
          ? 'Supplies the loaded value via MEM→EX bypass (following a 1-cycle Load-Use stall or an intervening op). Use Auto-Schedule to hide load latency with zero stalls.'
          : 'Resolved purely in hardware with 0 stall cycles—no code change required.',
      };
    }
    case 'SYSTEM_HALT':
      return {
        cause: `${event.producerText ?? 'ECALL/EBREAK'} executed a clean system halt in the EX stage.`,
        action: event.explanation,
        tip: 'Execution stopped deterministically after draining older instructions; younger speculative instructions were flushed.',
      };
  }
}

/**
 * Merge simultaneous DATA_FORWARDING events in the same cycle when a single
 * producer forwards the same register to both rs1 and rs2 of the same consumer
 * (e.g., ADD x2, x1, x1), avoiding duplicate cards with identical titles.
 */
function mergeHazardEvents(events: HazardEvent[]): HazardEvent[] {
  const merged: HazardEvent[] = [];
  const indexByKey = new Map<string, number>();

  for (const ev of events) {
    if (ev.type !== 'DATA_FORWARDING') {
      merged.push(ev);
      continue;
    }

    const key = `${ev.cycle}|${ev.title}|${ev.producerText ?? ''}|${ev.consumerText ?? ''}|${ev.register ?? ''}`;
    const existingIdx = indexByKey.get(key);
    if (existingIdx !== undefined) {
      const prev = merged[existingIdx];
      merged[existingIdx] = {
        ...prev,
        title: prev.title.endsWith('(rs1 & rs2)') ? prev.title : `${prev.title} (rs1 & rs2)`,
        explanation: prev.explanation
          .replace(/EX operand rs1/g, 'EX operands rs1 & rs2')
          .replace(/EX operand rs2/g, 'EX operands rs1 & rs2'),
      };
    } else {
      indexByKey.set(key, merged.length);
      merged.push(ev);
    }
  }

  return merged;
}

export function HazardOptimizerPanel({
  currentSnapshot,
  allHazards,
  onSelectCycle,
  forwardingEnabled,
  onRunOptimize,
  optimizationResult,
  onApplyOptimized,
  onRevertOptimized,
  canRevertOptimized,
  hasErrors,
}: HazardOptimizerPanelProps) {
  const [filter, setFilter] = useState<'current' | 'all'>('current');

  const currentCycle = currentSnapshot?.cycle ?? 0;
  const currentHazards = mergeHazardEvents(currentSnapshot?.hazards ?? []);
  const mergedAllHazards = mergeHazardEvents(allHazards);
  const displayedHazards = filter === 'current' ? currentHazards : mergedAllHazards;

  return (
    <aside
      aria-label="Hazard Inspector and Instruction Scheduler"
      className="flex h-full min-h-0 flex-col border-l border-slate-800/90 bg-[#0c111b]"
    >
      {/* ================================================================= */}
      {/* TOP SECTION: INSTRUCTION SCHEDULER & OPTIMIZER                    */}
      {/* ================================================================= */}
      <div className="flex flex-none flex-col border-b border-slate-800/90">
        <div className="flex items-center justify-between border-b border-slate-800/75 bg-[#0e1523] px-3 py-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Instruction Scheduler
            </h2>
          </div>
          <span className="font-mono-code rounded bg-slate-800 px-1.5 py-0.5 text-[9.5px] text-slate-400">
            DAG List
          </span>
        </div>

        <div className="space-y-2.5 p-3">
          <div className="flex items-center gap-2">
            <button
              id="btn-auto-optimize"
              type="button"
              onClick={onRunOptimize}
              disabled={hasErrors}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Auto-Schedule / Optimize</span>
            </button>

            {canRevertOptimized && (
              <button
                id="btn-revert-optimize"
                type="button"
                onClick={onRevertOptimized}
                title="Revert back to unoptimized assembly"
                className="flex cursor-pointer items-center gap-1 rounded-md bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-200 ring-1 ring-slate-700 transition-colors hover:bg-slate-700 hover:text-white"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Revert</span>
              </button>
            )}
          </div>

          {optimizationResult ? (
            optimizationResult.changed ? (
              <div
                id="optimization-report-card"
                className="space-y-2.5 rounded-md bg-[#111929] p-2.5 ring-1 ring-emerald-500/35"
              >
                {/* Speedup + Equivalence Verified Badges */}
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-mono-code rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                    {optimizationResult.speedupPercent}% Faster (-{optimizationResult.stallsSaved}{' '}
                    stall{optimizationResult.stallsSaved === 1 ? '' : 's'})
                  </span>
                  {optimizationResult.equivalenceVerified && (
                    <span className="flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                      <ShieldCheck className="h-3 w-3" />
                      <span>Equivalence Verified</span>
                    </span>
                  )}
                </div>

                {/* Before vs After Metric Grid */}
                <div className="grid grid-cols-3 gap-1.5">
                  <MetricDiffBox
                    label="Cycles"
                    before={String(optimizationResult.before.cycle)}
                    after={String(optimizationResult.after.cycle)}
                  />
                  <MetricDiffBox
                    label="Stalls"
                    before={String(optimizationResult.before.stallCycles)}
                    after={String(optimizationResult.after.stallCycles)}
                  />
                  <MetricDiffBox
                    label="CPI"
                    before={optimizationResult.before.cpi.toFixed(2)}
                    after={optimizationResult.after.cpi.toFixed(2)}
                  />
                </div>

                {/* Moves Summary */}
                {optimizationResult.moves.length > 0 && (
                  <div className="space-y-1 border-t border-slate-800/80 pt-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Reordered Instructions ({optimizationResult.moves.length})
                    </div>
                    <ul className="ide-scroll max-h-28 space-y-1 overflow-y-auto pr-1">
                      {optimizationResult.moves.slice(0, 4).map((m, idx) => (
                        <li key={idx} className="text-[11px] leading-snug text-slate-300">
                          <span className="font-mono-code font-semibold text-sky-300">
                            {m.instructionText}
                          </span>
                          <span className="text-slate-400"> — {m.reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Apply Button */}
                {!canRevertOptimized ? (
                  <button
                    id="btn-apply-optimize"
                    type="button"
                    onClick={onApplyOptimized}
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded bg-emerald-500/20 px-2.5 py-1.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/45 transition-colors hover:bg-emerald-500/30"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Apply Schedule to Editor</span>
                  </button>
                ) : (
                  <div className="flex items-center justify-center gap-1.5 rounded bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Optimized schedule active in editor</span>
                  </div>
                )}
              </div>
            ) : (
              <div
                id="optimization-report-card"
                className="rounded-md bg-[#111827] px-2.5 py-2 text-[11px] leading-relaxed text-slate-300 ring-1 ring-slate-800"
              >
                {optimizationResult.summary}
              </div>
            )
          ) : (
            <p className="text-[11px] leading-relaxed text-slate-400">
              Analyzes RAW, WAR, WAW, and memory-alias dependencies per basic block to reorder
              independent instructions into stall slots—then re-simulates to verify exact register
              and memory equivalence.
            </p>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* BOTTOM SECTION: HAZARD INSPECTOR FEED                             */}
      {/* ================================================================= */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-none items-center justify-between border-b border-slate-800/75 bg-[#0e1523] px-3 py-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Hazard Inspector
          </h2>
          <div className="flex items-center rounded bg-[#0a0f18] p-0.5 ring-1 ring-slate-800">
            <button
              id="filter-hazards-current"
              type="button"
              onClick={() => setFilter('current')}
              className={`font-mono-code cursor-pointer rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                filter === 'current'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              C{currentCycle} ({currentHazards.length})
            </button>
            <button
              id="filter-hazards-all"
              type="button"
              onClick={() => setFilter('all')}
              className={`font-mono-code cursor-pointer rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                filter === 'all'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All ({mergedAllHazards.length})
            </button>
          </div>
        </div>

        <div className="ide-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {displayedHazards.length === 0 ? (
            <div className="rounded-md bg-[#101725] p-3 text-center ring-1 ring-slate-800/80">
              <p className="text-xs font-medium text-slate-300">
                {filter === 'current'
                  ? `No hazards on Cycle ${currentCycle}`
                  : 'No hazards detected in this execution'}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {filter === 'current' && mergedAllHazards.length > 0
                  ? `Switch to "All (${mergedAllHazards.length})" or click a highlighted timeline cycle to inspect events.`
                  : 'Pipeline executed cleanly without data stalls or control flushes.'}
              </p>
            </div>
          ) : (
            displayedHazards.map((event) => {
              const breakdown = getStructuredHazardBreakdown(event, forwardingEnabled);
              const isDanger = event.severity === 'danger';
              const isWarning = event.severity === 'warning';
              const isActiveCycle = event.cycle === currentCycle;

              const cardStyle = isDanger
                ? 'bg-rose-950/20 ring-rose-500/35'
                : isWarning
                  ? 'bg-orange-950/20 ring-orange-500/35'
                  : 'bg-emerald-950/20 ring-emerald-500/30';

              const titleColor = isDanger
                ? 'text-rose-300'
                : isWarning
                  ? 'text-orange-300'
                  : 'text-emerald-300';

              return (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => onSelectCycle(event.cycle - 1)}
                  className={`block w-full cursor-pointer rounded-md p-2.5 text-left ring-1 transition-all hover:brightness-110 ${cardStyle} ${
                    filter === 'all' && isActiveCycle ? 'ring-2 ring-sky-400/80' : ''
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className={`flex items-center gap-1.5 text-[11.5px] font-bold ${titleColor}`}>
                      {isDanger ? (
                        <AlertOctagon className="h-3.5 w-3.5 flex-none" />
                      ) : isWarning ? (
                        <AlertTriangle className="h-3.5 w-3.5 flex-none" />
                      ) : (
                        <Zap className="h-3.5 w-3.5 flex-none" />
                      )}
                      <span>{event.title}</span>
                    </div>
                    <span className="font-mono-code rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                      C{event.cycle}
                    </span>
                  </div>

                  <div className="space-y-1 text-[11px] leading-snug">
                    <p className="text-slate-300">
                      <span className="font-semibold text-slate-400">Cause: </span>
                      {breakdown.cause}
                    </p>
                    <p className="text-slate-300">
                      <span className="font-semibold text-slate-400">Action: </span>
                      {breakdown.action}
                    </p>
                    <p className="text-slate-400">
                      <span className="font-semibold text-sky-400/90">Tip: </span>
                      {breakdown.tip}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}

interface MetricDiffBoxProps {
  label: string;
  before: string;
  after: string;
}

function MetricDiffBox({ label, before, after }: MetricDiffBoxProps) {
  return (
    <div className="rounded bg-[#0a0f18] px-2 py-1.5 text-center ring-1 ring-slate-800/90">
      <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </div>
      <div className="font-mono-code mt-0.5 flex items-center justify-center gap-1 text-[11px] font-bold">
        <span className="text-slate-400 line-through">{before}</span>
        <ArrowRight className="h-2.5 w-2.5 text-slate-600" />
        <span className="text-emerald-300">{after}</span>
      </div>
    </div>
  );
}
