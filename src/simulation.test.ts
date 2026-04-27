import { describe, expect, it } from "vitest";
import { simulateCircuit } from "./simulation";
import { CircuitNode, CircuitWire, GateType } from "./types";

const signal = (outputs: boolean[]): CircuitNode => ({
  id: "sig",
  type: "SIGNAL",
  position: { x: 0, y: 0 },
  config: { outputs },
});

const gate = (type: GateType): CircuitNode => ({
  id: "gate",
  type,
  position: { x: 100, y: 0 },
});

const twoInputWires: CircuitWire[] = [
  { id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "gate", toPortId: "in-0" },
  { id: "b", fromNodeId: "sig", fromPortId: "out-1", toNodeId: "gate", toPortId: "in-1" },
];

describe("simulateCircuit", () => {
  it.each([
    ["AND", [true, true], true],
    ["AND", [true, false], false],
    ["OR", [false, true], true],
    ["OR", [false, false], false],
    ["NAND", [true, true], false],
    ["NAND", [true, false], true],
    ["NOR", [false, false], true],
    ["NOR", [true, false], false],
  ] as [GateType, boolean[], boolean][])("evaluates %s", (type, outputs, expected) => {
    const result = simulateCircuit([signal(outputs), gate(type)], twoInputWires);
    expect(result.nodeValues.gate.outputs["out-0"]).toBe(expected);
  });

  it("evaluates NOT", () => {
    const result = simulateCircuit(
      [signal([false]), gate("NOT")],
      [{ id: "a", fromNodeId: "sig", fromPortId: "out-0", toNodeId: "gate", toPortId: "in-0" }],
    );
    expect(result.nodeValues.gate.outputs["out-0"]).toBe(true);
  });

  it("detects cycles", () => {
    const first: CircuitNode = { id: "a", type: "NOT", position: { x: 0, y: 0 } };
    const second: CircuitNode = { id: "b", type: "NOT", position: { x: 100, y: 0 } };
    const result = simulateCircuit(
      [first, second],
      [
        { id: "ab", fromNodeId: "a", fromPortId: "out-0", toNodeId: "b", toPortId: "in-0" },
        { id: "ba", fromNodeId: "b", fromPortId: "out-0", toNodeId: "a", toPortId: "in-0" },
      ],
    );

    expect(result.errors.message).toBe("存在循环依赖");
    expect(result.errors.cycleNodeIds).toEqual(["a", "b"]);
  });
});
