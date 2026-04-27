import { describe, expect, it } from "vitest";
import { simulateCircuit } from "./simulation";
import { CircuitNode, CircuitWire, ComponentType, LogicVector } from "./types";

const lv = (text: string) => text.split("") as LogicVector;

const signal = (outputs: boolean[][]): CircuitNode => ({
  id: "sig",
  type: "SIGNAL",
  position: { x: 0, y: 0 },
  config: {
    outputs: outputs.map((value, index) => ({ id: `out-${index}`, width: value.length, value })),
  },
});

const gate = (type: ComponentType): CircuitNode => ({
  id: "gate",
  type,
  position: { x: 100, y: 0 },
});

const unit = (type: ComponentType, width = 4, config: CircuitNode["config"] = {}): CircuitNode => ({
  id: "unit",
  type,
  position: { x: 100, y: 0 },
  config: { width, ...config },
});

const twoInputWires: CircuitWire[] = [
  { id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "gate", toPortId: "in-0", width: 1 },
  { id: "b", fromNodeId: "sig", fromPortId: "out-1", toNodeId: "gate", toPortId: "in-1", width: 1 },
];

const busWires = (ports: string[]): CircuitWire[] =>
  ports.map((port, index) => ({ id: port, fromNodeId: "sig", fromPortId: `out-${index}`, toNodeId: "unit", toPortId: port, width: port === "cin" || port === "bin" ? 1 : 4 }));

const tri = (id: string, width = 4): CircuitNode => ({
  id,
  type: "TRI_BUFFER",
  position: { x: 0, y: 0 },
  config: { width },
});

const bus = (width = 4, driverCount = 2): CircuitNode => ({
  id: "bus",
  type: "BUS",
  position: { x: 0, y: 0 },
  config: { width, driverCount },
});

