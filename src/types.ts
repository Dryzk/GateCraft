export type GateType = "AND" | "OR" | "NAND" | "NOR" | "NOT" | "SIGNAL";

export type CircuitNode = {
  id: string;
  type: GateType;
  position: { x: number; y: number };
  config?: {
    outputs?: boolean[];
  };
};

export type CircuitWire = {
  id: string;
  fromNodeId: string;
  fromPortId: string;
  toNodeId: string;
  toPortId: string;
};

export type PortValues = Record<string, boolean>;

export type NodeValues = Record<
  string,
  {
    inputs: PortValues;
    outputs: PortValues;
  }
>;

export type SimulationResult = {
  nodeValues: NodeValues;
  wireValues: Record<string, boolean>;
  errors: {
    cycleNodeIds: string[];
    cycleWireIds: string[];
    message?: string;
  };
};

export const gateLabels: Record<GateType, string> = {
  SIGNAL: "Signal",
  AND: "AND",
  OR: "OR",
  NAND: "NAND",
  NOR: "NOR",
  NOT: "NOT",
};

export const inputCountForGate = (type: GateType) => {
  if (type === "SIGNAL") return 0;
  if (type === "NOT") return 1;
  return 2;
};

export const outputCountForGate = (node: CircuitNode) => {
  if (node.type === "SIGNAL") return node.config?.outputs?.length ?? 1;
  return 1;
};
