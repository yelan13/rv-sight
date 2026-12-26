import type { CycleSnapshot, ForwardingPath, PipelineStage, StageSlot } from '../types/rv32i';
import { formatHex32, formatRegister } from '../core/registers';

interface DatapathDiagramProps {
  snapshot: CycleSnapshot | null;
  forwardingEnabled: boolean;
}

interface StageGeometry {
  stage: PipelineStage;
  subtitle: string;
  x: number;
  accent: string;
  accentBg: string;
  accentBorder: string;
}

const STAGE_GEOMETRIES: StageGeometry[] = [
  {
    stage: 'IF',
    subtitle: 'Fetch',
    x: 18,
    accent: '#38bdf8',
    accentBg: 'rgba(56, 189, 248, 0.14)',
    accentBorder: 'rgba(56, 189, 248, 0.42)',
  },
  {
    stage: 'ID',
    subtitle: 'Decode',
    x: 202,
    accent: '#818cf8',
    accentBg: 'rgba(129, 140, 248, 0.14)',
    accentBorder: 'rgba(129, 140, 248, 0.42)',
  },
  {
    stage: 'EX',
    subtitle: 'Execute / ALU',
    x: 386,
    accent: '#f59e0b',
    accentBg: 'rgba(245, 158, 11, 0.14)',
    accentBorder: 'rgba(245, 158, 11, 0.42)',
  },
  {
    stage: 'MEM',
    subtitle: 'Data Mem',
    x: 570,
    accent: '#2dd4bf',
    accentBg: 'rgba(45, 212, 191, 0.14)',
    accentBorder: 'rgba(45, 212, 191, 0.42)',
  },
  {
    stage: 'WB',
    subtitle: 'Writeback',
    x: 754,
    accent: '#4ade80',
    accentBg: 'rgba(74, 222, 128, 0.14)',
    accentBorder: 'rgba(74, 222, 128, 0.42)',
  },
];

const LATCHES = [
  { id: 'IF/ID', x: 172 },
  { id: 'ID/EX', x: 356 },
  { id: 'EX/MEM', x: 540 },
  { id: 'MEM/WB', x: 724 },
];

const STAGE_W = 144;
const STAGE_H = 104;
const STAGE_Y = 48;

