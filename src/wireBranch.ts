import { Edge } from "@xyflow/react";
import { CircuitNode, getPort } from "./types";

export type PendingWireBranch = {
  edge: Edge<{ width: number; bitIndex?: number; sourceWireId?: string }>;
  bitIndex?: number;
};

export type PendingInputCompatibility = "compatible" | "blocked" | "idle";

export function getBranchTargetWidth(branch: PendingWireBranch) {
  return branch.bitIndex === undefined ? branch.edge.data?.width ?? 1 : 1;
}

export function getPendingInputCompatibility(
  branch: PendingWireBranch | undefined,
  nodes: CircuitNode[],
  edges: Edge[],
  nodeId: string,
  portId: string,
): PendingInputCompatibility {
  if (!branch) return "idle";

  const targetNode = nodes.find((node) => node.id === nodeId);
  const targetPort = targetNode ? getPort(targetNode, portId) : undefined;
  const targetWidth = getBranchTargetWidth(branch);
  const inputTaken = edges.some((edge) => edge.target === nodeId && edge.targetHandle === portId);

  if (!targetPort || targetPort.direction !== "input" || targetPort.width !== targetWidth || inputTaken) {
    return "blocked";
  }

  return "compatible";
}
