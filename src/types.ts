export type LogicBit = "0" | "1" | "Z" | "X";
export type LogicInputBit = LogicBit | boolean;
export type LogicVector = LogicBit[];
export type LogicInputVector = LogicInputBit[];
export type BitVector = LogicVector;

export type ComponentType =
  | "SIGNAL"
  | "CLOCK"
  | "AND"
  | "OR"
  | "XOR"
  | "XNOR"
  | "NAND"
  | "NOR"
  | "NOT"
  | "DFF"
  | "REGISTER"
  | "ADDER"
  | "SUBTRACTOR"
  | "NEGATOR"
  | "BITWISE_NOT"
  | "BITWISE_AND"
  | "BITWISE_OR"
  | "BITWISE_XOR"
  | "BITWISE_XNOR"
  | "SHIFTER"
  | "COMPARATOR"
  | "TRI_BUFFER"
  | "BUS"
  | "POINT";

export type GateType = ComponentType;

export type PortDirection = "input" | "output";

export type PortDefinition = {
  id: string;
  label: string;
  direction: PortDirection;
  width: number;
};

export type SignalOutputConfig = {
  id: string;
  width: number;
  value: LogicInputVector;
};

export type ShiftMode = "LSL" | "LSR" | "ASR" | "ROL" | "ROR";

export type CircuitNodeConfig = {
  outputs?: SignalOutputConfig[];
  periodMs?: number;
  clockPaused?: boolean;
  clockHoldValue?: boolean;
  width?: number;
  state?: LogicInputVector;
  shiftMode?: ShiftMode;
  driverCount?: number;
};

export type CircuitNode = {
  id: string;
  type: ComponentType;
  position: { x: number; y: number };
  rotation?: 0 | 90 | 180 | 270;
  config?: CircuitNodeConfig;
};

export type CircuitWire = {
  id: string;
  fromNodeId: string;
  fromPortId: string;
  toNodeId: string;
  toPortId: string;
  width: number;
  bitIndex?: number;
  sourceWireId?: string;
};

export type PortValues = Record<string, BitVector>;

export type NodeValues = Record<
  string,
  {
    inputs: Record<string, LogicVector>;
    outputs: Record<string, LogicVector>;
  }
>;

export type SequentialState = Record<string, LogicInputVector>;
export type ClockMemory = Record<string, boolean>;
export type DelayedOutputState = Record<string, Record<string, LogicVector>>;
export type GateDelayUpdate = {
  nodeId: string;
  portId: string;
  value: LogicVector;
};

export type SimulationOptions = {
  nowMs?: number;
  gateDelayEnabled?: boolean;
  gateDelayMs?: number;
  delayedOutputs?: DelayedOutputState;
  previousClockValues?: ClockMemory;
  sequentialState?: SequentialState;
  clockPulses?: Record<string, { startMs: number; periodMs: number }>;
};

export type SimulationResult = {
  nodeValues: NodeValues;
  wireValues: Record<string, BitVector>;
  errors: {
    cycleNodeIds: string[];
    cycleWireIds: string[];
    conflictNodeIds?: string[];
    conflictWireIds?: string[];
    conflictBits?: Record<string, number[]>;
    message?: string;
  };
  nextSequentialState: Record<string, LogicVector>;
  clockValues: ClockMemory;
  gateDelayUpdates: GateDelayUpdate[];
};

export const componentLabels: Record<ComponentType, string> = {
  SIGNAL: "Signal",
  CLOCK: "Clock",
  AND: "AND",
  OR: "OR",
  XOR: "XOR",
  XNOR: "XNOR",
  NAND: "NAND",
  NOR: "NOR",
  NOT: "NOT",
  DFF: "DFF",
  REGISTER: "Register",
  ADDER: "Adder",
  SUBTRACTOR: "Subtractor",
  NEGATOR: "Negator",
  BITWISE_NOT: "Bitwise NOT",
  BITWISE_AND: "Bitwise AND",
  BITWISE_OR: "Bitwise OR",
  BITWISE_XOR: "Bitwise XOR",
  BITWISE_XNOR: "Bitwise XNOR",
  SHIFTER: "Shifter",
  COMPARATOR: "Comparator",
  TRI_BUFFER: "Tri-State Buffer",
  BUS: "Bus",
  POINT: "Point",
};

