import { Handle, Node, NodeProps, Position } from "@xyflow/react";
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

const pinTop = (index: number, count: number) => {
  if (count === 1) return 80;
  if (count === 2) return 64 + index * 30;
  return 42 + index * 26;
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
  if (node.type === "SIGNAL") return <div className="block-symbol signal-symbol">SRC</div>;
  if (node.type === "CLOCK") return <div className="block-symbol clock-symbol">CLK</div>;
  if (node.type === "DFF") return <div className="block-symbol seq-symbol">DFF</div>;
  if (node.type === "REGISTER") return <div className="block-symbol seq-symbol">REG</div>;
  return null;
}

function pendingTitle(port: PortDefinition, compatibility: PortCompatibility) {
  if (compatibility === "compatible") return "点击接入这一路输入";
  if (compatibility === "wrong-direction") return "分叉线应接到输入端口，输出端口不能作为目标";
  if (compatibility === "blocked") return port.direction === "input" ? "位宽不匹配，或该输入端口已连接" : "该端口不能作为分叉目标";
  return undefined;
}

export function CircuitNode({ data, selected }: NodeProps<CircuitFlowNode>) {
  const node = data;
  const ports = getPortsForNode(node);
  const inputs = ports.filter((port) => port.direction === "input");
  const outputs = ports.filter((port) => port.direction === "output");
  const tall = Math.max(inputs.length, outputs.length) > 2;
  const bodyClass = isLogicGate(node.type) ? "gate-node" : isArithmeticUnit(node.type) || isBusUnit(node.type) ? "arithmetic-node" : "block-node";

  return (
    <div className={`circuit-node ${bodyClass} ${tall ? "tall-node" : ""} ${selected ? "selected" : ""} ${node.hasError ? "error" : ""}`}>
      <div className="symbol-label">{componentLabels[node.type]}</div>
      <NodeBody node={node} />
      {inputs.map((port, index) => {
        const compatibility = node.getPendingPortCompatibility?.(node.id, port.id) ?? "idle";
        return (
          <div
            className={`pin-value input-value pending-${compatibility}`}
            key={port.id}
            onClick={(event) => {
              event.stopPropagation();
              node.onPortClick?.(node.id, port.id);
            }}
            title={pendingTitle(port, compatibility)}
            style={{ top: `${pinTop(index, inputs.length) - 11}px` }}
          >
            <Handle className="port-handle input" id={port.id} type="target" position={Position.Left} style={{ top: "11px" }} />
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
            className={`pin-value output-value pending-${compatibility}`}
            key={port.id}
            onClick={(event) => {
              if (!node.pendingWireTarget) return;
              event.stopPropagation();
              node.onPortClick?.(node.id, port.id);
            }}
            title={pendingTitle(port, compatibility)}
            style={{ top: `${pinTop(index, outputs.length) - 11}px` }}
          >
            <Handle className="port-handle output" id={port.id} type="source" position={Position.Right} style={{ top: "11px" }} />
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
