import { Edge } from "@xyflow/react";

type PortConnection = {
  source?: string | null;
  target?: string | null;
  sourceHandle?: string | null;
  targetHandle?: string | null;
};

export function canConnect(connection: PortConnection, edges: Edge[]) {
  if (!connection.source || !connection.target || !connection.sourceHandle || !connection.targetHandle) {
    return false;
  }

  if (!connection.sourceHandle.startsWith("out-") || !connection.targetHandle.startsWith("in-")) {
    return false;
  }

  if (connection.source === connection.target) {
    return false;
  }

  return !edges.some((edge) => edge.target === connection.target && edge.targetHandle === connection.targetHandle);
}
