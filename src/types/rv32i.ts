export type RTypeOpcode =
  | 'ADD'
  | 'SUB'
  | 'AND'
  | 'OR'
  | 'XOR'
  | 'SLT'
  | 'SLTU'
  | 'SLL'
  | 'SRL'
  | 'SRA';

export type ITypeAluOpcode =
  | 'ADDI'
  | 'SLTI'
  | 'SLTIU'
  | 'XORI'
  | 'ORI'
  | 'ANDI'
  | 'SLLI'
  | 'SRLI'
  | 'SRAI';

export type LoadOpcode = 'LB' | 'LH' | 'LW' | 'LBU' | 'LHU';
export type StoreOpcode = 'SB' | 'SH' | 'SW';
export type BranchOpcode = 'BEQ' | 'BNE' | 'BLT' | 'BGE' | 'BLTU' | 'BGEU';
export type JumpOpcode = 'JAL' | 'JALR';
export type UTypeOpcode = 'LUI' | 'AUIPC';
export type SystemOpcode = 'FENCE' | 'ECALL' | 'EBREAK';
export type PseudoOpcode = 'NOP';

export type Opcode =
  | RTypeOpcode
  | ITypeAluOpcode
  | LoadOpcode
  | StoreOpcode
  | BranchOpcode
  | JumpOpcode
  | UTypeOpcode
  | SystemOpcode
  | PseudoOpcode;

export type InstructionFormat = 'R' | 'I' | 'S' | 'B' | 'U' | 'J';

export type HaltReason = 'ECALL' | 'EBREAK';

export interface ParsedInstruction {
  /** 0-based index in instruction memory */
  index: number;
  /** Byte address (index * 4) */
  pc: number;
  /** 1-based line number in original source code */
  line: number;
  /** Trimmed source text for this instruction */
  raw: string;
  /** Normalized canonical display assembly */
  display: string;
  opcode: Opcode;
  format: InstructionFormat;
  rd: number | null;
  rs1: number | null;
  rs2: number | null;
  /** Signed 32-bit immediate (or byte offset for branches/JAL, shifted U-imm for LUI/AUIPC) */
  imm: number;
  targetLabel?: string;
  targetPc?: number;
  /** Standard RV32I 32-bit unsigned machine word */
  machineCode: number;
  machineCodeHex: string;
  readsRs1: boolean;
  readsRs2: boolean;
  writesRd: boolean;
  memRead: boolean;
  memWrite: boolean;
  /** Memory access width in bytes (0 for non-memory ops, 1/2/4 for byte/half/word) */
  memWidth: 0 | 1 | 2 | 4;
  /** Whether a load sign-extends (LB/LH/LW) vs zero-extends (LBU/LHU) */
  memSigned: boolean;
  isBranch: boolean;
  isJump: boolean;
  isNop: boolean;
  isFence: boolean;
  isSystemHalt: boolean;
  comment?: string;
}

export interface AssemblerError {
  line: number;
  message: string;
  sourceLine: string;
}

export interface AssemblyResult {
  success: boolean;
  instructions: ParsedInstruction[];
  labels: Record<string, number>;
  errors: AssemblerError[];
}

export type PipelineStage = 'IF' | 'ID' | 'EX' | 'MEM' | 'WB';
export type SlotStatus = 'VALID' | 'BUBBLE' | 'FLUSH' | 'EMPTY';

export interface StageSlot {
  stage: PipelineStage;
  status: SlotStatus;
  instruction: ParsedInstruction | null;
  instanceId: number | null;
  pc: number | null;
  detail?: string;
}

export interface ForwardingPath {
  from: 'EX_MEM' | 'MEM_WB';
  to: 'EX_RS1' | 'EX_RS2';
  register: number;
  value: number;
  producerInstruction: ParsedInstruction;
  consumerInstruction: ParsedInstruction;
}

export type HazardType =
  | 'RAW_STALL'
  | 'LOAD_USE_STALL'
  | 'DATA_FORWARDING'
  | 'CONTROL_FLUSH'
  | 'SYSTEM_HALT';

export interface HazardEvent {
  id: string;
  cycle: number;
  type: HazardType;
  register?: number;
  producerLine?: number;
  consumerLine?: number;
  producerText?: string;
  consumerText?: string;
  title: string;
  explanation: string;
  severity: 'warning' | 'danger' | 'success';
}

export interface SimulationMetrics {
  cycle: number;
  /** Only valid architectural instructions retiring from WB (never bubbles or flushed ops) */
  instructionsRetired: number;
  stallCycles: number;
  flushEvents: number;
  squashedInstructions: number;
  forwardingCount: number;
  cpi: number;
}

export interface TimelineRow {
  instanceId: number;
  instruction: ParsedInstruction;
  fetchCycle: number;
  cells: Record<number, PipelineStage | 'STALL' | 'FLUSH'>;
}

export interface CycleSnapshot {
  cycle: number;
  pc: number;
  stages: Record<PipelineStage, StageSlot>;
  forwardingPaths: ForwardingPath[];
  hazards: HazardEvent[];
  stalled: boolean;
  flushed: boolean;
  halted?: boolean;
  haltReason?: HaltReason | null;
  registers: number[];
  changedRegisters: number[];
  memory: Record<number, number>;
  changedMemoryAddresses: number[];
  metrics: SimulationMetrics;
}

export interface SimulationConfig {
  forwardingEnabled: boolean;
  maxCycles?: number;
  initialMemory?: Record<number, number>;
  initialRegisters?: Record<number, number>;
}

export interface SimulationTrace {
  snapshots: CycleSnapshot[];
  timeline: TimelineRow[];
  allHazards: HazardEvent[];
  finalRegisters: number[];
  finalMemory: Record<number, number>;
  finalMetrics: SimulationMetrics;
  completed: boolean;
  hitCycleLimit: boolean;
  haltReason?: HaltReason | null;
  haltDetail?: string | null;
  forwardingEnabled: boolean;
}

export interface OptimizationMove {
  instructionText: string;
  originalLine: number;
  reason: string;
}

export interface OptimizationResult {
  optimizedCode: string;
  changed: boolean;
  moves: OptimizationMove[];
  summary: string;
  equivalenceVerified: boolean;
  before: SimulationMetrics;
  after: SimulationMetrics;
  cyclesSaved: number;
  stallsSaved: number;
  speedupPercent: number;
}

export interface PresetProgram {
  id: string;
  name: string;
  badge: string;
  description: string;
  recommendedForwarding: boolean;
  initialMemory?: Record<number, number>;
  code: string;
}
