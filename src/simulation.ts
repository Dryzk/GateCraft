import {
  BitVector,
  CircuitNode,
  CircuitWire,
  ClockMemory,
  NodeValues,
  SequentialState,
  SimulationOptions,
  SimulationResult,
  formatBitVector,
  getNodeWidth,
  getPort,
  getPortsForNode,
  getSignalOutputs,
  normalizeVector,
  vectorOf,
} from "./types";

const readPortIndex = (portId: string) => Number(portId.split("-")[1] ?? 0);
const firstBit = (value: BitVector | undefined) => value?.[0] ?? false;
const sameVector = (a: BitVector | undefined, b: BitVector | undefined) => formatBitVector(a) === formatBitVector(b);

const evaluateGate = (type: CircuitNode["type"], inputs: BitVector[]) => {
  const a = firstBit(inputs[0]);
  const b = firstBit(inputs[1]);

  switch (type) {
    case "AND":
      return [a && b];
    case "OR":
      return [a || b];
    case "NAND":
      return [!(a && b)];
    case "NOR":
      return [!(a || b)];
    case "NOT":
      return [!a];
    default:
      return [false];
  }
};

const clockValueAt = (periodMs: number, nowMs: number) => {
  const safePeriod = Math.max(100, periodMs || 1000);
  return Math.floor(nowMs / (safePeriod / 2)) % 2 === 1;
};

const makeEmptyNodeValues = (nodes: CircuitNode[]): NodeValues => {
  const nodeValues: NodeValues = {};

  nodes.forEach((node) => {
    nodeValues[node.id] = { inputs: {}, outputs: {} };
    getPortsForNode(node).forEach((port) => {
      const target = port.direction === "input" ? nodeValues[node.id].inputs : nodeValues[node.id].outputs;
      target[port.id] = vectorOf(port.width);
    });
  });

  return nodeValues;
};

const applyIncomingWires = (
  nodeId: string,
  incoming: Map<string, CircuitWire[]>,
  nodeValues: NodeValues,
  wireValues: Record<string, BitVector>,
) => {
  incoming.get(nodeId)?.forEach((wire) => {
    const fullSourceValue = nodeValues[wire.fromNodeId]?.outputs[wire.fromPortId];
    const sourceValue =
      wire.bitIndex === undefined
        ? normalizeVector(fullSourceValue, wire.width)
        : [normalizeVector(fullSourceValue, Math.max(wire.bitIndex + 1, fullSourceValue?.length ?? 1))[wire.bitIndex] ?? false];
    nodeValues[nodeId].inputs[wire.toPortId] = sourceValue;
    wireValues[wire.id] = sourceValue;
  });
};

const evaluateNode = (
  node: CircuitNode,
  nodeValues: NodeValues,
  options: Required<Pick<SimulationOptions, "nowMs">> & SimulationOptions,
  nextSequentialState: SequentialState,
  clockValues: ClockMemory,
) => {
  if (node.type === "SIGNAL") {
    getSignalOutputs(node).forEach((output, index) => {
      nodeValues[node.id].outputs[output.id || `out-${index}`] = normalizeVector(output.value, output.width);
    });
    return;
  }

  if (node.type === "CLOCK") {
    const value = clockValueAt(node.config?.periodMs ?? 1000, options.nowMs);
    clockValues[node.id] = value;
    nodeValues[node.id].outputs["out-0"] = [value];
    return;
  }

  if (node.type === "DFF" || node.type === "REGISTER") {
    const width = getNodeWidth(node);
    const currentState = normalizeVector(options.sequentialState?.[node.id] ?? node.config?.state, width);
    const previousClock = options.previousClockValues?.[node.id] ?? false;
    const currentClock = firstBit(nodeValues[node.id].inputs.clk);
    const sampled = normalizeVector(nodeValues[node.id].inputs["in-0"], width);
    const nextState = !previousClock && currentClock ? sampled : currentState;
    nextSequentialState[node.id] = nextState;
    nodeValues[node.id].outputs["out-0"] = nextState;
    clockValues[node.id] = currentClock;
    return;
  }

  const inputs = getPortsForNode(node)
    .filter((port) => port.direction === "input")
    .map((port) => normalizeVector(nodeValues[node.id].inputs[port.id], port.width));
  nodeValues[node.id].outputs["out-0"] = evaluateGate(node.type, inputs);
};