describe("simulateCircuit", () => {
  it.each([
    ["AND", [[true], [true]], true],
    ["AND", [[true], [false]], false],
    ["OR", [[false], [true]], true],
    ["OR", [[false], [false]], false],
    ["XOR", [[true], [false]], true],
    ["XOR", [[true], [true]], false],
    ["XNOR", [[true], [true]], true],
    ["XNOR", [[true], [false]], false],
    ["NAND", [[true], [true]], false],
    ["NAND", [[true], [false]], true],
    ["NOR", [[false], [false]], true],
    ["NOR", [[true], [false]], false],
  ] as [ComponentType, boolean[][], boolean][])("evaluates %s", (type, outputs, expected) => {
    const result = simulateCircuit([signal(outputs), gate(type)], twoInputWires, { nowMs: 0 });
    expect(result.nodeValues.gate.outputs["out-0"]).toEqual([expected ? "1" : "0"]);
  });

  it("evaluates NOT", () => {
    const result = simulateCircuit(
      [signal([[false]]), gate("NOT")],
      [{ id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "gate", toPortId: "in-0", width: 1 }],
      { nowMs: 0 },
    );
    expect(result.nodeValues.gate.outputs["out-0"]).toEqual(["1"]);
  });

  it("propagates multi-bit Signal values through a wire", () => {
    const reg: CircuitNode = { id: "reg", type: "REGISTER", position: { x: 100, y: 0 }, config: { width: 4, state: [false, false, false, false] } };
    const result = simulateCircuit(
      [signal([[true, false, true, true]]), reg],
      [{ id: "bus", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "reg", toPortId: "in-0", width: 4 }],
      { nowMs: 0 },
    );
    expect(result.nodeValues.reg.inputs["in-0"]).toEqual(lv("1011"));
  });

  it("passes one-bit and multi-bit values through POINT", () => {
    const point1: CircuitNode = { id: "point", type: "POINT", position: { x: 50, y: 0 }, config: { width: 1 } };
    const notGate: CircuitNode = { id: "not", type: "NOT", position: { x: 100, y: 0 } };
    const oneBit = simulateCircuit(
      [signal([[true]]), point1, notGate],
      [
        { id: "to-point", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "point", toPortId: "in-0", width: 1 },
        { id: "to-not", fromNodeId: "point", fromPortId: "out-0", toNodeId: "not", toPortId: "in-0", width: 1 },
      ],
      { nowMs: 0 },
    );
    expect(oneBit.nodeValues.point.outputs["out-0"]).toEqual(["1"]);
    expect(oneBit.nodeValues.not.inputs["in-0"]).toEqual(["1"]);

    const point4: CircuitNode = { id: "point", type: "POINT", position: { x: 50, y: 0 }, config: { width: 4 } };
    const reg: CircuitNode = { id: "reg", type: "REGISTER", position: { x: 100, y: 0 }, config: { width: 4, state: lv("0000") } };
    const multiBit = simulateCircuit(
      [signal([[true, false, true, true]]), point4, reg],
      [
        { id: "to-point", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "point", toPortId: "in-0", width: 4 },
        { id: "to-reg", fromNodeId: "point", fromPortId: "out-0", toNodeId: "reg", toPortId: "in-0", width: 4 },
      ],
      { nowMs: 0 },
    );
    expect(multiBit.nodeValues.point.outputs["out-0"]).toEqual(lv("1011"));
    expect(multiBit.nodeValues.reg.inputs["in-0"]).toEqual(lv("1011"));
  });

  it("passes Z and X through POINT", () => {
    const source: CircuitNode = { id: "sig", type: "SIGNAL", position: { x: 0, y: 0 }, config: { outputs: [{ id: "out-0", width: 4, value: lv("10ZX") }] } };
    const point: CircuitNode = { id: "point", type: "POINT", position: { x: 50, y: 0 }, config: { width: 4 } };
    const result = simulateCircuit(
      [source, point],
      [{ id: "to-point", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "point", toPortId: "in-0", width: 4 }],
      { nowMs: 0 },
    );
    expect(result.nodeValues.point.outputs["out-0"]).toEqual(lv("10ZX"));
  });

  it("extracts one bit with a derived wire", () => {
    const notGate: CircuitNode = { id: "not", type: "NOT", position: { x: 100, y: 0 } };
    const result = simulateCircuit(
      [signal([[false, false, true, false]]), notGate],
      [{ id: "bit", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "not", toPortId: "in-0", width: 1, bitIndex: 2 }],
      { nowMs: 0 },
    );
    expect(result.nodeValues.not.inputs["in-0"]).toEqual(["1"]);
  });

  it("toggles clock every half period", () => {
    const clock: CircuitNode = { id: "clk", type: "CLOCK", position: { x: 0, y: 0 }, config: { periodMs: 1000 } };
    expect(simulateCircuit([clock], [], { nowMs: 0 }).nodeValues.clk.outputs["out-0"]).toEqual(["0"]);
    expect(simulateCircuit([clock], [], { nowMs: 500 }).nodeValues.clk.outputs["out-0"]).toEqual(["1"]);
  });

  it("freezes a paused clock at its held value", () => {
    const lowClock: CircuitNode = { id: "clk", type: "CLOCK", position: { x: 0, y: 0 }, config: { periodMs: 1000, clockPaused: true, clockHoldValue: false } };
    const highClock: CircuitNode = { id: "clk", type: "CLOCK", position: { x: 0, y: 0 }, config: { periodMs: 1000, clockPaused: true, clockHoldValue: true } };
    expect(simulateCircuit([lowClock], [], { nowMs: 500 }).nodeValues.clk.outputs["out-0"]).toEqual(["0"]);
    expect(simulateCircuit([highClock], [], { nowMs: 0 }).nodeValues.clk.outputs["out-0"]).toEqual(["1"]);
  });

  it("manual clock pulse creates a rising edge while paused", () => {
    const clk: CircuitNode = {
      id: "clk",
      type: "CLOCK",
      position: { x: 0, y: 0 },
      config: { periodMs: 1000, clockPaused: true, clockHoldValue: false },
    };
    expect(
      simulateCircuit([clk], [], {
        nowMs: 100,
        clockPulses: { clk: { startMs: 0, periodMs: 1000 } },
      }).nodeValues.clk.outputs["out-0"],
    ).toEqual(["0"]);
    expect(
      simulateCircuit([clk], [], {
        nowMs: 600,
        clockPulses: { clk: { startMs: 0, periodMs: 1000 } },
      }).nodeValues.clk.outputs["out-0"],
    ).toEqual(["1"]);
    expect(
      simulateCircuit([clk], [], {
        nowMs: 1200,
        clockPulses: { clk: { startMs: 0, periodMs: 1000 } },
      }).nodeValues.clk.outputs["out-0"],
    ).toEqual(["0"]);
  });

  it("samples DFF on a rising clock edge", () => {
    const dff: CircuitNode = { id: "dff", type: "DFF", position: { x: 100, y: 0 }, config: { width: 1, state: [false] } };
    const clk: CircuitNode = { id: "clk", type: "CLOCK", position: { x: 0, y: 0 }, config: { periodMs: 1000 } };
    const result = simulateCircuit(
      [signal([[true]]), clk, dff],
      [
        { id: "d", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "dff", toPortId: "in-0", width: 1 },
        { id: "c", fromNodeId: "clk", fromPortId: "out-0", toNodeId: "dff", toPortId: "clk", width: 1 },
      ],
      { nowMs: 500, previousClockValues: { dff: false }, sequentialState: { dff: [false] } },
    );
    expect(result.nextSequentialState.dff).toEqual(["1"]);
    expect(result.nodeValues.dff.outputs["out-0"]).toEqual(["1"]);
  });

  it("samples REGISTER buses on a rising clock edge", () => {
    const reg: CircuitNode = { id: "reg", type: "REGISTER", position: { x: 100, y: 0 }, config: { width: 4, state: [false, false, false, false] } };
    const clk: CircuitNode = { id: "clk", type: "CLOCK", position: { x: 0, y: 0 }, config: { periodMs: 1000 } };
    const result = simulateCircuit(
      [signal([[true, false, true, false]]), clk, reg],
      [
        { id: "d", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "reg", toPortId: "in-0", width: 4 },
        { id: "c", fromNodeId: "clk", fromPortId: "out-0", toNodeId: "reg", toPortId: "clk", width: 1 },
      ],
      { nowMs: 500, previousClockValues: { reg: false }, sequentialState: { reg: [false, false, false, false] } },
    );
    expect(result.nextSequentialState.reg).toEqual(lv("1010"));
  });

  it("detects cycles when gate delay is disabled", () => {
    const first: CircuitNode = { id: "a", type: "NOT", position: { x: 0, y: 0 } };
    const second: CircuitNode = { id: "b", type: "NOT", position: { x: 100, y: 0 } };
    const result = simulateCircuit(
      [first, second],
      [
        { id: "ab", fromNodeId: "a", fromPortId: "out-0", toNodeId: "b", toPortId: "in-0", width: 1 },
        { id: "ba", fromNodeId: "b", fromPortId: "out-0", toNodeId: "a", toPortId: "in-0", width: 1 },
      ],
      { gateDelayEnabled: false, nowMs: 0 },
    );

    expect(result.errors.message).toBe("存在循环依赖");
    expect(result.errors.cycleNodeIds).toEqual(["a", "b"]);
  });

  it("allows cycles when gate delay is enabled", () => {
    const first: CircuitNode = { id: "a", type: "NOT", position: { x: 0, y: 0 } };
    const second: CircuitNode = { id: "b", type: "NOT", position: { x: 100, y: 0 } };
    const result = simulateCircuit(
      [first, second],
      [
        { id: "ab", fromNodeId: "a", fromPortId: "out-0", toNodeId: "b", toPortId: "in-0", width: 1 },
        { id: "ba", fromNodeId: "b", fromPortId: "out-0", toNodeId: "a", toPortId: "in-0", width: 1 },
      ],
      { gateDelayEnabled: true, nowMs: 0 },
    );

    expect(result.errors.message).toBeUndefined();
  });

  it("holds logic gate output until the delayed value is committed", () => {
    const notGate: CircuitNode = { id: "not", type: "NOT", position: { x: 100, y: 0 } };
    const wires: CircuitWire[] = [{ id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "not", toPortId: "in-0", width: 1 }];
    const pending = simulateCircuit([signal([[false]]), notGate], wires, {
      gateDelayEnabled: true,
      gateDelayMs: 200,
      delayedOutputs: { not: { "out-0": ["0"] } },
      nowMs: 0,
    });
    expect(pending.nodeValues.not.outputs["out-0"]).toEqual(["0"]);
    expect(pending.gateDelayUpdates).toEqual([{ nodeId: "not", portId: "out-0", value: ["1"] }]);

    const committed = simulateCircuit([signal([[false]]), notGate], wires, {
      gateDelayEnabled: true,
      gateDelayMs: 200,
      delayedOutputs: { not: { "out-0": ["1"] } },
      nowMs: 250,
    });
    expect(committed.nodeValues.not.outputs["out-0"]).toEqual(["1"]);
    expect(committed.gateDelayUpdates).toEqual([]);
  });

  it("requests the next transition for a delayed NOT self-feedback loop", () => {
    const notGate: CircuitNode = { id: "not", type: "NOT", position: { x: 100, y: 0 } };
    const wires: CircuitWire[] = [{ id: "loop", fromNodeId: "not", fromPortId: "out-0", toNodeId: "not", toPortId: "in-0", width: 1 }];

    const firstTransition = simulateCircuit([notGate], wires, {
      gateDelayEnabled: true,
      delayedOutputs: { not: { "out-0": ["0"] } },
      nowMs: 0,
    });
    expect(firstTransition.nodeValues.not.outputs["out-0"]).toEqual(["0"]);
    expect(firstTransition.gateDelayUpdates).toEqual([{ nodeId: "not", portId: "out-0", value: ["1"] }]);

    const secondTransition = simulateCircuit([notGate], wires, {
      gateDelayEnabled: true,
      delayedOutputs: { not: { "out-0": ["1"] } },
      nowMs: 250,
    });
    expect(secondTransition.nodeValues.not.outputs["out-0"]).toEqual(["1"]);
    expect(secondTransition.gateDelayUpdates).toContainEqual({ nodeId: "not", portId: "out-0", value: ["0"] });
  });

  it("evaluates ADDER flags", () => {
    const result = simulateCircuit(
      [signal([[true, true, true, true], [false, false, false, true], [true]]), unit("ADDER")],
      busWires(["in-0", "in-1", "cin"]),
      { nowMs: 0 },
    );

    expect(result.nodeValues.unit.outputs["out-0"]).toEqual(lv("0001"));
    expect(result.nodeValues.unit.outputs.cout).toEqual(["1"]);
    expect(result.nodeValues.unit.outputs.z).toEqual(["0"]);
    expect(result.nodeValues.unit.outputs.n).toEqual(["0"]);
  });

  it("evaluates ADDER signed overflow", () => {
    const result = simulateCircuit(
      [signal([[false, true, true, true], [false, false, false, true], [false]]), unit("ADDER")],
      busWires(["in-0", "in-1", "cin"]),
      { nowMs: 0 },
    );

    expect(result.nodeValues.unit.outputs["out-0"]).toEqual(lv("1000"));
    expect(result.nodeValues.unit.outputs.v).toEqual(["1"]);
  });

  it("evaluates SUBTRACTOR borrow and overflow", () => {
    const result = simulateCircuit(
      [signal([[false, false, false, false], [false, false, false, true], [false]]), unit("SUBTRACTOR")],
      busWires(["in-0", "in-1", "bin"]),
      { nowMs: 0 },
    );

    expect(result.nodeValues.unit.outputs["out-0"]).toEqual(lv("1111"));
    expect(result.nodeValues.unit.outputs.bout).toEqual(["1"]);
    expect(result.nodeValues.unit.outputs.n).toEqual(["1"]);
  });

  it("evaluates NEGATOR and BITWISE_NOT", () => {
    const negated = simulateCircuit(
      [signal([[false, false, false, true]]), unit("NEGATOR")],
      [{ id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "unit", toPortId: "in-0", width: 4 }],
      { nowMs: 0 },
    );
    expect(negated.nodeValues.unit.outputs["out-0"]).toEqual(lv("1111"));

    const inverted = simulateCircuit(
      [signal([[true, false, true, false]]), unit("BITWISE_NOT")],
      [{ id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "unit", toPortId: "in-0", width: 4 }],
      { nowMs: 0 },
    );
    expect(inverted.nodeValues.unit.outputs["out-0"]).toEqual(lv("0101"));
  });

  it("evaluates bitwise operators", () => {
    const wires = busWires(["in-0", "in-1"]);
    const inputs = [signal([[true, false, true, false], [true, true, false, false]])];

    expect(simulateCircuit([...inputs, unit("BITWISE_AND")], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("1000"));
    expect(simulateCircuit([...inputs, unit("BITWISE_OR")], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("1110"));
    expect(simulateCircuit([...inputs, unit("BITWISE_XOR")], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("0110"));
    expect(simulateCircuit([...inputs, unit("BITWISE_XNOR")], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("1001"));
  });

  it("evaluates SHIFTER modes", () => {
    const wires: CircuitWire[] = [
      { id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "unit", toPortId: "in-0", width: 4 },
      { id: "s", fromNodeId: "sig", fromPortId: "out-1", toNodeId: "unit", toPortId: "shift", width: 2 },
    ];

    expect(simulateCircuit([signal([[true, false, false, true], [false, true]]), unit("SHIFTER", 4, { shiftMode: "LSL" })], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("0010"));
    expect(simulateCircuit([signal([[true, false, false, true], [false, true]]), unit("SHIFTER", 4, { shiftMode: "LSR" })], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("0100"));
    expect(simulateCircuit([signal([[true, false, false, true], [false, true]]), unit("SHIFTER", 4, { shiftMode: "ASR" })], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("1100"));
    expect(simulateCircuit([signal([[true, false, false, true], [false, true]]), unit("SHIFTER", 4, { shiftMode: "ROL" })], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("0011"));
    expect(simulateCircuit([signal([[true, false, false, true], [false, true]]), unit("SHIFTER", 4, { shiftMode: "ROR" })], wires).nodeValues.unit.outputs["out-0"]).toEqual(lv("1100"));
  });

  it("evaluates COMPARATOR signed and unsigned outputs", () => {
    const result = simulateCircuit(
      [signal([[true, true, true, true], [false, false, false, true]]), unit("COMPARATOR")],
      busWires(["in-0", "in-1"]),
      { nowMs: 0 },
    );

    expect(result.nodeValues.unit.outputs.eq).toEqual(["0"]);
    expect(result.nodeValues.unit.outputs.gtu).toEqual(["1"]);
    expect(result.nodeValues.unit.outputs.lts).toEqual(["1"]);
  });

  it("evaluates TRI_BUFFER enabled, disabled, and unknown enable", () => {
    const wires: CircuitWire[] = [
      { id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "tri", toPortId: "in-0", width: 4 },
      { id: "en", fromNodeId: "sig", fromPortId: "out-1", toNodeId: "tri", toPortId: "en", width: 1 },
    ];

    expect(simulateCircuit([signal([[true, false, true, false], [true]]), tri("tri")], wires).nodeValues.tri.outputs["out-0"]).toEqual(lv("1010"));
    expect(simulateCircuit([signal([[true, false, true, false], [false]]), tri("tri")], wires).nodeValues.tri.outputs["out-0"]).toEqual(lv("ZZZZ"));
    const unknownEnable: CircuitNode = {
      id: "sig",
      type: "SIGNAL",
      position: { x: 0, y: 0 },
      config: { outputs: [{ id: "out-0", width: 4, value: lv("1010") }, { id: "out-1", width: 1, value: ["X"] }] },
    };
    expect(simulateCircuit([unknownEnable, tri("tri")], wires).nodeValues.tri.outputs["out-0"]).toEqual(lv("XXXX"));
  });

  it("resolves BUS Z, single driver, same drivers, and conflicts", () => {
    const firstTri = tri("tri-a");
    const secondTri = tri("tri-b");
    const wires: CircuitWire[] = [
      { id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "tri-a", toPortId: "in-0", width: 4 },
      { id: "a-en", fromNodeId: "sig", fromPortId: "out-1", toNodeId: "tri-a", toPortId: "en", width: 1 },
      { id: "b", fromNodeId: "sig", fromPortId: "out-2", toNodeId: "tri-b", toPortId: "in-0", width: 4 },
      { id: "b-en", fromNodeId: "sig", fromPortId: "out-3", toNodeId: "tri-b", toPortId: "en", width: 1 },
      { id: "ta-bus", fromNodeId: "tri-a", fromPortId: "out-0", toNodeId: "bus", toPortId: "d-0", width: 4 },
      { id: "tb-bus", fromNodeId: "tri-b", fromPortId: "out-0", toNodeId: "bus", toPortId: "d-1", width: 4 },
    ];

    expect(simulateCircuit([signal([[true, false, true, false], [false], [false, true, false, true], [false]]), firstTri, secondTri, bus()], wires).nodeValues.bus.outputs["out-0"]).toEqual(lv("ZZZZ"));
    expect(simulateCircuit([signal([[true, false, true, false], [true], [false, true, false, true], [false]]), firstTri, secondTri, bus()], wires).nodeValues.bus.outputs["out-0"]).toEqual(lv("1010"));
    expect(simulateCircuit([signal([[true, false, true, false], [true], [true, false, true, false], [true]]), firstTri, secondTri, bus()], wires).nodeValues.bus.outputs["out-0"]).toEqual(lv("1010"));
    const conflict = simulateCircuit([signal([[true, false, true, false], [true], [false, true, false, true], [true]]), firstTri, secondTri, bus()], wires);
    expect(conflict.nodeValues.bus.outputs["out-0"]).toEqual(lv("XXXX"));
    expect(conflict.errors.conflictNodeIds).toEqual(["bus"]);
    expect(conflict.errors.conflictBits?.bus).toEqual([0, 1, 2, 3]);
  });

  it("resolves BUS conflicts per bit", () => {
    const first: CircuitNode = { id: "a", type: "SIGNAL", position: { x: 0, y: 0 }, config: { outputs: [{ id: "out-0", width: 4, value: lv("10ZZ") }] } };
    const second: CircuitNode = { id: "b", type: "SIGNAL", position: { x: 0, y: 0 }, config: { outputs: [{ id: "out-0", width: 4, value: lv("11ZZ") }] } };
    const result = simulateCircuit(
      [first, second, bus()],
      [
        { id: "a-bus", fromNodeId: "a", fromPortId: "out-0", toNodeId: "bus", toPortId: "d-0", width: 4 },
        { id: "b-bus", fromNodeId: "b", fromPortId: "out-0", toNodeId: "bus", toPortId: "d-1", width: 4 },
      ],
    );

    expect(result.nodeValues.bus.outputs["out-0"]).toEqual(lv("1XZZ"));
    expect(result.errors.conflictBits?.bus).toEqual([1]);
  });

  it("propagates X through ordinary logic", () => {
    const source: CircuitNode = { id: "sig", type: "SIGNAL", position: { x: 0, y: 0 }, config: { outputs: [{ id: "out-0", width: 1, value: ["X"] }] } };
    const result = simulateCircuit(
      [source, gate("NOT")],
      [{ id: "x", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "gate", toPortId: "in-0", width: 1 }],
    );
    expect(result.nodeValues.gate.outputs["out-0"]).toEqual(["X"]);
  });
});
