import {
  BitVector,
  CircuitNode,
  CircuitWire,
  ClockMemory,
  GateDelayUpdate,
  LogicBit,
  LogicInputVector,
  LogicVector,
  NodeValues,
  SequentialState,
  SimulationOptions,
  SimulationResult,
  formatBitVector,
  getBusDriverCount,
  getNodeWidth,
  getPort,
  getPortsForNode,
  getSignalOutputs,
  isLogicGate,
  normalizeLogicVector,
  vectorOf,
  xVectorOf,
  zVectorOf,
} from "./types";

const readPortIndex = (portId: string) => Number(portId.split("-")[1] ?? 0);
const firstBit = (value: LogicVector | undefined) => value?.[0] ?? "0";
const isOne = (value: LogicVector | undefined) => firstBit(value) === "1";
const isBinaryBit = (bit: LogicBit) => bit === "0" || bit === "1";
const isBinaryVector = (value: LogicVector | undefined) => Boolean(value?.every(isBinaryBit));
const sameVector = (a: LogicVector | undefined, b: LogicVector | undefined) => formatBitVector(a) === formatBitVector(b);

const bitVectorToUnsigned = (value: LogicInputVector | undefined, width: number) => {
  return normalizeLogicVector(value, width).reduce((acc, bit) => (acc << 1n) + (bit === "1" ? 1n : 0n), 0n);
};

const unsignedToBitVector = (value: bigint, width: number) => {
  const safeWidth = Math.max(1, width);
  const mask = (1n << BigInt(safeWidth)) - 1n;
  const normalized = value & mask;
  return Array.from({ length: safeWidth }, (_, index): LogicBit => {
    const shift = BigInt(safeWidth - index - 1);
    return ((normalized >> shift) & 1n) === 1n ? "1" : "0";
  });
};

const bitVectorToSigned = (value: LogicInputVector | undefined, width: number) => {
  const unsigned = bitVectorToUnsigned(value, width);
  const sign = 1n << BigInt(width - 1);
  return unsigned >= sign ? unsigned - (1n << BigInt(width)) : unsigned;
};

const vectorFlags = (value: LogicVector) => ({
  z: boolBit(value.every((bit) => bit === "0")),
  n: [value[0] ?? "0"],
});

const shiftAmount = (value: LogicVector | undefined) => Number(bitVectorToUnsigned(value, value?.length ?? 1));
const boolBit = (value: boolean): LogicVector => [value ? "1" : "0"];

const unknownOutputs = (ports: ReturnType<typeof getPortsForNode>, primaryWidth: number) => {
  const outputs: Record<string, LogicVector> = {};
  ports
    .filter((port) => port.direction === "output")
    .forEach((port) => {
      outputs[port.id] = xVectorOf(port.id === "out-0" ? primaryWidth : port.width);
    });
  return outputs;
};

const evaluateGate = (type: CircuitNode["type"], inputs: LogicVector[]): LogicVector => {
  if (!inputs.every(isBinaryVector)) return ["X"] as LogicVector;
  const a = firstBit(inputs[0]) === "1";
  const b = firstBit(inputs[1]) === "1";

  switch (type) {
    case "AND":
      return boolBit(a && b);
    case "OR":
      return boolBit(a || b);
    case "XOR":
      return boolBit(a !== b);
    case "XNOR":
      return boolBit(a === b);
    case "NAND":
      return boolBit(!(a && b));
    case "NOR":
      return boolBit(!(a || b));
    case "NOT":
      return boolBit(!a);
    default:
      return ["0"];
  }
};

