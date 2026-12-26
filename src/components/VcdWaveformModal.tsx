import { useEffect, useMemo, useState } from 'react';
import { Activity, Check, Copy, Download, FileCode2, X } from 'lucide-react';
import { parseVcdForPreview, type ParsedVcdSignal } from '../core/vcdExporter';

interface VcdWaveformModalProps {
  vcdText: string;
  filename: string;
  onClose: () => void;
  onDownload: () => void;
}

const ROW_H = 30;
const HEADER_H = 28;
const PX_PER_NS = 5.4; // 54px per 10ns clock cycle

function getSignalColor(name: string): string {
  if (name === 'clk') return '#38bdf8';
  if (name === 'stall') return '#f97316';
  if (name === 'flush') return '#ef4444';
  if (name === 'fwd_ex_ex') return '#10b981';
  if (name === 'fwd_mem_ex') return '#06b6d4';
  if (name === 'pc' || name.endsWith('_pc')) return '#f59e0b';
  if (name.endsWith('_valid')) return '#818cf8';
  if (name.startsWith('reg_')) return '#4ade80';
  return '#94a3b8';
}

function formatCompactHex(unsignedVal: number): string {
  const hex = (unsignedVal >>> 0).toString(16).toUpperCase();
  return `0x${hex}`;
}

