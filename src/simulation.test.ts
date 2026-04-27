import { describe, expect, it } from "vitest";
import { simulateCircuit } from "./simulation";
import { CircuitNode, CircuitWire, ComponentType } from "./types";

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

const twoInputWires: CircuitWire[] = [
  { id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "gate", toPortId: "in-0", width: 1 },
  { id: "b", fromNodeId: "sig", fromPortId: "out-1", toNodeId: "gate", toPortId: "in-1", width: 1 },
];

describe("simulateCircuit", () => {
  it.each([
    ["AND", [[true], [true]], true],
    ["AND", [[true], [false]], false],
    ["OR", [[false], [true]], true],
    ["OR", [[false], [false]], false],
    ["NAND", [[true], [true]], false],
    ["NAND", [[true], [false]], true],
    ["NOR", [[false], [false]], true],
    ["NOR", [[true], [false]], false],
  ] as [ComponentType, boolean[][], boolean][])("evaluates %s", (type, outputs, expected) => {
    const result = simulateCircuit([signal(outputs), gate(type)], twoInputWires, { nowMs: 0 });
    expect(result.nodeValues.gate.outputs["out-0"]).toEqual([expected]);
  });

  it("evaluates NOT", () => {
    const result = simulateCircuit(
      [signal([[false]]), gate("NOT")],
      [{ id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "gate", toPortId: "in-0", width: 1 }],
      { nowMs: 0 },
    );
    expect(result.nodeValues.gate.outputs["out-0"]).toEqual([true]);
  });

  it("propagates multi-bit Signal values through a wire", () => {
    const reg: CircuitNode = { id: "reg", type: "REGISTER", position: { x: 100, y: 0 }, config: { width: 4, state: [false, false, false, false] } };
    const result = simulateCircuit(
      [signal([[true, false, true, true]]), reg],
      [{ id: "bus", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "reg", toPortId: "in-0", width: 4 }],
      { nowMs: 0 },
    );
    expect(result.nodeValues.reg.inputs["in-0"]).toEqual([true, false, true, true]);
  });

  it("extracts one bit with a derived wire", () => {
    const notGate: CircuitNode = { id: "not", type: "NOT", position: { x: 100, y: 0 } };
    const result = simulateCircuit(
      [signal([[false, false, true, false]]), notGate],
      [{ id: "bit", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "not", toPortId: "in-0", width: 1, bitIndex: 2 }],
      { nowMs: 0 },
    );
    expect(result.nodeValues.not.inputs["in-0"]).toEqual([true]);
  });

  it("toggles clock every half period", () => {
    const clock: CircuitNode = { id: "clk", type: "CLOCK", position: { x: 0, y: 0 }, config: { periodMs: 1000 } };
    expect(simulateCircuit([clock], [], { nowMs: 0 }).nodeValues.clk.outputs["out-0"]).toEqual([false]);
    expect(simulateCircuit([clock], [], { nowMs: 500 }).nodeValues.clk.outputs["out-0"]).toEqual([true]);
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
    expect(result.nextSequentialState.dff).toEqual([true]);
    expect(result.nodeValues.dff.outputs["out-0"]).toEqual([true]);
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
    expect(result.nextSequentialState.reg).toEqual([true, false, true, false]);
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
});
