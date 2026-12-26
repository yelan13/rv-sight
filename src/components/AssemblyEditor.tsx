import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Binary, BookOpen, CheckCircle2, RotateCcw } from 'lucide-react';
import type {
  AssemblyResult,
  CycleSnapshot,
  HaltReason,
  ParsedInstruction,
  PipelineStage,
} from '../types/rv32i';

interface AssemblyEditorProps {
  code: string;
  onChangeCode: (nextCode: string) => void;
  assembly: AssemblyResult;
  currentSnapshot: CycleSnapshot | null;
  onResetPresetCode: () => void;
  isDirtyFromPreset: boolean;
  hitCycleLimit: boolean;
  haltReason: HaltReason | null;
}

const ISA_GROUPS: Array<{ group: string; ops: string }> = [
  { group: 'U / J', ops: 'LUI, AUIPC, JAL, JALR' },
  { group: 'Branch', ops: 'BEQ, BNE, BLT, BGE, BLTU, BGEU' },
  { group: 'Load / Store', ops: 'LB, LH, LW, LBU, LHU, SB, SH, SW' },
  { group: 'ALU / Shift', ops: 'ADD, SUB, SLL, SLT, SLTU, XOR, SRL, SRA, OR, AND, ADDI, SLTI, SLTIU, XORI, ORI, ANDI, SLLI, SRLI, SRAI' },
  { group: 'System / Pseudo', ops: 'FENCE, ECALL, EBREAK, NOP' },
];

interface LineStageTag {
  label: string;
  badgeClass: string;
  rowBgClass: string;
}

const STAGE_STYLES: Record<PipelineStage, { badgeClass: string; rowBgClass: string }> = {
  IF: {
    badgeClass: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40',
    rowBgClass: 'bg-sky-500/10',
  },
  ID: {
    badgeClass: 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/40',
    rowBgClass: 'bg-indigo-500/10',
  },
  EX: {
    badgeClass: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40',
    rowBgClass: 'bg-amber-500/10',
  },
  MEM: {
    badgeClass: 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/40',
    rowBgClass: 'bg-teal-500/10',
  },
  WB: {
    badgeClass: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40',
    rowBgClass: 'bg-emerald-500/10',
  },
};

const LINE_HEIGHT_PX = 22;