export const gateLabels = componentLabels;

export const toLogicBit = (value: LogicInputBit | undefined): LogicBit => {
  if (value === true) return "1";
  if (value === false || value === undefined) return "0";
  return value;
};

export const vectorOf = (width: number, value: LogicInputBit = false): LogicVector => Array.from({ length: Math.max(1, width) }, () => toLogicBit(value));

export const zVectorOf = (width: number): LogicVector => Array.from({ length: Math.max(1, width) }, () => "Z");

export const xVectorOf = (width: number): LogicVector => Array.from({ length: Math.max(1, width) }, () => "X");

export const normalizeLogicVector = (value: LogicInputVector | undefined, width: number): LogicVector => {
  const safeWidth = Math.max(1, width);
  return Array.from({ length: safeWidth }, (_, index) => toLogicBit(value?.[index]));
};

export const normalizeVector = normalizeLogicVector;

export const bitVectorToBinary = (value: LogicInputVector | undefined, width?: number) => {
  const normalized = normalizeLogicVector(value, width ?? value?.length ?? 1);
  return normalized.join("");
};

export const formatBitVector = (value: LogicInputVector | undefined, width?: number) => {
  const normalized = normalizeLogicVector(value, width ?? value?.length ?? 1);
  if (normalized.length === 1) return normalized[0];
  return `${normalized.length}'b${bitVectorToBinary(normalized)}`;
};

export const defaultSignalOutput = (id = "out-0"): SignalOutputConfig => ({
  id,
  width: 1,
  value: [false],
});

export const isLogicGate = (type: ComponentType) => ["AND", "OR", "XOR", "XNOR", "NAND", "NOR", "NOT"].includes(type);

export const arithmeticTypes: ComponentType[] = [
  "ADDER",
  "SUBTRACTOR",
  "NEGATOR",
  "BITWISE_NOT",
  "BITWISE_AND",
  "BITWISE_OR",
  "BITWISE_XOR",
  "BITWISE_XNOR",
  "SHIFTER",
  "COMPARATOR",
];

export const isArithmeticUnit = (type: ComponentType) => arithmeticTypes.includes(type);

export const busTypes: ComponentType[] = ["TRI_BUFFER", "BUS", "POINT"];

export const isBusUnit = (type: ComponentType) => busTypes.includes(type);

export const getNodeWidth = (node: CircuitNode) => Math.max(1, node.config?.width ?? 1);

export const getShiftAmountWidth = (width: number) => Math.max(1, Math.ceil(Math.log2(Math.max(1, width))));

export const getBusDriverCount = (node: CircuitNode) => Math.max(1, Math.min(8, node.config?.driverCount ?? 4));

export const getSignalOutputs = (node: CircuitNode) => {
  if (node.type !== "SIGNAL") return [];
  return node.config?.outputs?.length ? node.config.outputs : [defaultSignalOutput()];
};

