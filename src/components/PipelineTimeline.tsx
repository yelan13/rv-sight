import { useEffect, useRef } from 'react';
import type { PipelineStage, TimelineRow } from '../types/rv32i';

interface PipelineTimelineProps {
  timeline: TimelineRow[];
  totalCycles: number;
  currentCycleIndex: number;
  onSelectCycle: (cycleIndex: number) => void;
}

type CellKind = PipelineStage | 'STALL' | 'FLUSH';

const CELL_STYLES: Record<CellKind, string> = {
  IF: 'bg-sky-500/20 text-sky-300 ring-1 ring-inset ring-sky-400/35',
  ID: 'bg-indigo-500/20 text-indigo-300 ring-1 ring-inset ring-indigo-400/35',
  EX: 'bg-amber-500/20 text-amber-300 ring-1 ring-inset ring-amber-400/35',
  MEM: 'bg-teal-500/20 text-teal-300 ring-1 ring-inset ring-teal-400/35',
  WB: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-inset ring-emerald-400/35',
  STALL: 'bg-orange-500/25 text-orange-300 ring-1 ring-inset ring-orange-400/50',
  FLUSH: 'bg-rose-500/25 text-rose-300 ring-1 ring-inset ring-rose-400/50',
};

const LEGEND_ITEMS: Array<{ label: string; kind: CellKind }> = [
  { label: 'IF', kind: 'IF' },
  { label: 'ID', kind: 'ID' },
  { label: 'EX', kind: 'EX' },
  { label: 'MEM', kind: 'MEM' },
  { label: 'WB', kind: 'WB' },
  { label: 'STALL', kind: 'STALL' },
  { label: 'FLUSH', kind: 'FLUSH' },
];

export function PipelineTimeline({
  timeline,
  totalCycles,
  currentCycleIndex,
  onSelectCycle,
}: PipelineTimelineProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeColRef = useRef<HTMLTableCellElement | null>(null);
  const currentCycle = currentCycleIndex + 1;

  useEffect(() => {
    if (currentCycleIndex === 0 && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }
    if (activeColRef.current) {
      activeColRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest',
      });
    }
  }, [currentCycleIndex, timeline]);

  const cycles = Array.from({ length: totalCycles }, (_, i) => i + 1);

  return (
    <section
      aria-label="Pipeline Execution Timeline"
      className="flex min-h-0 flex-1 flex-col bg-[#0a0f18]"
    >
      {/* Header + Color Legend */}
      <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0e1523] px-3 py-1.5">
        <div className="flex items-center gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Pipeline Timeline
          </h2>
          <span className="text-[10.5px] text-slate-500">
            Click any cycle column to time-travel
          </span>
        </div>

        <div className="flex items-center gap-1">
          {LEGEND_ITEMS.map((item) => (
            <span
              key={item.label}
              className={`font-mono-code rounded px-1.5 py-0.5 text-[9.5px] font-bold ${CELL_STYLES[item.kind]}`}
            >
              {item.label}
            </span>
          ))}
        </div>
      </div>

      {/* Gantt Chart Grid */}
      <div
        id="pipeline-timeline-grid"
        ref={scrollContainerRef}
        className="ide-scroll min-h-0 flex-1 overflow-auto"
      >
        {timeline.length === 0 || totalCycles === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            Assemble valid RV32I code to render the cycle-by-cycle pipeline timeline.
          </div>
        ) : (
          <table className="w-max min-w-full border-collapse text-left">
            <thead className="sticky top-0 z-20 bg-[#0d1421]">
              <tr>
                <th className="sticky left-0 z-30 min-w-[152px] border-b border-r border-slate-800 bg-[#0d1421] px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Instruction
                </th>
                {cycles.map((c) => {
                  const isActive = c === currentCycle;
                  return (
                    <th
                      key={c}
                      ref={isActive ? activeColRef : null}
                      onClick={() => onSelectCycle(c - 1)}
                      className={`font-mono-code min-w-[35px] cursor-pointer border-b border-r border-slate-800/70 px-0.5 py-1.5 text-center text-[10px] font-bold transition-colors ${
                        isActive
                          ? 'bg-sky-500/25 text-sky-200 ring-1 ring-inset ring-sky-400/60'
                          : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                      }`}
                    >
                      C{c}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {timeline.map((row) => (
                <tr
                  key={row.instanceId}
                  className="border-b border-slate-800/50 hover:bg-slate-800/20"
                >
                  <td className="sticky left-0 z-10 border-r border-slate-800 bg-[#0c121e] px-2.5 py-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-code w-6 text-[10px] text-slate-500">
                        L{row.instruction.line}
                      </span>
                      <span className="font-mono-code truncate text-[11px] font-medium text-slate-200">
                        {row.instruction.display}
                      </span>
                    </div>
                  </td>
                  {cycles.map((c) => {
                    const cell = row.cells[c];
                    const isActiveCol = c === currentCycle;
                    return (
                      <td
                        key={c}
                        onClick={() => onSelectCycle(c - 1)}
                        className={`cursor-pointer border-r border-slate-800/40 p-0.5 text-center transition-colors ${
                          isActiveCol ? 'bg-sky-500/10' : ''
                        }`}
                      >
                        {cell ? (
                          <div
                            className={`font-mono-code rounded py-0.5 text-[10px] font-bold leading-4 ${CELL_STYLES[cell]} ${
                              isActiveCol ? 'brightness-125' : 'opacity-90'
                            }`}
                          >
                            {cell === 'STALL' ? 'STL' : cell === 'FLUSH' ? 'FLS' : cell}
                          </div>
                        ) : (
                          <div className="h-5" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