const evaluateArithmeticNode = (node: CircuitNode, inputs: Record<string, LogicVector>): Record<string, LogicVector> => {
  const width = getNodeWidth(node);
  const ports = getPortsForNode(node);
  const a = normalizeLogicVector(inputs["in-0"], width);
  const b = normalizeLogicVector(inputs["in-1"], width);
  const allInputs = ports.filter((port) => port.direction === "input").map((port) => normalizeLogicVector(inputs[port.id], port.width));
  if (!allInputs.every(isBinaryVector)) return unknownOutputs(ports, width);

  const max = 1n << BigInt(width);
  const signMask = 1n << BigInt(width - 1);
  const aUnsigned = bitVectorToUnsigned(a, width);
  const bUnsigned = bitVectorToUnsigned(b, width);
  const aSign = (aUnsigned & signMask) !== 0n;
  const bSign = (bUnsigned & signMask) !== 0n;

  const withResultFlags = (result: LogicVector) => ({
    "out-0": result,
    ...vectorFlags(result),
  });

  switch (node.type) {
    case "ADDER": {
      const carryIn = isOne(inputs.cin) ? 1n : 0n;
      const raw = aUnsigned + bUnsigned + carryIn;
      const result = unsignedToBitVector(raw, width);
      const resultSign = firstBit(result) === "1";
      return {
        ...withResultFlags(result),
        cout: boolBit(raw >= max),
        v: boolBit(aSign === bSign && resultSign !== aSign),
      };
    }
    case "SUBTRACTOR": {
      const borrowIn = isOne(inputs.bin) ? 1n : 0n;
      const subtrahend = bUnsigned + borrowIn;
      const raw = aUnsigned - subtrahend;
      const result = unsignedToBitVector(raw, width);
      const resultSign = firstBit(result) === "1";
      return {
        ...withResultFlags(result),
        bout: boolBit(aUnsigned < subtrahend),
        v: boolBit(aSign !== bSign && resultSign !== aSign),
      };
    }
    case "NEGATOR": {
      const raw = -aUnsigned;
      const result = unsignedToBitVector(raw, width);
      return {
        ...withResultFlags(result),
        v: boolBit(aUnsigned === signMask),
      };
    }
    case "BITWISE_NOT": {
      return withResultFlags(a.map((bit) => (bit === "1" ? "0" : "1")));
    }
    case "BITWISE_AND":
    case "BITWISE_OR":
    case "BITWISE_XOR":
    case "BITWISE_XNOR": {
      const result = a.map((bit, index): LogicBit => {
        const other = b[index] ?? "0";
        if (node.type === "BITWISE_AND") return bit === "1" && other === "1" ? "1" : "0";
        if (node.type === "BITWISE_OR") return bit === "1" || other === "1" ? "1" : "0";
        if (node.type === "BITWISE_XOR") return bit !== other ? "1" : "0";
        return bit === other ? "1" : "0";
      });
      return withResultFlags(result);
    }
    case "SHIFTER": {
      const amount = shiftAmount(inputs.shift);
      const mode = node.config?.shiftMode ?? "LSL";
      const effective = width === 0 ? 0 : amount % width;
      let result = vectorOf(width);
      let carry = false;

      if (mode === "LSL") {
        carry = amount > 0 && amount <= width ? a[amount - 1] === "1" : false;
        result = amount >= width ? vectorOf(width) : [...a.slice(amount), ...vectorOf(amount)];
      } else if (mode === "LSR") {
        carry = amount > 0 && amount <= width ? a[width - amount] === "1" : false;
        result = amount >= width ? vectorOf(width) : [...vectorOf(amount), ...a.slice(0, width - amount)];
      } else if (mode === "ASR") {
        const sign = a[0] ?? "0";
        carry = amount > 0 && amount <= width ? a[width - amount] === "1" : false;
        result = amount >= width ? vectorOf(width, sign) : [...vectorOf(amount, sign), ...a.slice(0, width - amount)];
      } else if (mode === "ROL") {
        carry = effective > 0 ? a[effective - 1] === "1" : false;
        result = effective === 0 ? a : [...a.slice(effective), ...a.slice(0, effective)];
      } else {
        carry = effective > 0 ? a[width - effective] === "1" : false;
        result = effective === 0 ? a : [...a.slice(width - effective), ...a.slice(0, width - effective)];
      }

      return {
        ...withResultFlags(normalizeLogicVector(result, width)),
        cout: boolBit(carry),
      };
    }
    case "COMPARATOR": {
      const eq = aUnsigned === bUnsigned;
      return {
        eq: boolBit(eq),
        ltu: boolBit(aUnsigned < bUnsigned),
        gtu: boolBit(aUnsigned > bUnsigned),
        lts: boolBit(bitVectorToSigned(a, width) < bitVectorToSigned(b, width)),
        gts: boolBit(bitVectorToSigned(a, width) > bitVectorToSigned(b, width)),
      };
    }
    default:
      return {};
  }
};

const resolveBusBit = (drivers: LogicBit[]): LogicBit => {
  const active = drivers.filter((bit) => bit !== "Z");
  if (active.length === 0) return "Z";
  if (active.includes("X")) return "X";
  const hasZero = active.includes("0");
  const hasOne = active.includes("1");
  if (hasZero && hasOne) return "X";
  return hasOne ? "1" : "0";
};

const resolveBus = (node: CircuitNode, inputs: Record<string, LogicVector>) => {
  const width = getNodeWidth(node);
  const driverCount = getBusDriverCount(node);
  const drivers = Array.from({ length: driverCount }, (_, index) => normalizeLogicVector(inputs[`d-${index}`], width));
  return Array.from({ length: width }, (_, bitIndex) => resolveBusBit(drivers.map((driver) => driver[bitIndex] ?? "Z")));
};