export function AssemblyEditor({
  code,
  onChangeCode,
  assembly,
  currentSnapshot,
  onResetPresetCode,
  isDirtyFromPreset,
  hitCycleLimit,
  haltReason,
}: AssemblyEditorProps) {
  const [showMachineCode, setShowMachineCode] = useState(false);
  const [showIsaRef, setShowIsaRef] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const hexRef = useRef<HTMLDivElement | null>(null);

  const lines = useMemo(() => code.split(/\r?\n/), [code]);

  // Map source line -> active pipeline stage(s) on current cycle
  const stageByLine = useMemo(() => {
    const map = new Map<number, LineStageTag>();
    if (!currentSnapshot) return map;

    const order: PipelineStage[] = ['WB', 'MEM', 'EX', 'ID', 'IF'];
    for (const stage of order) {
      const slot = currentSnapshot.stages[stage];
      if (!slot.instruction) continue;
      const line = slot.instruction.line;

      if (slot.status === 'BUBBLE' && (stage === 'ID' || stage === 'IF')) {
        map.set(line, {
          label: 'STALL',
          badgeClass: 'bg-orange-500/25 text-orange-300 ring-1 ring-orange-400/50',
          rowBgClass: 'bg-orange-500/15',
        });
      } else if (slot.status === 'FLUSH') {
        map.set(line, {
          label: 'FLUSH',
          badgeClass: 'bg-rose-500/25 text-rose-300 ring-1 ring-rose-400/50',
          rowBgClass: 'bg-rose-500/15',
        });
      } else if (slot.status === 'VALID') {
        const style = STAGE_STYLES[stage];
        map.set(line, {
          label: stage,
          badgeClass: style.badgeClass,
          rowBgClass: style.rowBgClass,
        });
      }
    }
    return map;
  }, [currentSnapshot]);

  const errorLines = useMemo(() => {
    const set = new Set<number>();
    for (const err of assembly.errors) {
      set.add(err.line);
    }
    return set;
  }, [assembly.errors]);

  const instByLine = useMemo(() => {
    const map = new Map<number, ParsedInstruction>();
    for (const inst of assembly.instructions) {
      map.set(inst.line, inst);
    }
    return map;
  }, [assembly.instructions]);

  const handleScroll = () => {
    const top = textareaRef.current?.scrollTop ?? 0;
    if (gutterRef.current) gutterRef.current.scrollTop = top;
    if (backdropRef.current) backdropRef.current.scrollTop = top;
    if (hexRef.current) hexRef.current.scrollTop = top;
  };

  return (
    <section
      aria-label="RV32I Assembly Editor"
      className="flex h-full min-h-0 flex-col border-r border-slate-800/90 bg-[#0c111b]"
    >
      {/* Header */}
      <div className="flex flex-none items-center justify-between border-b border-slate-800/80 bg-[#0e1523] px-3 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            RV32I Assembly
          </h2>
          <span className="font-mono-code rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
            {assembly.instructions.length} ops
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            id="btn-toggle-isa"
            type="button"
            onClick={() => setShowIsaRef((prev) => !prev)}
            title="Show supported 40/40 RV32I base opcodes"
            className={`flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              showIsaRef
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="h-3 w-3" />
            <span>ISA</span>
          </button>

          <button
            id="btn-toggle-hex"
            type="button"
            onClick={() => setShowMachineCode((prev) => !prev)}
            title="Toggle 32-bit RV32I machine code hex column"
            className={`flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              showMachineCode
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Binary className="h-3 w-3" />
            <span>HEX</span>
          </button>

          {isDirtyFromPreset && (
            <button
              id="btn-reset-code"
              type="button"
              onClick={onResetPresetCode}
              title="Restore original preset assembly code"
              className="flex cursor-pointer items-center gap-1 rounded bg-slate-800/80 px-2 py-0.5 text-[10px] font-semibold text-slate-300 transition-colors hover:bg-slate-700 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restore</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Compact 40/40 RV32I ISA Reference Drawer */}
      {showIsaRef && (
        <div
          id="isa-reference-drawer"
          className="flex-none space-y-1 border-b border-slate-800/80 bg-[#0a0f18] px-3 py-2 text-[10px]"
        >
          <div className="font-mono-code font-bold text-emerald-300">
            40/40 RV32I Base ISA + NOP (excl. FENCE.I, Zicsr, extensions)
          </div>
          {ISA_GROUPS.map((item) => (
            <div key={item.group} className="leading-snug text-slate-400">
              <span className="font-semibold text-slate-300">{item.group}: </span>
              <span className="font-mono-code text-slate-400">{item.ops}</span>
            </div>
          ))}
        </div>
      )}

      {/* Synchronized Editor Body */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Gutter: Line numbers + live pipeline stage pills */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-[74px] flex-none select-none overflow-hidden border-r border-slate-800/70 bg-[#0a0f18] py-2.5"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const stageTag = stageByLine.get(lineNum);
            const hasErr = errorLines.has(lineNum);
            return (
              <div
                key={lineNum}
                style={{ height: `${LINE_HEIGHT_PX}px` }}
                className={`flex items-center justify-between px-2 ${
                  hasErr ? 'bg-rose-500/15' : stageTag ? stageTag.rowBgClass : ''
                }`}
              >
                <span className="font-mono-code text-[11px] text-slate-500">{lineNum}</span>
                {hasErr ? (
                  <span className="font-mono-code rounded bg-rose-500/25 px-1 text-[9px] font-bold text-rose-300">
                    ERR
                  </span>
                ) : stageTag ? (
                  <span
                    className={`font-mono-code rounded px-1 text-[9px] font-bold leading-4 ${stageTag.badgeClass}`}
                  >
                    {stageTag.label}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Code Area: Background stage highlights + native transparent textarea */}
        <div className="relative min-w-0 flex-1 overflow-hidden">
          {/* Row Highlight Backdrop */}
          <div
            ref={backdropRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden py-2.5"
          >
            {lines.map((_, idx) => {
              const lineNum = idx + 1;
              const stageTag = stageByLine.get(lineNum);
              const hasErr = errorLines.has(lineNum);
              return (
                <div
                  key={lineNum}
                  style={{ height: `${LINE_HEIGHT_PX}px` }}
                  className={
                    hasErr
                      ? 'bg-rose-500/12'
                      : stageTag
                        ? `${stageTag.rowBgClass} transition-colors duration-150`
                        : ''
                  }
                />
              );
            })}
          </div>

          <textarea
            id="assembly-editor-textarea"
            ref={textareaRef}
            value={code}
            onChange={(e) => onChangeCode(e.target.value)}
            onScroll={handleScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            aria-label="RISC-V RV32I assembly source code"
            style={{ lineHeight: `${LINE_HEIGHT_PX}px` }}
            className="font-mono-code ide-scroll relative z-10 h-full w-full resize-none overflow-auto bg-transparent px-3 py-2.5 text-[12px] text-slate-100 outline-none placeholder:text-slate-600"
          />
        </div>

        {/* Optional 32-bit Machine Code Column */}
        {showMachineCode && (
          <div
            ref={hexRef}
            aria-label="Assembled 32-bit machine code"
            className="w-[86px] flex-none select-none overflow-hidden border-l border-slate-800/70 bg-[#0a0f18] py-2.5"
          >
            {lines.map((_, idx) => {
              const lineNum = idx + 1;
              const inst = instByLine.get(lineNum);
              return (
                <div
                  key={lineNum}
                  style={{ height: `${LINE_HEIGHT_PX}px` }}
                  className="font-mono-code flex items-center justify-end px-2 text-[10px] text-slate-500"
                >
                  {inst ? inst.machineCodeHex : ''}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Diagnostics & Shortcut Footer */}
      <div className="flex-none border-t border-slate-800/80 bg-[#0a0f18]">
        {assembly.errors.length > 0 ? (
          <div className="ide-scroll max-h-28 overflow-y-auto px-3 py-2">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-rose-400">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>
                {assembly.errors.length} Assembly Error{assembly.errors.length > 1 ? 's' : ''}
              </span>
            </div>
            <ul className="space-y-1">
              {assembly.errors.map((err, i) => (
                <li
                  key={`${err.line}-${i}`}
                  className="font-mono-code text-[11px] leading-snug text-rose-300/90"
                >
                  <span className="font-bold text-rose-400">L{err.line}:</span> {err.message}
                </li>
              ))}
            </ul>
          </div>
        ) : hitCycleLimit ? (
          <div className="flex items-center justify-between bg-amber-500/10 px-3 py-1.5 text-[10.5px]">
            <span className="flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 flex-none" />
              <span>Stopped at 500-cycle cap (possible infinite loop)</span>
            </span>
          </div>
        ) : haltReason ? (
          <div className="flex items-center justify-between bg-amber-500/10 px-3 py-1.5 text-[10.5px]">
            <span className="flex items-center gap-1.5 font-semibold text-amber-300">
              <CheckCircle2 className="h-3.5 w-3.5 flex-none" />
              <span>Halted cleanly via {haltReason}</span>
            </span>
            <span className="font-mono-code text-slate-500">Space · ←/→ · R</span>
          </div>
        ) : (
          <div className="flex items-center justify-between px-3 py-1.5 text-[10.5px]">
            <span className="flex items-center gap-1.5 font-medium text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Assembled OK</span>
            </span>
            <span className="font-mono-code text-slate-500">
              Space Play · ←/→ Step · R Reset
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
