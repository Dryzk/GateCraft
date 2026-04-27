import { Handle, Node, NodeProps, Position, useUpdateNodeInternals } from "@xyflow/react";
import { useEffect } from "react";
import {
  CircuitNode as CircuitNodeModel,
  LogicVector,
  PortDefinition,
  componentLabels,
  formatBitVector,
  getPortsForNode,
  isArithmeticUnit,
  isBusUnit,
  isLogicGate,
} from "../types";

type PortCompatibility = "compatible" | "blocked" | "wrong-direction" | "idle";

type CircuitNodeData = CircuitNodeModel & {
  inputValues: Record<string, LogicVector>;
  outputValues: Record<string, LogicVector>;
  hasError: boolean;
  pendingWireTarget?: boolean;
  getPendingPortCompatibility?: (nodeId: string, portId: string) => PortCompatibility;
  onPortClick?: (nodeId: string, portId: string) => void;
} & Record<string, unknown>;

type CircuitFlowNode = Node<CircuitNodeData, "circuit">;

const PIN_GAP = 36;
const PIN_TOP_PADDING = 54;
const PIN_BOTTOM_PADDING = 38;
const BASE_NODE_HEIGHT = 132;
const NODE_WIDTH = 190;
const WIDE_NODE_WIDTH = 220;

type PortSide = "left" | "right" | "top" | "bottom";

const nodeHeightForPorts = (count: number) => Math.max(BASE_NODE_HEIGHT, PIN_TOP_PADDING + Math.max(0, count - 1) * PIN_GAP + PIN_BOTTOM_PADDING);

const pinTop = (index: number, count: number, nodeHeight: number) => {
  if (count <= 1) return nodeHeight / 2;
  const span = (count - 1) * PIN_GAP;
  return (nodeHeight - span) / 2 + index * PIN_GAP;
};

const pinAxisPosition = (index: number, count: number, size: number) => {
  if (count <= 1) return size / 2;
  const span = (count - 1) * PIN_GAP;
  return (size - span) / 2 + index * PIN_GAP;
};

const sideForPort = (direction: PortDefinition["direction"], rotation: NonNullable<CircuitNodeModel["rotation"]>): PortSide => {
  const inputSideByRotation: Record<NonNullable<CircuitNodeModel["rotation"]>, PortSide> = {
    0: "left",
    90: "top",
    180: "right",
    270: "bottom",
  };
  const outputSideByRotation: Record<NonNullable<CircuitNodeModel["rotation"]>, PortSide> = {
    0: "right",
    90: "bottom",
    180: "left",
    270: "top",
  };
  return direction === "input" ? inputSideByRotation[rotation] : outputSideByRotation[rotation];
};

const handlePositionForSide = (side: PortSide) => {
  if (side === "left") return Position.Left;
  if (side === "right") return Position.Right;
  if (side === "top") return Position.Top;
  return Position.Bottom;
};

