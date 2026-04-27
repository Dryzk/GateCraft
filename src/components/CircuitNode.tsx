import { Handle, Node, NodeProps, Position } from "@xyflow/react";
import { CircuitNode as CircuitNodeModel, gateLabels, inputCountForGate, outputCountForGate } from "../types";

type CircuitNodeData = CircuitNodeModel & {
  inputValues: Record<string, boolean>;
  outputValues: Record<string, boolean>;
  hasError: boolean;
} & Record<string, unknown>;

type CircuitFlowNode = Node<CircuitNodeData, "circuit">;

const bit = (value: boolean | undefined) => (value ? "1" : "0");

const inputTop = (index: number, count: number) => {
  if (count === 1) return 79;
  return 64 + index * 30;
};

const signalTop = (index: number) => 54 + index * 30;

function GateShape({ type }: { type: CircuitNodeModel["type"] }) {
  if (type === "AND" || type === "NAND") {
    return (
      <svg className="gate-svg" viewBox="0 0 150 92" aria-hidden="true">
        <line x1="0" y1="30" x2="42" y2="30" />
        <line x1="0" y1="60" x2="42" y2="60" />
        <path d="M42 16 H78 A29 29 0 0 1 78 74 H42 Z" />
        <line x1={type === "NAND" ? "111" : "107"} y1="45" x2="150" y2="45" />
        {type === "NAND" ? <circle cx="105" cy="45" r="6" /> : null}
      </svg>
    );
  }

  if (type === "OR" || type === "NOR") {
    return (
      <svg className="gate-svg" viewBox="0 0 150 92" aria-hidden="true">
        <line x1="0" y1="30" x2="42" y2="30" />
        <line x1="0" y1="60" x2="42" y2="60" />
        <path d="M35 16 C58 22 82 28 108 45 C82 62 58 70 35 76 C49 58 49 34 35 16 Z" />
        <line x1={type === "NOR" ? "119" : "111"} y1="45" x2="150" y2="45" />
        {type === "NOR" ? <circle cx="113" cy="45" r="6" /> : null}
      </svg>
    );
  }

  if (type === "NOT") {
    return (
      <svg className="gate-svg" viewBox="0 0 150 92" aria-hidden="true">
        <line x1="0" y1="45" x2="43" y2="45" />
        <path d="M43 18 L43 72 L94 45 Z" />
        <circle cx="103" cy="45" r="6" />
        <line x1="109" y1="45" x2="150" y2="45" />
      </svg>
    );
  }

  return null;
}

export function CircuitNode({ data, selected }: NodeProps<CircuitFlowNode>) {
  const node = data;
  const inputCount = inputCountForGate(node.type);
  const outputCount = outputCountForGate(node);
  const inputIndexes = Array.from({ length: inputCount }, (_, index) => index);
  const outputIndexes = Array.from({ length: outputCount }, (_, index) => index);
  const isSignal = node.type === "SIGNAL";
  const nodeStyle = isSignal ? { minHeight: `${78 + outputCount * 30}px` } : undefined;

  if (isSignal) {
    return (
      <div className={`circuit-node signal-node ${selected ? "selected" : ""} ${node.hasError ? "error" : ""}`} style={nodeStyle}>
        <div className="symbol-label">{gateLabels[node.type]}</div>
        <div className="signal-terminal">
          {outputIndexes.map((index) => (
            <div className="signal-row" key={`out-${index}`} style={{ top: `${signalTop(index) - 12}px` }}>
              <span className={`bit-chip ${node.outputValues[`out-${index}`] ? "on" : ""}`}>
                {bit(node.outputValues[`out-${index}`])}
              </span>
              <span className="terminal-line" />
              <Handle
                className="port-handle output"
                id={`out-${index}`}
                type="source"
                position={Position.Right}
                style={{ top: "12px" }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={`circuit-node gate-node ${selected ? "selected" : ""} ${node.hasError ? "error" : ""}`}>
      <div className="symbol-label">{gateLabels[node.type]}</div>
      <div className="gate-canvas">
        <GateShape type={node.type} />
      </div>
      {inputIndexes.map((index) => (
        <div className="pin-value input-value" key={`in-${index}`} style={{ top: `${inputTop(index, inputCount) - 11}px` }}>
          {bit(node.inputValues[`in-${index}`])}
          <Handle
            className="port-handle input"
            id={`in-${index}`}
            type="target"
            position={Position.Left}
            style={{ top: "11px" }}
          />
        </div>
      ))}
      <div className="pin-value output-value" style={{ top: "68px" }}>
        {bit(node.outputValues["out-0"])}
        <Handle className="port-handle output" id="out-0" type="source" position={Position.Right} style={{ top: "11px" }} />
      </div>
    </div>
  );
}