export const getPortsForNode = (node: CircuitNode): PortDefinition[] => {
  const width = getNodeWidth(node);

  switch (node.type) {
    case "SIGNAL":
      return getSignalOutputs(node).map((output, index) => ({
        id: output.id || `out-${index}`,
        label: `out-${index}`,
        direction: "output",
        width: output.width,
      }));
    case "CLOCK":
      return [{ id: "out-0", label: "clk", direction: "output", width: 1 }];
    case "NOT":
      return [
        { id: "in-0", label: "A", direction: "input", width: 1 },
        { id: "out-0", label: "Y", direction: "output", width: 1 },
      ];
    case "AND":
    case "OR":
    case "XOR":
    case "XNOR":
    case "NAND":
    case "NOR":
      return [
        { id: "in-0", label: "A", direction: "input", width: 1 },
        { id: "in-1", label: "B", direction: "input", width: 1 },
        { id: "out-0", label: "Y", direction: "output", width: 1 },
      ];
    case "DFF":
    case "REGISTER":
      return [
        { id: "in-0", label: "D", direction: "input", width },
        { id: "clk", label: "CLK", direction: "input", width: 1 },
        { id: "out-0", label: "Q", direction: "output", width },
      ];
    case "ADDER":
      return [
        { id: "in-0", label: "A", direction: "input", width },
        { id: "in-1", label: "B", direction: "input", width },
        { id: "cin", label: "Cin", direction: "input", width: 1 },
        { id: "out-0", label: "Y", direction: "output", width },
        { id: "cout", label: "Cout", direction: "output", width: 1 },
        { id: "z", label: "Z", direction: "output", width: 1 },
        { id: "n", label: "N", direction: "output", width: 1 },
        { id: "v", label: "V", direction: "output", width: 1 },
      ];
    case "SUBTRACTOR":
      return [
        { id: "in-0", label: "A", direction: "input", width },
        { id: "in-1", label: "B", direction: "input", width },
        { id: "bin", label: "Bin", direction: "input", width: 1 },
        { id: "out-0", label: "Y", direction: "output", width },
        { id: "bout", label: "Bout", direction: "output", width: 1 },
        { id: "z", label: "Z", direction: "output", width: 1 },
        { id: "n", label: "N", direction: "output", width: 1 },
        { id: "v", label: "V", direction: "output", width: 1 },
      ];
    case "NEGATOR":
      return [
        { id: "in-0", label: "A", direction: "input", width },
        { id: "out-0", label: "Y", direction: "output", width },
        { id: "z", label: "Z", direction: "output", width: 1 },
        { id: "n", label: "N", direction: "output", width: 1 },
        { id: "v", label: "V", direction: "output", width: 1 },
      ];
    case "BITWISE_NOT":
      return [
        { id: "in-0", label: "A", direction: "input", width },
        { id: "out-0", label: "Y", direction: "output", width },
        { id: "z", label: "Z", direction: "output", width: 1 },
        { id: "n", label: "N", direction: "output", width: 1 },
      ];
    case "BITWISE_AND":
    case "BITWISE_OR":
    case "BITWISE_XOR":
    case "BITWISE_XNOR":
      return [
        { id: "in-0", label: "A", direction: "input", width },
        { id: "in-1", label: "B", direction: "input", width },
        { id: "out-0", label: "Y", direction: "output", width },
        { id: "z", label: "Z", direction: "output", width: 1 },
        { id: "n", label: "N", direction: "output", width: 1 },
      ];
    case "SHIFTER":
      return [
        { id: "in-0", label: "A", direction: "input", width },
        { id: "shift", label: "S", direction: "input", width: getShiftAmountWidth(width) },
        { id: "out-0", label: "Y", direction: "output", width },
        { id: "cout", label: "Cout", direction: "output", width: 1 },
        { id: "z", label: "Z", direction: "output", width: 1 },
        { id: "n", label: "N", direction: "output", width: 1 },
      ];
    case "COMPARATOR":
      return [
        { id: "in-0", label: "A", direction: "input", width },
        { id: "in-1", label: "B", direction: "input", width },
        { id: "eq", label: "EQ", direction: "output", width: 1 },
        { id: "ltu", label: "LTU", direction: "output", width: 1 },
        { id: "gtu", label: "GTU", direction: "output", width: 1 },
        { id: "lts", label: "LTS", direction: "output", width: 1 },
        { id: "gts", label: "GTS", direction: "output", width: 1 },
      ];
    case "TRI_BUFFER":
      return [
        { id: "in-0", label: "A", direction: "input", width },
        { id: "en", label: "EN", direction: "input", width: 1 },
        { id: "out-0", label: "Y", direction: "output", width },
      ];
    case "POINT":
      return [
        { id: "in-0", label: "I", direction: "input", width },
        { id: "out-0", label: "O", direction: "output", width },
      ];
    case "BUS":
      return [
        ...Array.from({ length: getBusDriverCount(node) }, (_, index) => ({
          id: `d-${index}`,
          label: `D${index}`,
          direction: "input" as const,
          width,
        })),
        { id: "out-0", label: "Y", direction: "output", width },
      ];
  }
};

export const getPort = (node: CircuitNode, portId: string) => getPortsForNode(node).find((port) => port.id === portId);

export const inputCountForGate = (type: ComponentType) => getPortsForNode({ id: "", type, position: { x: 0, y: 0 } }).filter((port) => port.direction === "input").length;

export const outputCountForGate = (node: CircuitNode) => getPortsForNode(node).filter((port) => port.direction === "output").length;
