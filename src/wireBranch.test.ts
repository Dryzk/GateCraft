import { describe, expect, it } from "vitest";
import { getPendingPortCompatibility } from "./wireBranch";
import { CircuitNode } from "./types";

const nodes: CircuitNode[] = [
  { id: "reg", type: "REGISTER", position: { x: 0, y: 0 }, config: { width: 8, state: [] } },
  { id: "and", type: "AND", position: { x: 100, y: 0 } },
];

const edge = {
  id: "bus",
  source: "sig",
  sourceHandle: "out-0",
  target: "reg",
  targetHandle: "in-0",
  data: { width: 8 },
};

describe("getPendingInputCompatibility", () => {
  it("marks same-width branch targets as compatible", () => {
    expect(getPendingPortCompatibility({ edge }, nodes, [], "reg", "in-0")).toBe("compatible");
  });

  it("marks bit branches as compatible with 1-bit inputs", () => {
    expect(getPendingPortCompatibility({ edge, bitIndex: 3 }, nodes, [], "and", "in-0")).toBe("compatible");
  });

  it("marks output ports as wrong direction", () => {
    expect(getPendingPortCompatibility({ edge, bitIndex: 3 }, nodes, [], "and", "out-0")).toBe("wrong-direction");
  });

  it("blocks width mismatches and occupied inputs", () => {
    expect(getPendingPortCompatibility({ edge }, nodes, [], "and", "in-0")).toBe("blocked");
    expect(
      getPendingPortCompatibility(
        { edge, bitIndex: 3 },
        nodes,
        [{ id: "taken", source: "x", sourceHandle: "out-0", target: "and", targetHandle: "in-0" }],
        "and",
        "in-0",
      ),
    ).toBe("blocked");
  });
});