export function VcdWaveformModal({
  vcdText,
  filename,
  onClose,
  onDownload,
}: VcdWaveformModalProps) {
  const [viewMode, setViewMode] = useState<'waveforms' | 'raw'>('waveforms');
  const [copied, setCopied] = useState(false);

  const parsed = useMemo(() => parseVcdForPreview(vcdText), [vcdText]);

  // Prioritize the most informative hardware signals first for clean GTKWave-style readability
  const orderedSignals = useMemo(() => {
    const priority = [
      'clk',
      'pc',
      'stall',
      'flush',
      'fwd_ex_ex',
      'fwd_mem_ex',
      'if_valid',
      'id_valid',
      'ex_valid',
      'mem_valid',
      'wb_valid',
      'instructions_retired',
    ];
    const byName = new Map(parsed.signals.map((s) => [s.name, s]));
    const result: ParsedVcdSignal[] = [];

    for (const name of priority) {
      const s = byName.get(name);
      if (s) result.push(s);
    }
    for (const s of parsed.signals) {
      if (s.name.startsWith('reg_')) {
        result.push(s);
      }
    }
    return result;
  }, [parsed.signals]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyRaw = async () => {
    try {
      await navigator.clipboard.writeText(vcdText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const totalCycles = Math.max(1, Math.round(parsed.endTime / 10));
  const svgWidth = Math.max(680, parsed.endTime * PX_PER_NS + 28);
  const svgHeight = HEADER_H + orderedSignals.length * ROW_H + 8;
  const sizeKb = (new Blob([vcdText]).size / 1024).toFixed(1);

  return (
    <div
      id="vcd-waveform-modal"
      role="dialog"
      aria-modal="true"
      aria-label="IEEE 1364 VCD Waveform Viewer"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-[1160px] flex-col overflow-hidden rounded-lg border border-slate-700/90 bg-[#0b101a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0e1523] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/35">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                IEEE 1364 .VCD Waveform Viewer
              </h2>
              <p className="font-mono-code text-[10.5px] text-slate-400">
                {filename} · timescale {parsed.timescale} · 10ns clk · {totalCycles} cycles ·{' '}
                {orderedSignals.length} signals · {sizeKb} KB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-md bg-[#0a0f18] p-0.5 ring-1 ring-slate-800">
              <button
                id="btn-vcd-tab-waveforms"
                type="button"
                onClick={() => setViewMode('waveforms')}
                className={`flex cursor-pointer items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                  viewMode === 'waveforms'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                <span>Digital Waveforms</span>
              </button>
              <button
                id="btn-vcd-tab-raw"
                type="button"
                onClick={() => setViewMode('raw')}
                className={`flex cursor-pointer items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                  viewMode === 'raw'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>Raw IEEE 1364</span>
              </button>
            </div>

            {viewMode === 'raw' && (
              <button
                type="button"
                onClick={handleCopyRaw}
                className="flex cursor-pointer items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-700 hover:bg-slate-700"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}

            <button
              id="btn-modal-download-vcd"
              type="button"
              onClick={onDownload}
              className="flex cursor-pointer items-center gap-1.5 rounded-md bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .VCD</span>
            </button>

            <button
              id="btn-close-vcd-modal"
              type="button"
              onClick={onClose}
              aria-label="Close VCD waveform viewer"
              className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        {viewMode === 'waveforms' ? (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Fixed Left Signal Names Column */}
            <div className="ide-scroll w-[206px] flex-none overflow-y-auto border-r border-slate-800 bg-[#0d1421]">
              <div
                style={{ height: `${HEADER_H}px` }}
                className="flex items-center justify-between border-b border-slate-800 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400"
              >
                <span>Signal</span>
                <span>Bits</span>
              </div>
              {orderedSignals.map((sig) => (
                <div
                  key={sig.id}
                  style={{ height: `${ROW_H}px` }}
                  className="flex items-center justify-between border-b border-slate-800/50 px-3"
                >
                  <span
                    className="font-mono-code truncate text-[11px] font-semibold"
                    style={{ color: getSignalColor(sig.name) }}
                  >
                    {sig.name}
                  </span>
                  <span className="font-mono-code rounded bg-slate-800/90 px-1 text-[9.5px] text-slate-400">
                    {sig.width === 1 ? '1' : '31:0'}
                  </span>
                </div>
              ))}
            </div>

            {/* Scrollable SVG Timing Canvas */}
            <div className="ide-scroll min-w-0 flex-1 overflow-auto bg-[#070b12]">
              <svg
                width={svgWidth}
                height={svgHeight}
                className="block select-none"
                role="img"
                aria-label="Parsed IEEE 1364 digital timing waveforms"
              >
                {/* Time Ruler Header */}
                <rect x="0" y="0" width={svgWidth} height={HEADER_H} fill="#0c1320" />
                <line
                  x1="0"
                  y1={HEADER_H}
                  x2={svgWidth}
                  y2={HEADER_H}
                  stroke="#1e293b"
                  strokeWidth="1"
                />

                {Array.from({ length: totalCycles + 1 }, (_, c) => {
                  const tNs = c * 10;
                  const x = 12 + tNs * PX_PER_NS;
                  return (
                    <g key={c}>
                      <line
                        x1={x}
                        y1={HEADER_H}
                        x2={x}
                        y2={svgHeight}
                        stroke="#141e30"
                        strokeWidth="1"
                      />
                      {c < totalCycles && (
                        <text
                          x={x + 4}
                          y={18}
                          fill="#64748b"
                          fontSize="10"
                          className="font-mono-code"
                        >
                          {tNs}ns
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Signal Rows */}
                {orderedSignals.map((sig, rowIdx) => {
                  const rowTop = HEADER_H + rowIdx * ROW_H;
                  const yHigh = rowTop + 6;
                  const yLow = rowTop + ROW_H - 6;
                  const yMid = rowTop + ROW_H / 2;
                  const color = getSignalColor(sig.name);
                  const transitions = sig.transitions;

                  return (
                    <g key={sig.id}>
                      <line
                        x1="0"
                        y1={rowTop + ROW_H}
                        x2={svgWidth}
                        y2={rowTop + ROW_H}
                        stroke="#111a2a"
                        strokeWidth="1"
                      />

                      {sig.width === 1 ? (
                        <ScalarWaveform
                          transitions={transitions}
                          endTime={parsed.endTime}
                          yHigh={yHigh}
                          yLow={yLow}
                          color={color}
                        />
                      ) : (
                        <BusWaveform
                          transitions={transitions}
                          endTime={parsed.endTime}
                          yHigh={yHigh}
                          yLow={yLow}
                          yMid={yMid}
                          color={color}
                        />
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        ) : (
          <div className="ide-scroll min-h-0 flex-1 overflow-auto bg-[#070b12] p-4">
            <pre className="font-mono-code text-[11.5px] leading-relaxed text-slate-300">
              {vcdText}
            </pre>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-[#0d1421] px-4 py-1.5 text-[11px] text-slate-400">
          <span>
            Parsed live from IEEE 1364-2001 output — compatible directly with{' '}
            <span className="font-semibold text-slate-200">GTKWave</span>.
          </span>
          <span className="font-mono-code text-[10.5px] text-slate-500">ESC to close</span>
        </div>
      </div>
    </div>
  );
}

interface ScalarWaveformProps {
  transitions: ParsedVcdSignal['transitions'];
  endTime: number;
  yHigh: number;
  yLow: number;
  color: string;
}

function ScalarWaveform({ transitions, endTime, yHigh, yLow, color }: ScalarWaveformProps) {
  if (transitions.length === 0) return null;

  const points: string[] = [];
  let prevY = transitions[0].unsignedValue ? yHigh : yLow;
  const startX = 12 + transitions[0].time * PX_PER_NS;
  points.push(`M ${startX} ${prevY}`);

  for (let i = 1; i < transitions.length; i++) {
    const tr = transitions[i];
    const x = 12 + tr.time * PX_PER_NS;
    const nextY = tr.unsignedValue ? yHigh : yLow;
    points.push(`L ${x} ${prevY}`);
    if (nextY !== prevY) {
      points.push(`L ${x} ${nextY}`);
      prevY = nextY;
    }
  }
  const endX = 12 + endTime * PX_PER_NS;
  points.push(`L ${endX} ${prevY}`);

  return (
    <path
      d={points.join(' ')}
      fill="none"
      stroke={color}
      strokeWidth="1.65"
      strokeLinejoin="miter"
    />
  );
}

interface BusWaveformProps {
  transitions: ParsedVcdSignal['transitions'];
  endTime: number;
  yHigh: number;
  yLow: number;
  yMid: number;
  color: string;
}

function BusWaveform({ transitions, endTime, yHigh, yLow, yMid, color }: BusWaveformProps) {
  if (transitions.length === 0) return null;

  const slope = 3.5;

  return (
    <g>
      {transitions.map((tr, i) => {
        const nextTime = i + 1 < transitions.length ? transitions[i + 1].time : endTime;
        const x1 = 12 + tr.time * PX_PER_NS;
        const x2 = 12 + nextTime * PX_PER_NS;
        const segW = x2 - x1;
        if (segW <= 1) return null;

        const inset = Math.min(slope, segW / 3);
        const pathD =
          i === 0
            ? `M ${x1} ${yHigh} H ${x2 - inset} L ${x2} ${yMid} L ${x2 - inset} ${yLow} H ${x1} Z`
            : `M ${x1} ${yMid} L ${x1 + inset} ${yHigh} H ${x2 - inset} L ${x2} ${yMid} L ${x2 - inset} ${yLow} H ${x1 + inset} Z`;

        const label = formatCompactHex(tr.unsignedValue);
        const signedVal = tr.unsignedValue | 0;
        const showLabel = segW >= 36;

        return (
          <g key={`${tr.time}-${i}`}>
            <title>{`${label} (signed dec: ${signedVal}) @ ${tr.time}ns`}</title>
            <path
              d={pathD}
              fill={tr.unsignedValue !== 0 ? `${color}18` : '#0c1320'}
              stroke={tr.unsignedValue !== 0 ? color : '#334155'}
              strokeWidth="1.2"
            />
            {showLabel && (
              <text
                x={(x1 + x2) / 2}
                y={yMid + 3.5}
                textAnchor="middle"
                fill={tr.unsignedValue !== 0 ? '#e2e8f0' : '#64748b'}
                fontSize="9.5"
                fontWeight="600"
                className="font-mono-code"
              >
                {segW >= 46 ? label : label.replace('0x', '')}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
