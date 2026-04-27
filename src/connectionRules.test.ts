import { describe, expect, it } from "vitest";
import { checkConnection } from "./connectionRules";
import { CircuitNode } from "./types";

const nodes: CircuitNode[] = [
  { id: "sig", type: "SIGNAL", position: { x: 0, y: 0 }, config: { outputs: [{ id: "out-0", width: 4, value: [true, false, true, false] }] } },
  { id: "reg", type: "REGISTER", position: { x: 100, y: 0 }, config: { width: 4, state: [false, false, false, false] } },
  { id: "gate", type: "AND", position: { x: 200, y: 0 } },
  { id: "not", type: "NOT", position: { x: 300, y: 0 } },
];

describe("checkConnection", () => {
  it("allows matching width output-to-input connections", () => {
    expect(checkConnection({ source: "sig", sourceHandle: "out-0", target: "reg", targetHandle: "in-0" }, [], nodes)).toEqual({
      ok: true,
      width: 4,
    });
  });

  it("rejects width mismatches", () => {
    const result = checkConnection({ source: "sig", sourceHandle: "out-0", target: "gate", targetHandle: "in-0" }, [], nodes);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("位宽不匹配");
  });

  it("rejects non output-to-input connections", () => {
    expect(checkConnection({ source: "gate", sourceHandle: "in-0", target: "reg", targetHandle: "in-0" }, [], nodes).ok).toBe(false);
    expect(checkConnection({ source: "reg", sourceHandle: "out-0", target: "sig", targetHandle: "out-0" }, [], nodes).ok).toBe(false);
  });

  it("rejects self feedback when gate delay is disabled", () => {
    expect(checkConnection({ source: "not", sourceHandle: "out-0", target: "not", targetHandle: "in-0" }, [], nodes).ok).toBe(false);
  });

  it("allows self feedback when gate delay is enabled", () => {
    expect(
      checkConnection(
        { source: "not", sourceHandle: "out-0", target: "not", targetHandle: "in-0" },
        [],
        nodes,
        { gateDelayEnabled: true },
      ),
    ).toEqual({ ok: true, width: 1 });
  });

  it("rejects occupied input ports even for self feedback", () => {
    expect(
      checkConnection(
        { source: "not", sourceHandle: "out-0", target: "not", targetHandle: "in-0" },
        [{ id: "wire-1", source: "gate", sourceHandle: "out-0", target: "not", targetHandle: "in-0" }],
        nodes,
        { gateDelayEnabled: true },
      ).ok,
    ).toBe(false);
  });
});