export function simulateCircuit(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  options: SimulationOptions = {},
): SimulationResult {
  const nowMs = options.nowMs ?? Date.now();
  const allowCycles = options.gateDelayEnabled ?? false;
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const incoming = new Map<string, CircuitWire[]>();
  const dependents = new Map<string, Set<string>>();
  const indegree = new Map<string, number>();

  nodes.forEach((node) => {
    incoming.set(node.id, []);
    dependents.set(node.id, new Set());
    indegree.set(node.id, 0);
  });

  wires.forEach((wire) => {
    if (!nodeMap.has(wire.fromNodeId) || !nodeMap.has(wire.toNodeId)) return;
    incoming.get(wire.toNodeId)?.push(wire);
    dependents.get(wire.fromNodeId)?.add(wire.toNodeId);
  });

  dependents.forEach((targets) => {
    targets.forEach((targetId) => indegree.set(targetId, (indegree.get(targetId) ?? 0) + 1));
  });

  const queue = nodes.filter((node) => (indegree.get(node.id) ?? 0) === 0).map((node) => node.id);
  const order: string[] = [];

  while (queue.length > 0) {
    const nodeId = queue.shift()!;
    order.push(nodeId);
    dependents.get(nodeId)?.forEach((targetId) => {
      const next = (indegree.get(targetId) ?? 0) - 1;
      indegree.set(targetId, next);
      if (next === 0) queue.push(targetId);
    });
  }

  const cycleNodeIds = allowCycles ? [] : nodes.filter((node) => !order.includes(node.id)).map((node) => node.id);
  const unresolved = new Set(cycleNodeIds);
  const cycleWireIds = allowCycles
    ? []
    : wires.filter((wire) => unresolved.has(wire.fromNodeId) || unresolved.has(wire.toNodeId)).map((wire) => wire.id);

  const nodeValues = makeEmptyNodeValues(nodes);
  const wireValues: Record<string, BitVector> = {};
  const nextSequentialState: SequentialState = {};
  const clockValues: ClockMemory = {};
  const evaluationOrder = order.length === nodes.length ? order : nodes.map((node) => node.id);
  const passes = allowCycles && order.length !== nodes.length ? 8 : 1;

  for (let pass = 0; pass < passes; pass += 1) {
    let changed = false;
    evaluationOrder.forEach((nodeId) => {
      const node = nodeMap.get(nodeId);
      if (!node) return;
      applyIncomingWires(nodeId, incoming, nodeValues, wireValues);
      const before = { ...nodeValues[nodeId].outputs };
      evaluateNode(node, nodeValues, { ...options, nowMs }, nextSequentialState, clockValues);
      Object.entries(nodeValues[nodeId].outputs).forEach(([portId, value]) => {
        if (!sameVector(before[portId], value)) changed = true;
      });
    });
    if (!changed) break;
  }

  wires.forEach((wire) => {
    if (!wireValues[wire.id]) {
      const sourceValue = nodeValues[wire.fromNodeId]?.outputs[wire.fromPortId];
      wireValues[wire.id] =
        wire.bitIndex === undefined
          ? normalizeVector(sourceValue, wire.width)
          : [normalizeVector(sourceValue, Math.max(wire.bitIndex + 1, sourceValue?.length ?? 1))[wire.bitIndex] ?? false];
    }
  });

  nodes.forEach((node) => {
    if (node.type === "DFF" || node.type === "REGISTER") {
      nextSequentialState[node.id] = normalizeVector(
        nextSequentialState[node.id] ?? options.sequentialState?.[node.id] ?? node.config?.state,
        getNodeWidth(node),
      );
    }
  });

  return {
    nodeValues,
    wireValues,
    errors: {
      cycleNodeIds,
      cycleWireIds,
      message: cycleNodeIds.length > 0 ? "存在循环依赖" : undefined,
    },
    nextSequentialState,
    clockValues,
  };
}

export const getPortIndex = readPortIndex;
export const getNodePort = getPort;
