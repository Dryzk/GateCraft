import { describe, expect, it } from "vitest";
import { canConnect } from "./connectionRules";

describe("canConnect", () => {
  it("allows output ports to connect to open input ports", () => {
    expect(canConnect({ source: "a", sourceHandle: "out-0", target: "b", targetHandle: "in-0" }, [])).toBe(true);
  });

  it("rejects non output-to-input connections", () => {
    expect(canConnect({ source: "a", sourceHandle: "in-0", target: "b", targetHandle: "in-0" }, [])).toBe(false);
    expect(canConnect({ source: "a", sourceHandle: "out-0", target: "b", targetHandle: "out-0" }, [])).toBe(false);
  });

  it("rejects self connections", () => {
    expect(canConnect({ source: "a", sourceHandle: "out-0", target: "a", targetHandle: "in-0" }, [])).toBe(false);
  });

  it("rejects a second wire into the same input port", () => {
    expect(
      canConnect(
        { source: "c", sourceHandle: "out-0", target: "b", targetHandle: "in-0" },
        [{ id: "wire-1", source: "a", sourceHandle: "out-0", target: "b", targetHandle: "in-0" }],
      ),
    ).toBe(false);
  });
});