const busConflictBits = (node: CircuitNode, inputs: Record<string, LogicVector>) => {
  const width = getNodeWidth(node);
  const driverCount = getBusDriverCount(node);
  const drivers = Array.from({ length: driverCount }, (_, index) => normalizeLogicVector(inputs[`d-${index}`], width));
  return Array.from({ length: width }, (_, bitIndex) => {
    const active = drivers.map((driver) => driver[bitIndex] ?? "Z").filter((bit) => bit !== "Z");
    return active.includes("X") || (active.includes("0") && active.includes("1")) ? bitIndex : -1;
  }).filter((index) => index >= 0);
};

const clockValueAt = (periodMs: number, nowMs: number) => {
  const safePeriod = Math.max(100, periodMs || 1000);
  return Math.floor(nowMs / (safePeriod / 2)) % 2 === 1;
};

const controlledClockValue = (node: CircuitNode, options: Required<Pick<SimulationOptions, "nowMs">> & SimulationOptions) => {
  const periodMs = Math.max(100, node.config?.periodMs ?? 1000);
  const pulse = options.clockPulses?.[node.id];

  if (pulse) {
    const elapsed = options.nowMs - pulse.startMs;
    const pulsePeriod = Math.max(100, pulse.periodMs || periodMs);
    if (elapsed >= 0 && elapsed < pulsePeriod) {
      return elapsed >= pulsePeriod / 2;
    }
  }

  if (node.config?.clockPaused) return Boolean(node.config.clockHoldValue);
  return clockValueAt(periodMs, options.nowMs);
};

const makeEmptyNodeValues = (nodes: CircuitNode[]): NodeValues => {
  const nodeValues: NodeValues = {};

  nodes.forEach((node) => {
    nodeValues[node.id] = { inputs: {}, outputs: {} };
    getPortsForNode(node).forEach((port) => {
      const target = port.direction === "input" ? nodeValues[node.id].inputs : nodeValues[node.id].outputs;
      target[port.id] = vectorOf(port.width);
    });
    if (node.type === "BUS") {
      nodeValues[node.id].outputs["out-0"] = zVectorOf(getNodeWidth(node));
    }
  });

  return nodeValues;
};

const sourceWireValue = (wire: CircuitWire, nodeValues: NodeValues) => {
  const fullSourceValue = nodeValues[wire.fromNodeId]?.outputs[wire.fromPortId];
  return wire.bitIndex === undefined
    ? normalizeLogicVector(fullSourceValue, wire.width)
    : [normalizeLogicVector(fullSourceValue, Math.max(wire.bitIndex + 1, fullSourceValue?.length ?? 1))[wire.bitIndex] ?? "0"];
};

const applyIncomingWires = (
  nodeId: string,
  incoming: Map<string, CircuitWire[]>,
  nodeValues: NodeValues,
  wireValues: Record<string, LogicVector>,
) => {
  incoming.get(nodeId)?.forEach((wire) => {
    const value = sourceWireValue(wire, nodeValues);
    nodeValues[nodeId].inputs[wire.toPortId] = value;
    wireValues[wire.id] = value;
  });
};

