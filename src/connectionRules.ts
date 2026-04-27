import { Edge } from "@xyflow/react";
import { CircuitNode, getPort } from "./types";

type PortConnection = {
  source?: string | null;
  target?: string | null;
  sourceHandle?: string | null;
  targetHandle?: string | null;
};

export type ConnectionCheck = {
  ok: boolean;
  width?: number;
  reason?: string;
};

type ConnectionOptions = {
  gateDelayEnabled?: boolean;
};

export function checkConnection(
  connection: PortConnection,
  edges: Edge[],
  nodes: CircuitNode[],
  options: ConnectionOptions = {},
): ConnectionCheck {
  if (!connection.source || !connection.target || !connection.sourceHandle || !connection.targetHandle) {
    return { ok: false, reason: "连接缺少端口" };
  }

  if (connection.source === connection.target && !options.gateDelayEnabled) {
    return { ok: false, reason: "门时延关闭时不能自反馈连接" };
  }

  const sourceNode = nodes.find((node) => node.id === connection.source);
  const targetNode = nodes.find((node) => node.id === connection.target);
  if (!sourceNode || !targetNode) return { ok: false, reason: "找不到端口所属元器件" };

  const sourcePort = getPort(sourceNode, connection.sourceHandle);
  const targetPort = getPort(targetNode, connection.targetHandle);
  if (!sourcePort || !targetPort) return { ok: false, reason: "端口不存在" };

  if (sourcePort.direction !== "output" || targetPort.direction !== "input") {
    return { ok: false, reason: "只能从输出端口连接到输入端口" };
  }

  if (sourcePort.width !== targetPort.width) {
    return { ok: false, reason: `位宽不匹配：${sourcePort.width} -> ${targetPort.width}` };
  }

  const inputTaken = edges.some((edge) => edge.target === connection.target && edge.targetHandle === connection.targetHandle);
  if (inputTaken) return { ok: false, reason: "输入端口已经连接" };

  return { ok: true, width: sourcePort.width };
}

export function canConnect(
  connection: PortConnection,
  edges: Edge[],
  nodes: CircuitNode[],
  options: ConnectionOptions = {},
) {
  return checkConnection(connection, edges, nodes, options).ok;
}
