export type RTypeOpcode =
  | 'ADD'
  | 'SUB'
  | 'AND'
  | 'OR'
  | 'XOR'
  | 'SLT'
  | 'SLL'
  | 'SRL'
  | 'SRA';

export type ITypeAluOpcode = 'ADDI' | 'ANDI' | 'ORI' | 'XORI' | 'SLTI';
export type LoadOpcode = 'LW';
export type StoreOpcode = 'SW';
export type BranchOpcode = 'BEQ' | 'BNE' | 'BLT' | 'BGE';
export type JumpOpcode = 'JAL';
export type PseudoOpcode = 'NOP';

export type Opcode =
  | RTypeOpcode
  | ITypeAluOpcode
  | LoadOpcode
  | StoreOpcode
  | BranchOpcode
  | JumpOpcode
  | PseudoOpcode;

export type InstructionFormat = 'R' | 'I' | 'S' | 'B' | 'J';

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
  /** Signed 32-bit immediate (or signed byte offset for branches/JAL) */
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
  isBranch: boolean;
  isJump: boolean;
  isNop: boolean;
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
  | 'CONTROL_FLUSH';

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