const evaluateNode = (
  node: CircuitNode,
  nodeValues: NodeValues,
  options: Required<Pick<SimulationOptions, "nowMs">> & SimulationOptions,
  nextSequentialState: Record<string, LogicVector>,
  clockValues: ClockMemory,
  gateDelayUpdates: GateDelayUpdate[],
) => {
  if (node.type === "SIGNAL") {
    getSignalOutputs(node).forEach((output, index) => {
      nodeValues[node.id].outputs[output.id || `out-${index}`] = normalizeLogicVector(output.value, output.width);
    });
    return;
  }

  if (node.type === "CLOCK") {
    const value = controlledClockValue(node, options);
    clockValues[node.id] = value;
    nodeValues[node.id].outputs["out-0"] = boolBit(value);
    return;
  }

  if (node.type === "DFF" || node.type === "REGISTER") {
    const width = getNodeWidth(node);
    const currentState = normalizeLogicVector(options.sequentialState?.[node.id] ?? node.config?.state, width);
    const previousClock = options.previousClockValues?.[node.id] ?? false;
    const currentClock = isOne(nodeValues[node.id].inputs.clk);
    const sampled = normalizeLogicVector(nodeValues[node.id].inputs["in-0"], width);
    const nextState = !previousClock && currentClock ? sampled : currentState;
    nextSequentialState[node.id] = nextState;
    nodeValues[node.id].outputs["out-0"] = nextState;
    clockValues[node.id] = currentClock;
    return;
  }

  if (node.type === "TRI_BUFFER") {
    const width = getNodeWidth(node);
    const en = firstBit(nodeValues[node.id].inputs.en);
    if (en === "1") nodeValues[node.id].outputs["out-0"] = normalizeLogicVector(nodeValues[node.id].inputs["in-0"], width);
    else if (en === "0") nodeValues[node.id].outputs["out-0"] = zVectorOf(width);
    else nodeValues[node.id].outputs["out-0"] = xVectorOf(width);
    return;
  }

  if (node.type === "BUS") {
    nodeValues[node.id].outputs["out-0"] = resolveBus(node, nodeValues[node.id].inputs);
    return;
  }

  if (node.type === "POINT") {
    const width = getNodeWidth(node);
    nodeValues[node.id].outputs["out-0"] = normalizeLogicVector(nodeValues[node.id].inputs["in-0"], width);
    return;
  }

  const arithmeticOutputs = evaluateArithmeticNode(node, nodeValues[node.id].inputs);
  if (Object.keys(arithmeticOutputs).length > 0) {
    Object.entries(arithmeticOutputs).forEach(([portId, value]) => {
      nodeValues[node.id].outputs[portId] = value;
    });
    return;
  }

  const inputs = getPortsForNode(node)
    .filter((port) => port.direction === "input")
    .map((port) => normalizeLogicVector(nodeValues[node.id].inputs[port.id], port.width));
  const idealOutput = evaluateGate(node.type, inputs);

  if (options.gateDelayEnabled && isLogicGate(node.type)) {
    const delayedOutput = normalizeLogicVector(options.delayedOutputs?.[node.id]?.["out-0"] ?? nodeValues[node.id].outputs["out-0"], idealOutput.length);
    nodeValues[node.id].outputs["out-0"] = delayedOutput;
    if (!sameVector(idealOutput, delayedOutput)) {
      gateDelayUpdates.push({ nodeId: node.id, portId: "out-0", value: idealOutput });
    }
    return;
  }

  nodeValues[node.id].outputs["out-0"] = idealOutput;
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
  const wireValues: Record<string, LogicVector> = {};
  const nextSequentialState: Record<string, LogicVector> = {};
  const clockValues: ClockMemory = {};
  const gateDelayUpdates: GateDelayUpdate[] = [];
  const evaluationOrder = order.length === nodes.length ? order : nodes.map((node) => node.id);
  const passes = allowCycles && order.length !== nodes.length ? 8 : 1;

  for (let pass = 0; pass < passes; pass += 1) {
    let changed = false;
    evaluationOrder.forEach((nodeId) => {
      const node = nodeMap.get(nodeId);
      if (!node) return;
      applyIncomingWires(nodeId, incoming, nodeValues, wireValues);
      const before = { ...nodeValues[nodeId].outputs };
      evaluateNode(node, nodeValues, { ...options, nowMs }, nextSequentialState, clockValues, gateDelayUpdates);
      Object.entries(nodeValues[nodeId].outputs).forEach(([portId, value]) => {
        if (!sameVector(before[portId], value)) changed = true;
      });
    });
    if (!changed) break;
  }

  wires.forEach((wire) => {
    if (!wireValues[wire.id]) wireValues[wire.id] = sourceWireValue(wire, nodeValues);
  });

  nodes.forEach((node) => {
    if (node.type === "DFF" || node.type === "REGISTER") {
      nextSequentialState[node.id] = normalizeLogicVector(
        nextSequentialState[node.id] ?? options.sequentialState?.[node.id] ?? node.config?.state,
        getNodeWidth(node),
      );
    }
  });

  const conflictBits: Record<string, number[]> = {};
  const conflictNodeIds = nodes
    .filter((node) => {
      if (node.type !== "BUS") return false;
      const bits = busConflictBits(node, nodeValues[node.id].inputs);
      if (bits.length === 0) return false;
      conflictBits[node.id] = bits;
      return true;
    })
    .map((node) => node.id);
  const conflictNodeSet = new Set(conflictNodeIds);
  const conflictWireIds = wires.filter((wire) => conflictNodeSet.has(wire.toNodeId) || conflictNodeSet.has(wire.fromNodeId)).map((wire) => wire.id);

  return {
    nodeValues,
    wireValues,
    errors: {
      cycleNodeIds,
      cycleWireIds,
      conflictNodeIds,
      conflictWireIds,
      conflictBits,
      message:
        cycleNodeIds.length > 0
          ? "存在循环依赖"
          : conflictNodeIds.length > 0
            ? "存在总线冲突"
            : undefined,
    },
    nextSequentialState,
    clockValues,
    gateDelayUpdates,
  };
}

export const getPortIndex = readPortIndex;
export const getNodePort = getPort;
export type { BitVector, LogicVector };
