import {
  CircuitNode,
  CircuitWire,
  NodeValues,
  SimulationResult,
  inputCountForGate,
  outputCountForGate,
} from "./types";

const readPortIndex = (portId: string) => Number(portId.split("-")[1] ?? 0);

const evaluateGate = (type: CircuitNode["type"], inputs: boolean[]) => {
  const a = inputs[0] ?? false;
  const b = inputs[1] ?? false;

  switch (type) {
    case "AND":
      return a && b;
    case "OR":
      return a || b;
    case "NAND":
      return !(a && b);
    case "NOR":
      return !(a || b);
    case "NOT":
      return !a;
    case "SIGNAL":
      return false;
  }
};

export function simulateCircuit(
  nodes: CircuitNode[],
  wires: CircuitWire[],
): SimulationResult {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const incoming = new Map<string, CircuitWire[]>();
  const outgoing = new Map<string, CircuitWire[]>();
  const indegree = new Map<string, number>();
  const dependents = new Map<string, Set<string>>();

  nodes.forEach((node) => {
    incoming.set(node.id, []);
    outgoing.set(node.id, []);
    indegree.set(node.id, 0);
    dependents.set(node.id, new Set());
  });

  wires.forEach((wire) => {
    if (!nodeMap.has(wire.fromNodeId) || !nodeMap.has(wire.toNodeId)) return;
    incoming.get(wire.toNodeId)?.push(wire);
    outgoing.get(wire.fromNodeId)?.push(wire);
    dependents.get(wire.fromNodeId)?.add(wire.toNodeId);
  });

  dependents.forEach((targets) => {
    targets.forEach((targetId) => {
      indegree.set(targetId, (indegree.get(targetId) ?? 0) + 1);
    });
  });

  const queue = nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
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

  const unresolvedNodeIds = nodes
    .filter((node) => !order.includes(node.id))
    .map((node) => node.id);
  const unresolved = new Set(unresolvedNodeIds);
  const cycleWireIds = wires
    .filter((wire) => unresolved.has(wire.fromNodeId) || unresolved.has(wire.toNodeId))
    .map((wire) => wire.id);

  const nodeValues: NodeValues = {};
  const wireValues: Record<string, boolean> = {};

  nodes.forEach((node) => {
    nodeValues[node.id] = { inputs: {}, outputs: {} };
    for (let i = 0; i < inputCountForGate(node.type); i += 1) {
      nodeValues[node.id].inputs[`in-${i}`] = false;
    }
    for (let i = 0; i < outputCountForGate(node); i += 1) {
      nodeValues[node.id].outputs[`out-${i}`] = false;
    }
  });

  order.forEach((nodeId) => {
    const node = nodeMap.get(nodeId);
    if (!node) return;

    incoming.get(nodeId)?.forEach((wire) => {
      const sourceValue = nodeValues[wire.fromNodeId]?.outputs[wire.fromPortId] ?? false;
      nodeValues[nodeId].inputs[wire.toPortId] = sourceValue;
      wireValues[wire.id] = sourceValue;
    });

    if (node.type === "SIGNAL") {
      const outputs = node.config?.outputs ?? [false];
      outputs.forEach((value, index) => {
        nodeValues[nodeId].outputs[`out-${index}`] = value;
      });
      return;
    }

    const inputs = Array.from({ length: inputCountForGate(node.type) }, (_, index) => {
      return nodeValues[nodeId].inputs[`in-${index}`] ?? false;
    });
    nodeValues[nodeId].outputs["out-0"] = evaluateGate(node.type, inputs);
  });

  wires.forEach((wire) => {
    if (wireValues[wire.id] === undefined) {
      wireValues[wire.id] = nodeValues[wire.fromNodeId]?.outputs[wire.fromPortId] ?? false;
    }
  });

  return {
    nodeValues,
    wireValues,
    errors: {
      cycleNodeIds: unresolvedNodeIds,
      cycleWireIds,
      message: unresolvedNodeIds.length > 0 ? "存在循环依赖" : undefined,
    },
  };
}

export const getPortIndex = readPortIndex;
