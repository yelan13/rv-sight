import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, HardDrive } from 'lucide-react';
import type { CycleSnapshot } from '../types/rv32i';
import { ABI_NAMES, formatHex32 } from '../core/registers';

interface StateInspectorProps {
  snapshot: CycleSnapshot | null;
}

export function StateInspector({ snapshot }: StateInspectorProps) {
  const [activeTab, setActiveTab] = useState<'registers' | 'memory'>('registers');
  const [format, setFormat] = useState<'dec' | 'hex'>('dec');
  const [collapsed, setCollapsed] = useState(false);

  const changedRegSet = useMemo(
    () => new Set(snapshot?.changedRegisters ?? []),
    [snapshot?.changedRegisters],
  );
  const changedMemSet = useMemo(
    () => new Set(snapshot?.changedMemoryAddresses ?? []),
    [snapshot?.changedMemoryAddresses],
  );

  // Build ordered word-addressed memory view (always shows 0x00..0x1C plus any accessed words)
  const memoryRows = useMemo(() => {
    const addrSet = new Set<number>([0, 4, 8, 12, 16, 20, 24, 28]);
    if (snapshot) {
      for (const key of Object.keys(snapshot.memory)) {
        addrSet.add(Number(key));
      }
    }
    return Array.from(addrSet)
      .sort((a, b) => a - b)
      .map((addr) => ({
        addr,
        value: snapshot?.memory[addr] ?? 0,
        changed: changedMemSet.has(addr),
      }));
  }, [snapshot, changedMemSet]);

  const nonZeroMemCount = useMemo(
    () => memoryRows.filter((row) => row.value !== 0).length,
    [memoryRows],
  );

  return (
    <section
      aria-label="Register File and Data Memory Inspector"
      className="flex flex-none flex-col border-t border-slate-800/90 bg-[#0b101a]"
    >
      {/* Collapsible Header Bar */}
      <div className="flex items-center justify-between bg-[#0e1523] px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <button
            id="tab-registers"
            type="button"
            onClick={() => {
              setActiveTab('registers');
              setCollapsed(false);
            }}
            className={`flex cursor-pointer items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
              activeTab === 'registers' && !collapsed
                ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/35'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>Registers (x0–x31)</span>
            {changedRegSet.size > 0 && (
              <span className="font-mono-code rounded bg-emerald-500/20 px-1 text-[9.5px] font-bold text-emerald-300">
                {changedRegSet.size} updated
              </span>
            )}
          </button>

          <button
            id="tab-memory"
            type="button"
            onClick={() => {
              setActiveTab('memory');
              setCollapsed(false);
            }}
            className={`flex cursor-pointer items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
              activeTab === 'memory' && !collapsed
                ? 'bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/35'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>Data Memory</span>
            <span className="font-mono-code rounded bg-slate-800 px-1 text-[9.5px] text-slate-400">
              {nonZeroMemCount} active
            </span>
            {changedMemSet.size > 0 && (
              <span className="font-mono-code rounded bg-teal-500/25 px-1 text-[9.5px] font-bold text-teal-200">
                WRITTEN
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {!collapsed && (
            <div className="flex items-center rounded bg-[#0a0f18] p-0.5 ring-1 ring-slate-800">
              <button
                type="button"
                onClick={() => setFormat('dec')}
                className={`font-mono-code cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  format === 'dec'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                DEC
              </button>
              <button
                type="button"
                onClick={() => setFormat('hex')}
                className={`font-mono-code cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  format === 'hex'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                HEX
              </button>
            </div>
          )}

          <button
            id="btn-collapse-state"
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            title={collapsed ? 'Expand Register & Memory Inspector' : 'Collapse Inspector'}
            className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <span>{collapsed ? 'Expand' : 'Collapse'}</span>
            {collapsed ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Content */}
      {!collapsed && (
        <div className="ide-scroll h-[156px] overflow-y-auto border-t border-slate-800/70 p-2">
          {activeTab === 'registers' ? (
            <div
              className={`grid gap-1 ${
                format === 'hex'
                  ? 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'
                  : 'grid-cols-4 xl:grid-cols-8'
              }`}
            >
              {Array.from({ length: 32 }, (_, idx) => {
                const value = snapshot?.registers[idx] ?? 0;
                const changed = changedRegSet.has(idx);
                const isNonZero = value !== 0;

                return (
                  <div
                    key={idx}
                    title={`x${idx} (${ABI_NAMES[idx]}): Dec ${value} | Hex ${formatHex32(value)}`}
                    className={`flex items-center justify-between rounded px-2 py-1 transition-colors ${
                      changed
                        ? 'bg-emerald-500/20 ring-1 ring-emerald-400/60'
                        : isNonZero
                          ? 'bg-[#121b2c] ring-1 ring-slate-700/70'
                          : 'bg-[#0e1420] ring-1 ring-slate-800/60'
                    }`}
                  >
                    <div className="flex items-baseline gap-1">
                      <span
                        className={`font-mono-code text-[10.5px] font-bold ${
                          changed
                            ? 'text-emerald-300'
                            : isNonZero
                              ? 'text-sky-300'
                              : 'text-slate-500'
                        }`}
                      >
                        x{idx}
                      </span>
                      <span className="font-mono-code text-[9px] text-slate-600">
                        {ABI_NAMES[idx]}
                      </span>
                    </div>
                    <span
                      className={`font-mono-code text-[11px] font-semibold ${
                        changed
                          ? 'text-emerald-200'
                          : isNonZero
                            ? 'text-slate-100'
                            : 'text-slate-600'
                      }`}
                    >
                      {format === 'hex' ? formatHex32(value) : value}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {memoryRows.map((row) => {
                const isNonZero = row.value !== 0;
                return (
                  <div
                    key={row.addr}
                    className={`flex items-center justify-between rounded px-2.5 py-1.5 transition-colors ${
                      row.changed
                        ? 'bg-teal-500/20 ring-1 ring-teal-400/60'
                        : isNonZero
                          ? 'bg-[#121b2c] ring-1 ring-slate-700/70'
                          : 'bg-[#0e1420] ring-1 ring-slate-800/60'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="font-mono-code text-[10px] font-semibold text-slate-400">
                        MEM[{formatHex32(row.addr).replace('0x000000', '0x')}]
                      </span>
                      {row.changed && (
                        <span className="font-mono-code text-[9px] font-bold text-teal-300">
                          WRITTEN
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <div
                        className={`font-mono-code text-xs font-bold ${
                          row.changed
                            ? 'text-teal-200'
                            : isNonZero
                              ? 'text-slate-100'
                              : 'text-slate-600'
                        }`}
                      >
                        {format === 'hex' ? formatHex32(row.value) : row.value}
                      </div>
                      <div className="font-mono-code text-[9.5px] text-slate-500">
                        {format === 'hex' ? `dec ${row.value}` : formatHex32(row.value)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
