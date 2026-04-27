import { Edge } from "@xyflow/react";
import { CircuitNode, getPort } from "./types";

export type PendingWireBranch = {
  edge: Edge<{ width: number; bitIndex?: number; sourceWireId?: string }>;
  bitIndex?: number;
};

export type PendingPortCompatibility = "compatible" | "blocked" | "wrong-direction" | "idle";

export function getBranchTargetWidth(branch: PendingWireBranch) {
  return branch.bitIndex === undefined ? branch.edge.data?.width ?? 1 : 1;
}

export function getPendingPortCompatibility(
  branch: PendingWireBranch | undefined,
  nodes: CircuitNode[],
  edges: Edge[],
  nodeId: string,
  portId: string,
): PendingPortCompatibility {
  if (!branch) return "idle";

  const targetNode = nodes.find((node) => node.id === nodeId);
  const targetPort = targetNode ? getPort(targetNode, portId) : undefined;
  const targetWidth = getBranchTargetWidth(branch);

  if (!targetPort) return "blocked";
  if (targetPort.direction !== "input") return "wrong-direction";

  const inputTaken = edges.some((edge) => edge.target === nodeId && edge.targetHandle === portId);

  if (targetPort.width !== targetWidth || inputTaken) {
    return "blocked";
  }

  return "compatible";
}

export const getPendingInputCompatibility = getPendingPortCompatibility;