const pinStyleForSide = (side: PortSide, index: number, count: number, nodeWidth: number, nodeHeight: number) => {
  if (side === "left" || side === "right") return { top: `${pinTop(index, count, nodeHeight) - 13}px` };
  return { left: `${pinAxisPosition(index, count, nodeWidth) - 61}px` };
};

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

  if (type === "OR" || type === "NOR" || type === "XOR" || type === "XNOR") {
    const inverted = type === "NOR" || type === "XNOR";
    const exclusive = type === "XOR" || type === "XNOR";
    return (
      <svg className="gate-svg" viewBox="0 0 150 92" aria-hidden="true">
        <line x1="0" y1="30" x2="42" y2="30" />
        <line x1="0" y1="60" x2="42" y2="60" />
        {exclusive ? <path d="M25 16 C39 34 39 58 25 76" /> : null}
        <path d="M35 16 C58 22 82 28 108 45 C82 62 58 70 35 76 C49 58 49 34 35 16 Z" />
        <line x1={inverted ? "119" : "111"} y1="45" x2="150" y2="45" />
        {inverted ? <circle cx="113" cy="45" r="6" /> : null}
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

function arithmeticLabel(type: CircuitNodeModel["type"]) {
  const labels: Partial<Record<CircuitNodeModel["type"], string>> = {
    ADDER: "+",
    SUBTRACTOR: "-",
    NEGATOR: "NEG",
    BITWISE_NOT: "NOT",
    BITWISE_AND: "AND",
    BITWISE_OR: "OR",
    BITWISE_XOR: "XOR",
    BITWISE_XNOR: "XNOR",
    SHIFTER: "SHIFT",
    COMPARATOR: "CMP",
  };
  return labels[type] ?? "";
}

function NodeBody({ node }: { node: CircuitNodeData }) {
  if (isLogicGate(node.type)) {
    return (
      <div className="gate-canvas">
        <GateShape type={node.type} />
      </div>
    );
  }

  if (isArithmeticUnit(node.type)) {
    return <div className={`alu-symbol ${node.type === "ADDER" || node.type === "SUBTRACTOR" ? "alu-wedge" : ""}`}>{arithmeticLabel(node.type)}</div>;
  }

  if (node.type === "BUS") return <div className="bus-symbol">{formatBitVector(node.outputValues["out-0"], node.config?.width ?? 8)}</div>;
  if (node.type === "TRI_BUFFER") return <div className="tri-symbol">TRI</div>;
  if (node.type === "POINT") return <div className="point-symbol" />;
  if (node.type === "SIGNAL") return <div className="block-symbol signal-symbol">SRC</div>;
  if (node.type === "CLOCK") return <div className="block-symbol clock-symbol">CLK</div>;
  if (node.type === "DFF") return <div className="block-symbol seq-symbol">DFF</div>;
  if (node.type === "REGISTER") return <div className="block-symbol seq-symbol">REG</div>;
  return null;
}

function pendingTitle(port: PortDefinition, compatibility: PortCompatibility) {
  if (compatibility === "compatible") return "点击接入这一输入端口";
  if (compatibility === "wrong-direction") return "分叉线应接到输入端口，输出端口不能作为目标";
  if (compatibility === "blocked") return port.direction === "input" ? "位宽不匹配，或该输入端口已经连接" : "该端口不能作为分叉目标";
  return undefined;
}

export function CircuitNode({ data, selected }: NodeProps<CircuitFlowNode>) {
  const node = data;
  const updateNodeInternals = useUpdateNodeInternals();
  const ports = getPortsForNode(node);
  const inputs = ports.filter((port) => port.direction === "input");
  const outputs = ports.filter((port) => port.direction === "output");
  const maxPortCount = Math.max(inputs.length, outputs.length);
  const inputSide = sideForPort("input", node.rotation ?? 0);
  const outputSide = sideForPort("output", node.rotation ?? 0);
  const hasVerticalPorts = inputSide === "top" || inputSide === "bottom" || outputSide === "top" || outputSide === "bottom";
  const isPoint = node.type === "POINT";
  const baseWidth = isPoint ? 76 : isArithmeticUnit(node.type) || isBusUnit(node.type) ? WIDE_NODE_WIDTH : NODE_WIDTH;
  const baseHeight = isPoint ? 76 : isArithmeticUnit(node.type) || isBusUnit(node.type) ? 176 : BASE_NODE_HEIGHT;
  const nodeWidth = hasVerticalPorts ? Math.max(baseWidth, nodeHeightForPorts(maxPortCount)) : baseWidth;
  const nodeHeight = hasVerticalPorts ? baseHeight : nodeHeightForPorts(maxPortCount);
  const tall = maxPortCount > 2;
  const bodyClass = isPoint ? "point-node" : isLogicGate(node.type) ? "gate-node" : isArithmeticUnit(node.type) || isBusUnit(node.type) ? "arithmetic-node" : "block-node";
  const rotation = node.rotation ?? 0;

  useEffect(() => {
    updateNodeInternals(node.id);
    const frame = window.requestAnimationFrame(() => updateNodeInternals(node.id));
    return () => window.cancelAnimationFrame(frame);
  }, [maxPortCount, node.id, nodeHeight, rotation, updateNodeInternals]);

  return (
    <div
      className={`circuit-node ${bodyClass} rotation-${rotation} ${tall ? "tall-node" : ""} ${selected ? "selected" : ""} ${node.hasError ? "error" : ""}`}
      style={{ width: `${nodeWidth}px`, minHeight: `${nodeHeight}px` }}
    >
      <div className="symbol-label">{componentLabels[node.type]}</div>
      <NodeBody node={node} />
      {inputs.map((port, index) => {
        const compatibility = node.getPendingPortCompatibility?.(node.id, port.id) ?? "idle";
        return (
          <div
            className={`pin-value input-value side-${inputSide} pending-${compatibility}`}
            key={port.id}
            onClick={(event) => {
              event.stopPropagation();
              node.onPortClick?.(node.id, port.id);
            }}
            title={pendingTitle(port, compatibility)}
            style={pinStyleForSide(inputSide, index, inputs.length, nodeWidth, nodeHeight)}
          >
            <Handle className="port-handle input" id={port.id} type="target" position={handlePositionForSide(inputSide)} />
            <div className="pin-meta">
              <span className="pin-label">{port.label}</span>
              <strong>{formatBitVector(node.inputValues[port.id], port.width)}</strong>
              {port.width > 1 ? <em>{port.width}</em> : null}
            </div>
          </div>
        );
      })}
      {outputs.map((port, index) => {
        const compatibility = node.getPendingPortCompatibility?.(node.id, port.id) ?? "idle";
        return (
          <div
            className={`pin-value output-value side-${outputSide} pending-${compatibility}`}
            key={port.id}
            onClick={(event) => {
              if (!node.pendingWireTarget) return;
              event.stopPropagation();
              node.onPortClick?.(node.id, port.id);
            }}
            title={pendingTitle(port, compatibility)}
            style={pinStyleForSide(outputSide, index, outputs.length, nodeWidth, nodeHeight)}
          >
            <Handle className="port-handle output" id={port.id} type="source" position={handlePositionForSide(outputSide)} />
            <div className="pin-meta">
              <strong>{formatBitVector(node.outputValues[port.id], port.width)}</strong>
              <span className="pin-label">{port.label}</span>
              {port.width > 1 ? <em>{port.width}</em> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