function truncateText(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

function summarizeForwardPaths(paths: ForwardingPath[]): string {
  const seen = new Map<number, { value: number; count: number }>();
  for (const p of paths) {
    const existing = seen.get(p.register);
    if (existing) {
      existing.count += 1;
    } else {
      seen.set(p.register, { value: p.value, count: 1 });
    }
  }
  return Array.from(seen.entries())
    .map(([reg, info]) =>
      info.count > 1
        ? `${formatRegister(reg)}=${info.value} (rs1,rs2)`
        : `${formatRegister(reg)}=${info.value}`,
    )
    .join(', ');
}

function getCycleStatusBanner(
  snapshot: CycleSnapshot | null,
  forwardingEnabled: boolean,
): { text: string; toneClass: string } {
  if (!snapshot) {
    return {
      text: 'Fix assembly errors to inspect live pipeline datapath activity.',
      toneClass: 'bg-slate-800/80 text-slate-400',
    };
  }
  const haltHazard = snapshot.hazards.find((h) => h.type === 'SYSTEM_HALT');
  if (haltHazard) {
    return {
      text: `${haltHazard.title}: stopped fetch and draining older pipeline stages cleanly.`,
      toneClass: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35',
    };
  }
  if (snapshot.flushed) {
    const branchHazard = snapshot.hazards.find((h) => h.type === 'CONTROL_FLUSH');
    return {
      text: branchHazard
        ? `Control Flush: ${branchHazard.producerText} taken — squashing wrong-path IF & ID ops.`
        : 'Control Hazard: Taken branch flushed speculative instructions in IF & ID.',
      toneClass: 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/35',
    };
  }
  if (snapshot.stalled) {
    const stallHazard = snapshot.hazards.find(
      (h) => h.type === 'LOAD_USE_STALL' || h.type === 'RAW_STALL',
    );
    return {
      text: stallHazard
        ? `${stallHazard.title}: holding PC & IF/ID and inserting 1 bubble into EX.`
        : 'Data Hazard Stall: inserting bubble into EX.',
      toneClass: 'bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/35',
    };
  }
  if (snapshot.forwardingPaths.length > 0) {
    const grouped = new Map<
      string,
      { from: 'EX_MEM' | 'MEM_WB'; register: number; value: number; targets: string[] }
    >();
    for (const p of snapshot.forwardingPaths) {
      const key = `${p.from}:${p.register}`;
      const operand = p.to === 'EX_RS1' ? 'rs1' : 'rs2';
      const existing = grouped.get(key);
      if (existing) {
        if (!existing.targets.includes(operand)) {
          existing.targets.push(operand);
        }
      } else {
        grouped.set(key, {
          from: p.from,
          register: p.register,
          value: p.value,
          targets: [operand],
        });
      }
    }

    const summary = Array.from(grouped.values())
      .map((entry) => {
        const pathLabel = entry.from === 'EX_MEM' ? 'EX→EX' : 'MEM→EX';
        const targetSuffix =
          entry.targets.length > 1 ? `, ${entry.targets.join(' & ')}` : '';
        return `${pathLabel} (${formatRegister(entry.register)}=${entry.value}${targetSuffix})`;
      })
      .join(' + ');

    return {
      text: `Forwarding Active: ${summary} bypassing register file.`,
      toneClass: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35',
    };
  }
  return {
    text: forwardingEnabled
      ? 'Pipeline Flowing Smoothly: no stalls or flushes on this cycle.'
      : 'Data Forwarding OFF: monitoring RAW dependencies across EX and MEM.',
    toneClass: 'bg-slate-800/70 text-slate-300',
  };
}

export function DatapathDiagram({ snapshot, forwardingEnabled }: DatapathDiagramProps) {
  const exMemForwards = snapshot?.forwardingPaths.filter((p) => p.from === 'EX_MEM') ?? [];
  const memWbForwards = snapshot?.forwardingPaths.filter((p) => p.from === 'MEM_WB') ?? [];
  const exMemActive = exMemForwards.length > 0;
  const memWbActive = memWbForwards.length > 0;
  const isStalled = snapshot?.stalled ?? false;
  const isFlushed = snapshot?.flushed ?? false;

  const banner = getCycleStatusBanner(snapshot, forwardingEnabled);

  return (
    <section
      aria-label="5-Stage Pipeline Datapath Visualization"
      className="flex flex-none flex-col border-b border-slate-800/90 bg-[#0b101a]"
    >
      {/* Panel Header + Live Cycle Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/75 bg-[#0e1523] px-3 py-1.5">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            5-Stage Pipeline Datapath
          </h2>
          {snapshot && (
            <span className="font-mono-code rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
              PC {formatHex32(snapshot.pc)}
            </span>
          )}
        </div>

        <div className={`rounded px-2 py-0.5 text-[11px] font-medium ${banner.toneClass}`}>
          {banner.text}
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="px-2 py-1.5">
        <svg
          id="pipeline-datapath-svg"
          viewBox="0 0 916 226"
          className="h-[192px] w-full select-none xl:h-[208px]"
          role="img"
          aria-label="Interactive RV32I 5-stage pipeline datapath diagram showing IF, ID, EX, MEM, WB stages and active forwarding or hazard signals"
        >
          <defs>
            <marker
              id="arrow-muted"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
            </marker>
            <marker
              id="arrow-emerald"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
            </marker>
            <marker
              id="arrow-cyan"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#06b6d4" />
            </marker>
            <marker
              id="arrow-red"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444" />
            </marker>
          </defs>

          {/* ================================================================= */}
          {/* TOP CHANNEL: Branch / Control Flush Redirect Bus (EX -> IF)        */}
          {/* ================================================================= */}
          <path
            d="M 458 48 L 458 20 L 90 20 L 90 45"
            fill="none"
            stroke={isFlushed ? '#ef4444' : '#1e293b'}
            strokeWidth={isFlushed ? 2.5 : 1.4}
            strokeDasharray={isFlushed ? '6 4' : '4 4'}
            className={isFlushed ? 'animate-signal-flow' : ''}
            markerEnd={isFlushed ? 'url(#arrow-red)' : 'url(#arrow-muted)'}
          />
          {isFlushed ? (
            <g>
              <rect
                x="184"
                y="8"
                width="180"
                height="22"
                rx="4"
                fill="#450a0a"
                stroke="#ef4444"
                strokeWidth="1.2"
              />
              <text
                x="274"
                y="22.5"
                textAnchor="middle"
                fill="#fca5a5"
                fontSize="10"
                fontWeight="700"
                className="font-mono-code"
              >
                BRANCH TAKEN → FLUSH IF/ID
              </text>
            </g>
          ) : (
            <text
              x="274"
              y="15"
              textAnchor="middle"
              fill="#475569"
              fontSize="9.5"
              className="font-mono-code"
            >
              Branch / Jump Target PC Redirect
            </text>
          )}

          {/* ================================================================= */}
          {/* INTER-STAGE HORIZONTAL BUS CONNECTORS                             */}
          {/* ================================================================= */}
          {[
            { x1: 162, x2: 172 },
            { x1: 192, x2: 202 },
            { x1: 346, x2: 356 },
            { x1: 376, x2: 386 },
            { x1: 530, x2: 540 },
            { x1: 560, x2: 570 },
            { x1: 714, x2: 724 },
            { x1: 744, x2: 754 },
          ].map((conn, idx) => (
            <line
              key={idx}
              x1={conn.x1}
              y1={STAGE_Y + STAGE_H / 2}
              x2={conn.x2}
              y2={STAGE_Y + STAGE_H / 2}
              stroke="#334155"
              strokeWidth="2"
            />
          ))}

          {/* ================================================================= */}
          {/* PIPELINE REGISTER LATCH BARS (IF/ID, ID/EX, EX/MEM, MEM/WB)       */}
          {/* ================================================================= */}
          {LATCHES.map((latch) => {
            const isHoldLatch = isStalled && latch.id === 'IF/ID';
            const isBubbleLatch = isStalled && latch.id === 'ID/EX';
            const isFlushedLatch = isFlushed && (latch.id === 'IF/ID' || latch.id === 'ID/EX');
            const isFwdSource =
              (exMemActive && latch.id === 'EX/MEM') || (memWbActive && latch.id === 'MEM/WB');

            let fill = '#131c2e';
            let stroke = '#28364e';
            let textFill = '#64748b';

            if (isFlushedLatch) {
              fill = '#3b0c15';
              stroke = '#ef4444';
              textFill = '#fca5a5';
            } else if (isHoldLatch || isBubbleLatch) {
              fill = '#3b1c0a';
              stroke = '#f97316';
              textFill = '#fdba74';
            } else if (isFwdSource) {
              fill = latch.id === 'EX/MEM' ? '#063326' : '#082f3a';
              stroke = latch.id === 'EX/MEM' ? '#10b981' : '#06b6d4';
              textFill = latch.id === 'EX/MEM' ? '#6ee7b7' : '#67e8f9';
            }

            return (
              <g key={latch.id}>
                <rect
                  x={latch.x}
                  y={STAGE_Y + 4}
                  width="20"
                  height={STAGE_H - 8}
                  rx="4"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isHoldLatch || isBubbleLatch || isFlushedLatch || isFwdSource ? 1.8 : 1.2}
                />
                <text
                  x={latch.x + 10}
                  y={STAGE_Y + STAGE_H / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={textFill}
                  fontSize="8.5"
                  fontWeight="700"
                  transform={`rotate(-90 ${latch.x + 10} ${STAGE_Y + STAGE_H / 2})`}
                  className="font-mono-code"
                >
                  {latch.id}
                </text>

                {isHoldLatch && (
                  <g>
                    <rect x={latch.x - 10} y={STAGE_Y - 14} width="40" height="14" rx="3" fill="#f97316" />
                    <text
                      x={latch.x + 10}
                      y={STAGE_Y - 4.5}
                      textAnchor="middle"
                      fill="#090d14"
                      fontSize="8.5"
                      fontWeight="800"
                      className="font-mono-code"
                    >
                      HOLD
                    </text>
                  </g>
                )}

                {isBubbleLatch && (
                  <g>
                    <rect x={latch.x - 16} y={STAGE_Y - 14} width="52" height="14" rx="3" fill="#f97316" />
                    <text
                      x={latch.x + 10}
                      y={STAGE_Y - 4.5}
                      textAnchor="middle"
                      fill="#090d14"
                      fontSize="8.5"
                      fontWeight="800"
                      className="font-mono-code"
                    >
                      BUBBLE
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* ================================================================= */}
          {/* 5 STAGE CARDS (IF, ID, EX, MEM, WB)                               */}
          {/* ================================================================= */}
          {STAGE_GEOMETRIES.map((geo) => {
            const slot: StageSlot | undefined = snapshot?.stages[geo.stage];
            const status = slot?.status ?? 'EMPTY';
            const isValid = status === 'VALID';
            const isBubble = status === 'BUBBLE';
            const isFlush = status === 'FLUSH';

            let cardStroke = '#1f2b3d';
            let cardFill = '#111827';
            let headerFill = '#162033';
            let pillText = 'IDLE';
            let pillFill = '#64748b';

            if (isFlush) {
              cardStroke = '#ef4444';
              cardFill = '#1d0d13';
              headerFill = '#351019';
              pillText = 'FLUSHED';
              pillFill = '#fca5a5';
            } else if (isBubble) {
              cardStroke = '#f97316';
              cardFill = '#1e130b';
              headerFill = '#361d0c';
              pillText = geo.stage === 'ID' || geo.stage === 'IF' ? 'STALLED' : 'BUBBLE';
              pillFill = '#fdba74';
            } else if (isValid) {
              cardStroke = geo.accentBorder;
              cardFill = '#111929';
              headerFill = geo.accentBg;
              pillText = slot?.pc !== null && slot?.pc !== undefined ? formatHex32(slot.pc) : 'ACTIVE';
              pillFill = geo.accent;
            }

            const instLabel = slot?.instruction
              ? truncateText(slot.instruction.display, 18)
              : isBubble
                ? 'NOP (Bubble)'
                : isFlush
                  ? 'NOP (Flushed)'
                  : '— Idle —';

            const detailLabel = slot?.detail
              ? truncateText(slot.detail, 21)
              : isValid
                ? 'Active'
                : 'Waiting';

            return (
              <g key={geo.stage}>
                {/* Card Body */}
                <rect
                  x={geo.x}
                  y={STAGE_Y}
                  width={STAGE_W}
                  height={STAGE_H}
                  rx="7"
                  fill={cardFill}
                  stroke={cardStroke}
                  strokeWidth={isFlush || isBubble || isValid ? 1.6 : 1.1}
                />

                {/* Header Band */}
                <path
                  d={`M ${geo.x + 7} ${STAGE_Y} H ${geo.x + STAGE_W - 7} Q ${geo.x + STAGE_W} ${STAGE_Y} ${geo.x + STAGE_W} ${STAGE_Y + 7} V ${STAGE_Y + 26} H ${geo.x} V ${STAGE_Y + 7} Q ${geo.x} ${STAGE_Y} ${geo.x + 7} ${STAGE_Y} Z`}
                  fill={headerFill}
                />

                {/* Stage Title */}
                <text
                  x={geo.x + 9}
                  y={STAGE_Y + 17}
                  fill={isFlush ? '#fca5a5' : isBubble ? '#fdba74' : geo.accent}
                  fontSize="11.5"
                  fontWeight="800"
                  className="font-mono-code"
                >
                  {geo.stage}
                </text>
                <text
                  x={geo.x + 40}
                  y={STAGE_Y + 16.5}
                  fill="#94a3b8"
                  fontSize="9.5"
                  fontWeight="500"
                >
                  {geo.subtitle}
                </text>

                {/* Status / PC Pill */}
                <text
                  x={geo.x + STAGE_W - 8}
                  y={STAGE_Y + 16.5}
                  textAnchor="end"
                  fill={pillFill}
                  fontSize="8.5"
                  fontWeight="700"
                  className="font-mono-code"
                >
                  {pillText.replace('0x000000', '0x')}
                </text>

                {/* Active Instruction */}
                <text
                  x={geo.x + STAGE_W / 2}
                  y={STAGE_Y + 56}
                  textAnchor="middle"
                  fill={
                    isValid
                      ? '#f8fafc'
                      : isFlush
                        ? '#fca5a5'
                        : isBubble
                          ? '#fed7aa'
                          : '#475569'
                  }
                  fontSize="11.5"
                  fontWeight="700"
                  className="font-mono-code"
                >
                  {instLabel}
                </text>

                {/* Execution Detail Box */}
                <rect
                  x={geo.x + 8}
                  y={STAGE_Y + 72}
                  width={STAGE_W - 16}
                  height="22"
                  rx="4"
                  fill="#0a0f18"
                  stroke="#1e293b"
                  strokeWidth="1"
                />
                <text
                  x={geo.x + STAGE_W / 2}
                  y={STAGE_Y + 86.5}
                  textAnchor="middle"
                  fill={
                    isFlush
                      ? '#f87171'
                      : isBubble
                        ? '#fb923c'
                        : isValid
                          ? '#cbd5e1'
                          : '#475569'
                  }
                  fontSize="9.5"
                  className="font-mono-code"
                >
                  {detailLabel}
                </text>
              </g>
            );
          })}

          {/* ================================================================= */}
          {/* BOTTOM CHANNEL: DATA FORWARDING PATHS (EX/MEM->EX & MEM/WB->EX)   */}
          {/* ================================================================= */}
          {forwardingEnabled ? (
            <>
              {/* EX/MEM -> EX Forwarding Wire */}
              <path
                d="M 550 148 L 550 179 L 444 179 L 444 155"
                fill="none"
                stroke={exMemActive ? '#10b981' : '#1e293b'}
                strokeWidth={exMemActive ? 2.6 : 1.5}
                strokeDasharray={exMemActive ? '6 4' : '4 4'}
                className={exMemActive ? 'animate-signal-flow' : ''}
                markerEnd={exMemActive ? 'url(#arrow-emerald)' : 'url(#arrow-muted)'}
              />

              {/* MEM/WB -> EX Forwarding Wire */}
              <path
                d="M 734 148 L 734 207 L 474 207 L 474 155"
                fill="none"
                stroke={memWbActive ? '#06b6d4' : '#1e293b'}
                strokeWidth={memWbActive ? 2.6 : 1.5}
                strokeDasharray={memWbActive ? '6 4' : '4 4'}
                className={memWbActive ? 'animate-signal-flow' : ''}
                markerEnd={memWbActive ? 'url(#arrow-cyan)' : 'url(#arrow-muted)'}
              />

              {/* EX/MEM -> EX Label Pill */}
              {exMemActive ? (
                <g>
                  <rect
                    x="466"
                    y="168"
                    width="148"
                    height="21"
                    rx="4"
                    fill="#042f24"
                    stroke="#10b981"
                    strokeWidth="1.2"
                  />
                  <text
                    x="540"
                    y="182"
                    textAnchor="middle"
                    fill="#6ee7b7"
                    fontSize="9.5"
                    fontWeight="700"
                    className="font-mono-code"
                  >
                    {truncateText(`EX→EX ${summarizeForwardPaths(exMemForwards)}`, 22)}
                  </text>
                </g>
              ) : (
                <text
                  x="556"
                  y="174"
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="9"
                  className="font-mono-code"
                >
                  EX/MEM → EX
                </text>
              )}

              {/* MEM/WB -> EX Label Pill */}
              {memWbActive ? (
                <g>
                  <rect
                    x="530"
                    y="196"
                    width="156"
                    height="21"
                    rx="4"
                    fill="#062c38"
                    stroke="#06b6d4"
                    strokeWidth="1.2"
                  />
                  <text
                    x="608"
                    y="210"
                    textAnchor="middle"
                    fill="#67e8f9"
                    fontSize="9.5"
                    fontWeight="700"
                    className="font-mono-code"
                  >
                    {truncateText(`MEM→EX ${summarizeForwardPaths(memWbForwards)}`, 23)}
                  </text>
                </g>
              ) : (
                <text
                  x="612"
                  y="202"
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="9"
                  className="font-mono-code"
                >
                  MEM/WB → EX Forward
                </text>
              )}

              {/* Forwarding Unit Legend on bottom-left */}
              <g>
                <rect
                  x="18"
                  y="172"
                  width="172"
                  height="40"
                  rx="6"
                  fill="#0f1726"
                  stroke="#1e293b"
                  strokeWidth="1"
                />
                <text
                  x="28"
                  y="188"
                  fill="#94a3b8"
                  fontSize="9.5"
                  fontWeight="700"
                  className="font-mono-code"
                >
                  FORWARDING UNIT: ON
                </text>
                <circle cx="32" cy="201" r="3.5" fill="#10b981" />
                <text x="41" y="204.5" fill="#cbd5e1" fontSize="9">
                  EX→EX
                </text>
                <circle cx="96" cy="201" r="3.5" fill="#06b6d4" />
                <text x="105" y="204.5" fill="#cbd5e1" fontSize="9">
                  MEM→EX
                </text>
              </g>
            </>
          ) : (
            <g>
              {/* Disabled Forwarding Banner */}
              <path
                d="M 550 148 L 550 179 L 444 179 L 444 155"
                fill="none"
                stroke="#1e293b"
                strokeWidth="1.2"
                strokeDasharray="2 4"
                opacity="0.45"
              />
              <path
                d="M 734 148 L 734 207 L 474 207 L 474 155"
                fill="none"
                stroke="#1e293b"
                strokeWidth="1.2"
                strokeDasharray="2 4"
                opacity="0.45"
              />
              <rect
                x="280"
                y="176"
                width="356"
                height="28"
                rx="5"
                fill="#291509"
                stroke="#c2410c"
                strokeWidth="1.2"
              />
              <text
                x="458"
                y="194"
                textAnchor="middle"
                fill="#fdba74"
                fontSize="10.5"
                fontWeight="700"
                className="font-mono-code"
              >
                DATA FORWARDING DISABLED — RAW HAZARDS STALL UNTIL WB
              </text>
            </g>
          )}
        </svg>
      </div>
    </section>
  );
}
