export type BitVector = boolean[];

export type ComponentType =
  | "SIGNAL"
  | "CLOCK"
  | "AND"
  | "OR"
  | "NAND"
  | "NOR"
  | "NOT"
  | "DFF"
  | "REGISTER";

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
  value: BitVector;
};

export type CircuitNodeConfig = {
  outputs?: SignalOutputConfig[];
  periodMs?: number;
  width?: number;
  state?: BitVector;
};

export type CircuitNode = {
  id: string;
  type: ComponentType;
  position: { x: number; y: number };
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
    inputs: PortValues;
    outputs: PortValues;
  }
>;

export type SequentialState = Record<string, BitVector>;
export type ClockMemory = Record<string, boolean>;

export type SimulationOptions = {
  nowMs?: number;
  gateDelayEnabled?: boolean;
  previousClockValues?: ClockMemory;
  sequentialState?: SequentialState;
};

export type SimulationResult = {
  nodeValues: NodeValues;
  wireValues: Record<string, BitVector>;
  errors: {
    cycleNodeIds: string[];
    cycleWireIds: string[];
    message?: string;
  };
  nextSequentialState: SequentialState;
  clockValues: ClockMemory;
};

export const componentLabels: Record<ComponentType, string> = {
  SIGNAL: "Signal",
  CLOCK: "Clock",
  AND: "AND",
  OR: "OR",
  NAND: "NAND",
  NOR: "NOR",
  NOT: "NOT",
  DFF: "DFF",
  REGISTER: "Register",
};

export const gateLabels = componentLabels;

export const vectorOf = (width: number, value = false): BitVector => Array.from({ length: Math.max(1, width) }, () => value);

export const normalizeVector = (value: BitVector | undefined, width: number): BitVector => {
  const safeWidth = Math.max(1, width);
  return Array.from({ length: safeWidth }, (_, index) => value?.[index] ?? false);
};

export const bitVectorToBinary = (value: BitVector | undefined, width?: number) => {
  const normalized = normalizeVector(value, width ?? value?.length ?? 1);
  return normalized.map((bit) => (bit ? "1" : "0")).join("");
};

export const formatBitVector = (value: BitVector | undefined, width?: number) => {
  const normalized = normalizeVector(value, width ?? value?.length ?? 1);
  if (normalized.length === 1) return normalized[0] ? "1" : "0";
  return `${normalized.length}'b${bitVectorToBinary(normalized)}`;
};

export const defaultSignalOutput = (id = "out-0"): SignalOutputConfig => ({
  id,
  width: 1,
  value: [false],
});

export const isLogicGate = (type: ComponentType) => ["AND", "OR", "NAND", "NOR", "NOT"].includes(type);

export const getNodeWidth = (node: CircuitNode) => Math.max(1, node.config?.width ?? 1);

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
  }
};

export const getPort = (node: CircuitNode, portId: string) => getPortsForNode(node).find((port) => port.id === portId);

export const inputCountForGate = (type: ComponentType) => getPortsForNode({ id: "", type, position: { x: 0, y: 0 } }).filter((port) => port.direction === "input").length;

export const outputCountForGate = (node: CircuitNode) => getPortsForNode(node).filter((port) => port.direction === "output").length;
