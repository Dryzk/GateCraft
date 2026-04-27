import { describe, expect, it } from "vitest";
import { checkConnection } from "./connectionRules";
import { CircuitNode } from "./types";

const nodes: CircuitNode[] = [
  { id: "sig", type: "SIGNAL", position: { x: 0, y: 0 }, config: { outputs: [{ id: "out-0", width: 4, value: [true, false, true, false] }] } },
  { id: "reg", type: "REGISTER", position: { x: 100, y: 0 }, config: { width: 4, state: [false, false, false, false] } },
  { id: "gate", type: "AND", position: { x: 200, y: 0 } },
  { id: "not", type: "NOT", position: { x: 300, y: 0 } },
  { id: "tri", type: "TRI_BUFFER", position: { x: 400, y: 0 }, config: { width: 4 } },
  { id: "bus", type: "BUS", position: { x: 500, y: 0 }, config: { width: 4, driverCount: 2 } },
  { id: "point", type: "POINT", position: { x: 600, y: 0 }, config: { width: 4 } },
  { id: "point1", type: "POINT", position: { x: 700, y: 0 }, config: { width: 1 } },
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

  it("allows tri-state drivers into bus inputs and bus output to receivers", () => {
    expect(checkConnection({ source: "tri", sourceHandle: "out-0", target: "bus", targetHandle: "d-0" }, [], nodes)).toEqual({
      ok: true,
      width: 4,
    });
    expect(checkConnection({ source: "bus", sourceHandle: "out-0", target: "reg", targetHandle: "in-0" }, [], nodes)).toEqual({
      ok: true,
      width: 4,
    });
  });

  it("allows POINT as an equal-width pass-through and rejects mismatched widths", () => {
    expect(checkConnection({ source: "sig", sourceHandle: "out-0", target: "point", targetHandle: "in-0" }, [], nodes)).toEqual({
      ok: true,
      width: 4,
    });
    expect(checkConnection({ source: "point", sourceHandle: "out-0", target: "reg", targetHandle: "in-0" }, [], nodes)).toEqual({
      ok: true,
      width: 4,
    });
    expect(checkConnection({ source: "sig", sourceHandle: "out-0", target: "point1", targetHandle: "in-0" }, [], nodes).ok).toBe(false);
  });
});
