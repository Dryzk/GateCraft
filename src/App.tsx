import {
  Background,
  Connection,
  Controls,
  Edge,
  EdgeChange,
  MarkerType,
  Node,
  NodeChange,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { DragEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircuitNode } from "./components/CircuitNode";
import { EditableWireEdge, WireBend, WireEdgeData } from "./components/EditableWireEdge";
import { Inspector } from "./components/Inspector";
import { CustomTemplate, Palette } from "./components/Palette";
import { checkConnection } from "./connectionRules";
import { simulateCircuit } from "./simulation";
import {
  PendingWireBranch,
  getBranchTargetWidth,
  getPendingPortCompatibility as getBranchPortCompatibility,
} from "./wireBranch";
import {
  CircuitNode as CircuitNodeModel,
  CircuitWire,
  ClockMemory,
  ComponentType,
  DelayedOutputState,
  GateDelayUpdate,
  SequentialState,
  SignalOutputConfig,
  defaultSignalOutput,
  formatBitVector,
  getPort,
} from "./types";

const nodeTypes = { circuit: CircuitNode };
const edgeTypes = { editableWire: EditableWireEdge };
type CircuitNodeData = CircuitNodeModel & Record<string, unknown>;
type CircuitFlowNode = Node<CircuitNodeData, "circuit">;
type CircuitEdge = Edge<WireEdgeData>;
type TemplateData = CustomTemplate & { nodes: CircuitFlowNode[]; edges: CircuitEdge[] };
type EditorSnapshot = { nodes: CircuitFlowNode[]; edges: CircuitEdge[] };
type EditorClipboard = { nodes: CircuitFlowNode[]; edges: CircuitEdge[] };
type ClockPulseState = Record<string, { startMs: number; periodMs: number }>;
type PendingGateUpdateState = Record<string, GateDelayUpdate & { commitAt: number }>;
type PersistedEditorState = {
  version: 1;
  nodes: CircuitFlowNode[];
  edges: CircuitEdge[];
  customTemplates: TemplateData[];
  leftSidebarWidth: number;
  rightSidebarWidth: number;
  gateDelayEnabled: boolean;
  gateDelayMs: number;
};
type ContextMenuState =
  | { kind: "pane"; x: number; y: number; flowPosition: { x: number; y: number } }
  | { kind: "node"; x: number; y: number; nodeId: string }
  | { kind: "edge"; x: number; y: number; edgeId: string };
type ContextMenuEvent = globalThis.MouseEvent | ReactMouseEvent<Element>;

const starterNodes: CircuitFlowNode[] = [
  {
    id: "signal-1",
    type: "circuit",
    position: { x: 80, y: 120 },
    data: {
      id: "signal-1",
      type: "SIGNAL",
      position: { x: 80, y: 120 },
      config: { outputs: [{ id: "out-0", width: 1, value: [true] }, { id: "out-1", width: 1, value: [false] }] },
    },
  },
  {
    id: "and-1",
    type: "circuit",
    position: { x: 380, y: 130 },
    data: { id: "and-1", type: "AND", position: { x: 380, y: 130 } },
  },
];

const STORAGE_KEY = "ezmod.editor.v1";
const MIN_GATE_DELAY_MS = 16;

let nextId = 1;

function defaultConfigFor(type: ComponentType): CircuitNodeModel["config"] {
  if (type === "SIGNAL") return { outputs: [defaultSignalOutput()] };
  if (type === "CLOCK") return { periodMs: 1000 };
  if (type === "DFF" || type === "REGISTER") return { width: 1, state: [false] };
  if (type === "BUS") return { width: 8, driverCount: 4 };
  if (type === "TRI_BUFFER") return { width: 8 };
  if (type === "POINT") return { width: 1 };
  if (type === "SHIFTER") return { width: 8, shiftMode: "LSL" };
  if (
    [
      "ADDER",
      "SUBTRACTOR",
      "NEGATOR",
      "BITWISE_NOT",
      "BITWISE_AND",
      "BITWISE_OR",
      "BITWISE_XOR",
      "BITWISE_XNOR",
      "COMPARATOR",
    ].includes(type)
  ) {
    return { width: 8 };
  }
  return undefined;
}

function makeNode(type: ComponentType, position: { x: number; y: number }): CircuitFlowNode {
  const id = `${type.toLowerCase()}-${Date.now()}-${nextId++}`;
  return {
    id,
    type: "circuit",
    position,
    data: {
      id,
      type,
      position,
      rotation: 0,
      config: defaultConfigFor(type),
    },
  };
}

function toCircuitNodes(nodes: CircuitFlowNode[]): CircuitNodeModel[] {
  return nodes.map((node) => ({ ...node.data, position: node.position, rotation: node.data.rotation ?? 0 }));
}

function toCircuitWires(edges: CircuitEdge[]): CircuitWire[] {
  return edges.map((edge) => ({
    id: edge.id,
    fromNodeId: edge.source,
    fromPortId: edge.sourceHandle ?? "out-0",
    toNodeId: edge.target,
    toPortId: edge.targetHandle ?? "in-0",
    width: edge.data?.width ?? 1,
    bitIndex: edge.data?.bitIndex,
    sourceWireId: edge.data?.sourceWireId,
  }));
}

function estimatePortPoint(node: CircuitFlowNode | undefined, side: "source" | "target") {
  const x = node?.position.x ?? 0;
  const y = node?.position.y ?? 0;
  return {
    x: x + (side === "source" ? 190 : 0),
    y: y + 80,
  };
}

function makeDefaultBend(edge: Pick<CircuitEdge, "source" | "target">, nodes: CircuitFlowNode[]): WireBend {
  const sourceNode = nodes.find((node) => node.id === edge.source);
  const targetNode = nodes.find((node) => node.id === edge.target);
  const sourcePoint = estimatePortPoint(sourceNode, "source");
  const targetPoint = estimatePortPoint(targetNode, "target");

  if (edge.source === edge.target) {
    return {
      x: sourcePoint.x + 96,
      y: sourcePoint.y - 88,
    };
  }

  return {
    x: (sourcePoint.x + targetPoint.x) / 2,
    y: (sourcePoint.y + targetPoint.y) / 2,
  };
}

function cloneNodes(nodes: CircuitFlowNode[]) {
  return nodes.map((node) => ({
    ...node,
    position: { ...node.position },
    data: {
      ...node.data,
      position: { ...node.data.position },
      rotation: node.data.rotation ?? 0,
      config: node.data.config ? structuredClone(node.data.config) : undefined,
    },
  }));
}

function cloneEdges(edges: CircuitEdge[]) {
  return edges.map((edge) => ({
    ...edge,
    data: edge.data ? structuredClone(edge.data) : undefined,
  }));
}

function sanitizeNodes(nodes: CircuitFlowNode[]) {
  return cloneNodes(nodes).map((node) => ({
    ...node,
    selected: false,
    dragging: false,
    data: {
      ...node.data,
      position: node.position,
      rotation: node.data.rotation ?? 0,
    },
  }));
}

function sanitizeEdges(edges: CircuitEdge[]) {
  return cloneEdges(edges).map((edge) => ({ ...edge, selected: false }));
}

function sanitizeTemplates(templates: TemplateData[]) {
  return templates.map((template) => ({
    ...template,
    nodes: sanitizeNodes(template.nodes),
    edges: sanitizeEdges(template.edges),
  }));
}

function clampSidebarWidth(value: unknown, fallback: number) {
  return Math.max(220, Math.min(520, typeof value === "number" ? value : fallback));
}

function loadPersistedEditorState(): PersistedEditorState | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<PersistedEditorState>;
    if (parsed.version !== 1 || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return undefined;
    return {
      version: 1,
      nodes: sanitizeNodes(parsed.nodes),
      edges: sanitizeEdges(parsed.edges),
      customTemplates: sanitizeTemplates(Array.isArray(parsed.customTemplates) ? parsed.customTemplates : []),
      leftSidebarWidth: clampSidebarWidth(parsed.leftSidebarWidth, 300),
      rightSidebarWidth: clampSidebarWidth(parsed.rightSidebarWidth, 330),
      gateDelayEnabled: Boolean(parsed.gateDelayEnabled),
      gateDelayMs: Math.max(MIN_GATE_DELAY_MS, typeof parsed.gateDelayMs === "number" ? parsed.gateDelayMs : 100),
    };
  } catch {
    return undefined;
  }
}

function savePersistedEditorState(state: PersistedEditorState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // localStorage may be unavailable or full; editing should keep working.
  }
}

function clearPersistedEditorState() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}

function sameGateDelayValue(a: GateDelayUpdate | undefined, b: GateDelayUpdate) {
  return Boolean(a && a.nodeId === b.nodeId && a.portId === b.portId && formatBitVector(a.value) === formatBitVector(b.value));
}

function effectiveGateDelayMs(value: number) {
  return Math.max(MIN_GATE_DELAY_MS, Number.isFinite(value) ? value : 100);
}

function keepIfEmpty<T extends Record<string, unknown>>(current: T) {
  return Object.keys(current).length === 0 ? current : ({} as T);
}

function isInputLike(target: EventTarget | null) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

function shouldRecordNodeChanges(changes: NodeChange<CircuitFlowNode>[]) {
  return changes.some((change) => change.type !== "select" && change.type !== "dimensions");
}

function shouldRecordEdgeChanges(changes: EdgeChange<CircuitEdge>[]) {
  return changes.some((change) => change.type !== "select");
}

function FlowEditor() {
  const initialEditorState = useMemo(() => loadPersistedEditorState(), []);
  const [nodes, setNodes] = useNodesState<CircuitFlowNode>(initialEditorState?.nodes ?? starterNodes);
  const [edges, setEdges] = useEdgesState<CircuitEdge>(initialEditorState?.edges ?? []);
  const [customTemplates, setCustomTemplates] = useState<TemplateData[]>(initialEditorState?.customTemplates ?? []);
  const [leftSidebarWidth, setLeftSidebarWidth] = useState(initialEditorState?.leftSidebarWidth ?? 300);
  const [rightSidebarWidth, setRightSidebarWidth] = useState(initialEditorState?.rightSidebarWidth ?? 330);
  const [gateDelayEnabled, setGateDelayEnabled] = useState(initialEditorState?.gateDelayEnabled ?? false);
  const [gateDelayMs, setGateDelayMs] = useState(initialEditorState?.gateDelayMs ?? 100);
  const [nowMs, setNowMs] = useState(Date.now());
  const [sequentialState, setSequentialState] = useState<SequentialState>({});
  const [clockMemory, setClockMemory] = useState<ClockMemory>({});
  const [clockPulses, setClockPulses] = useState<ClockPulseState>({});
  const [delayedOutputs, setDelayedOutputs] = useState<DelayedOutputState>({});
  const [pendingGateUpdates, setPendingGateUpdates] = useState<PendingGateUpdateState>({});
  const [pendingWireBranch, setPendingWireBranch] = useState<PendingWireBranch | undefined>();
  const [branchNotice, setBranchNotice] = useState<string | undefined>();
  const [contextMenu, setContextMenu] = useState<ContextMenuState | undefined>();
  const historyRef = useRef<EditorSnapshot[]>([]);
  const clipboardRef = useRef<EditorClipboard | undefined>(undefined);
  const skipNextPersistRef = useRef(false);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const { screenToFlowPosition } = useReactFlow();

  const startSidebarResize = useCallback((side: "left" | "right", startEvent: ReactPointerEvent<HTMLDivElement>) => {
    startEvent.preventDefault();
    const startX = startEvent.clientX;
    const startWidth = side === "left" ? leftSidebarWidth : rightSidebarWidth;

    const onPointerMove = (event: PointerEvent) => {
      const delta = event.clientX - startX;
      const nextWidth = side === "left" ? startWidth + delta : startWidth - delta;
      const clamped = Math.max(220, Math.min(520, nextWidth));
      if (side === "left") setLeftSidebarWidth(clamped);
      else setRightSidebarWidth(clamped);
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }, [leftSidebarWidth, rightSidebarWidth]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      clearPersistedEditorState();
      return;
    }
    savePersistedEditorState({
      version: 1,
      nodes: sanitizeNodes(nodes),
      edges: sanitizeEdges(edges),
      customTemplates: sanitizeTemplates(customTemplates),
      leftSidebarWidth,
      rightSidebarWidth,
      gateDelayEnabled,
      gateDelayMs,
    });
  }, [customTemplates, edges, gateDelayEnabled, gateDelayMs, leftSidebarWidth, nodes, rightSidebarWidth]);

  const pushHistory = useCallback(() => {
    historyRef.current = [...historyRef.current.slice(-79), { nodes: cloneNodes(nodesRef.current), edges: cloneEdges(edgesRef.current) }];
  }, []);

  const undo = useCallback(() => {
    const snapshot = historyRef.current[historyRef.current.length - 1];
    if (!snapshot) return;
    historyRef.current = historyRef.current.slice(0, -1);
    setNodes(cloneNodes(snapshot.nodes));
    setEdges(cloneEdges(snapshot.edges));
    setContextMenu(undefined);
  }, [setEdges, setNodes]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 50);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (Object.keys(clockPulses).length === 0) return;
    setClockPulses((current) => {
      const active = Object.fromEntries(
        Object.entries(current).filter(([, pulse]) => nowMs - pulse.startMs < Math.max(100, pulse.periodMs || 1000)),
      ) as ClockPulseState;
      return Object.keys(active).length === Object.keys(current).length ? current : active;
    });
  }, [clockPulses, nowMs]);

  const onNodesChange = useCallback(
    (changes: NodeChange<CircuitFlowNode>[]) => {
      if (shouldRecordNodeChanges(changes)) pushHistory();
      setNodes((currentNodes) => applyNodeChanges(changes, currentNodes));
    },
    [pushHistory, setNodes],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange<CircuitEdge>[]) => {
      if (shouldRecordEdgeChanges(changes)) pushHistory();
      setEdges((currentEdges) => applyEdgeChanges(changes, currentEdges));
    },
    [pushHistory, setEdges],
  );

  const circuitNodes = useMemo(() => toCircuitNodes(nodes), [nodes]);
  const circuitWires = useMemo(() => toCircuitWires(edges), [edges]);

  const simulation = useMemo(
    () =>
      simulateCircuit(circuitNodes, circuitWires, {
        nowMs,
        gateDelayEnabled,
        gateDelayMs,
        delayedOutputs,
        previousClockValues: clockMemory,
        sequentialState,
        clockPulses,
      }),
    [circuitNodes, circuitWires, clockMemory, clockPulses, delayedOutputs, gateDelayEnabled, gateDelayMs, nowMs, sequentialState],
  );

  useEffect(() => {
    setSequentialState((current) => {
      const next = simulation.nextSequentialState;
      return JSON.stringify(current) === JSON.stringify(next) ? current : next;
    });
    setClockMemory((current) => {
      const next = simulation.clockValues;
      return JSON.stringify(current) === JSON.stringify(next) ? current : next;
    });
  }, [simulation.clockValues, simulation.nextSequentialState]);

  useEffect(() => {
    if (!gateDelayEnabled) {
      setDelayedOutputs(keepIfEmpty);
      setPendingGateUpdates(keepIfEmpty);
      return;
    }

    setPendingGateUpdates((current) => {
      const next: PendingGateUpdateState = { ...current };
      simulation.gateDelayUpdates.forEach((update) => {
        const key = `${update.nodeId}:${update.portId}`;
        const existing = current[key];
        next[key] = sameGateDelayValue(existing, update) ? existing! : { ...update, commitAt: nowMs + effectiveGateDelayMs(gateDelayMs) };
      });
      return JSON.stringify(current) === JSON.stringify(next) ? current : next;
    });
  }, [gateDelayEnabled, gateDelayMs, nowMs, simulation.gateDelayUpdates]);

  useEffect(() => {
    if (!gateDelayEnabled) return;
    const dueEntries = Object.entries(pendingGateUpdates).filter(([, update]) => update.commitAt <= nowMs);
    if (dueEntries.length === 0) return;

    setDelayedOutputs((current) => {
      const next: DelayedOutputState = { ...current };
      dueEntries.forEach(([, update]) => {
        next[update.nodeId] = {
          ...(next[update.nodeId] ?? {}),
          [update.portId]: update.value,
        };
      });
      return next;
    });
    setPendingGateUpdates((current) => {
      const next = { ...current };
      dueEntries.forEach(([key]) => delete next[key]);
      return next;
    });
  }, [gateDelayEnabled, nowMs, pendingGateUpdates]);

  const errorNodeIds = useMemo(
    () => new Set([...simulation.errors.cycleNodeIds, ...(simulation.errors.conflictNodeIds ?? [])]),
    [simulation.errors.conflictNodeIds, simulation.errors.cycleNodeIds],
  );
  const errorEdgeIds = useMemo(
    () => new Set([...simulation.errors.cycleWireIds, ...(simulation.errors.conflictWireIds ?? [])]),
    [simulation.errors.conflictWireIds, simulation.errors.cycleWireIds],
  );
  const selectedNodes = nodes.filter((node) => node.selected);
  const selectedEdges = edges.filter((edge) => edge.selected);
  const selectedNode = selectedNodes.length === 1 ? selectedNodes[0] : undefined;
  const selectedEdge = selectedEdges.length === 1 ? selectedEdges[0] : undefined;

  const makeClipboardFromSelection = useCallback((): EditorClipboard | undefined => {
    const currentNodes = nodesRef.current;
    const currentEdges = edgesRef.current;
    const selectedIds = new Set(currentNodes.filter((node) => node.selected).map((node) => node.id));
    const selectedWireIds = new Set(currentEdges.filter((edge) => edge.selected).map((edge) => edge.id));
    const copiedNodes = cloneNodes(currentNodes.filter((node) => selectedIds.has(node.id)));
    const copiedEdges = cloneEdges(
      currentEdges.filter((edge) => selectedWireIds.has(edge.id) || (selectedIds.has(edge.source) && selectedIds.has(edge.target))),
    );
    if (copiedNodes.length === 0 && copiedEdges.length === 0) return undefined;
    return { nodes: copiedNodes, edges: copiedEdges };
  }, []);

  const pasteClipboard = useCallback(
    (position?: { x: number; y: number }) => {
      const clipboard = clipboardRef.current;
      if (!clipboard || clipboard.nodes.length === 0) return;
      pushHistory();
      const minX = Math.min(...clipboard.nodes.map((node) => node.position.x));
      const minY = Math.min(...clipboard.nodes.map((node) => node.position.y));
      const offset = position ? { x: position.x - minX, y: position.y - minY } : { x: 36, y: 36 };
      const idMap = new Map<string, string>();
      const newNodes = clipboard.nodes.map((node) => {
        const id = `${node.data.type.toLowerCase()}-${Date.now()}-${nextId++}`;
        const nextPosition = { x: node.position.x + offset.x, y: node.position.y + offset.y };
        idMap.set(node.id, id);
        return {
          ...node,
          id,
          selected: true,
          position: nextPosition,
          data: { ...node.data, id, position: nextPosition, rotation: node.data.rotation ?? 0 },
        };
      });
      const newEdges = clipboard.edges
        .filter((edge) => idMap.has(edge.source) && idMap.has(edge.target))
        .map((edge) => ({
          ...edge,
          id: `paste-${Date.now()}-${nextId++}`,
          source: idMap.get(edge.source)!,
          target: idMap.get(edge.target)!,
          selected: true,
        }));
      setNodes((current) => current.map((node) => ({ ...node, selected: false })).concat(newNodes));
      setEdges((current) => current.map((edge) => ({ ...edge, selected: false })).concat(newEdges));
      setContextMenu(undefined);
    },
    [pushHistory, setEdges, setNodes],
  );

  const completePendingWireBranch = useCallback(
    (targetNodeId: string, targetPortId: string) => {
      if (!pendingWireBranch) return;
      const targetNode = circuitNodes.find((node) => node.id === targetNodeId);
      const targetPort = targetNode ? getPort(targetNode, targetPortId) : undefined;
      const targetWidth = getBranchTargetWidth(pendingWireBranch);
      const compatibility = getBranchPortCompatibility(pendingWireBranch, circuitNodes, edges, targetNodeId, targetPortId);

      if (compatibility === "wrong-direction") {
        setBranchNotice("分叉线应接到输入端口，输出端口不能作为目标");
        return;
      }

      if (compatibility !== "compatible" || !targetPort) {
        setBranchNotice(targetPort?.direction === "input" ? "这个输入端口位宽不匹配，或已经连接了其他线" : "这个端口不能作为分叉目标");
        return;
      }

      pushHistory();
      setEdges((currentEdges) => [
        ...currentEdges,
        {
          id: `branch-${Date.now()}-${nextId++}`,
          source: pendingWireBranch.edge.source,
          sourceHandle: pendingWireBranch.edge.sourceHandle,
          target: targetNodeId,
          targetHandle: targetPortId,
          type: "editableWire",
          data: {
            width: targetWidth,
            bitIndex: pendingWireBranch.bitIndex,
            sourceWireId: pendingWireBranch.edge.id,
          },
        },
      ]);
      setPendingWireBranch(undefined);
      setBranchNotice(undefined);
    },
    [circuitNodes, edges, pendingWireBranch, pushHistory, setEdges],
  );
  const getPendingPortCompatibility = useCallback(
    (nodeId: string, portId: string) => {
      return getBranchPortCompatibility(pendingWireBranch, circuitNodes, edges, nodeId, portId);
    },
    [circuitNodes, edges, pendingWireBranch],
  );

  const onEdgeBendChange = useCallback(
    (edgeId: string, bendIndex: number, bend: WireBend) => {
      setEdges((currentEdges) =>
        currentEdges.map((edge) =>
          edge.id === edgeId
            ? {
                ...edge,
                data: {
                  ...edge.data,
                  width: edge.data?.width ?? 1,
                  bends: (edge.data?.bends ?? []).map((currentBend, index) => (index === bendIndex ? bend : currentBend)),
                },
              }
            : edge,
        ),
      );
    },
    [setEdges],
  );

  const onAddWireBend = useCallback(
    (edge: Edge) => {
      pushHistory();
      setEdges((currentEdges) =>
        currentEdges.map((currentEdge) =>
          currentEdge.id === edge.id
            ? {
                ...currentEdge,
                data: {
                  ...currentEdge.data,
                  width: currentEdge.data?.width ?? 1,
                  bends: [...(currentEdge.data?.bends ?? []), makeDefaultBend(currentEdge, nodes)],
                },
              }
            : currentEdge,
        ),
      );
    },
    [nodes, pushHistory, setEdges],
  );

  const renderedNodes = useMemo(
    () =>
      nodes.map((node) => ({
        ...node,
        data: {
          ...node.data,
          position: node.position,
          inputValues: simulation.nodeValues[node.id]?.inputs ?? {},
          outputValues: simulation.nodeValues[node.id]?.outputs ?? {},
          hasError: errorNodeIds.has(node.id),
          pendingWireTarget: Boolean(pendingWireBranch),
          getPendingPortCompatibility,
          onPortClick: completePendingWireBranch,
        },
      })),
    [completePendingWireBranch, errorNodeIds, getPendingPortCompatibility, nodes, pendingWireBranch, simulation.nodeValues],
  );

  const renderedEdges: CircuitEdge[] = useMemo(
    () =>
      edges.map((edge) => {
        const value = simulation.wireValues[edge.id];
        const width = edge.data?.width ?? value?.length ?? 1;
        const hasHigh = value?.includes("1") ?? false;
        const hasUnknown = value?.some((bit) => bit === "X") ?? false;
        const isHighZ = value?.every((bit) => bit === "Z") ?? false;
        const isError = errorEdgeIds.has(edge.id);
        return {
          ...edge,
          type: "editableWire",
          animated: false,
          label: edge.data?.bitIndex === undefined ? formatBitVector(value, width) : `b${edge.data.bitIndex}:${formatBitVector(value, 1)}`,
          markerEnd: { type: MarkerType.ArrowClosed },
          data: {
            ...edge.data,
            width,
            onBendChange: onEdgeBendChange,
          },
          style: {
            stroke: isError || hasUnknown ? "#ef4444" : isHighZ ? "#9fb3c8" : hasHigh ? "#13a66b" : "#8b95a7",
            strokeWidth: width > 1 ? 4.5 : 2.4,
          },
          labelStyle: {
            fill: isError || hasUnknown ? "#b91c1c" : isHighZ ? "#64748b" : hasHigh ? "#0f7a4f" : "#566176",
            fontWeight: 800,
          },
        };
      }),
    [edges, errorEdgeIds, onEdgeBendChange, simulation.wireValues],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const check = checkConnection(connection, edges, circuitNodes, { gateDelayEnabled });
      if (!check.ok || !check.width) return;
      const width = check.width;
      const edgeId = `${connection.source}:${connection.sourceHandle}->${connection.target}:${connection.targetHandle}-${Date.now()}`;
      const baseEdge = {
        source: connection.source,
        target: connection.target,
      };

      pushHistory();
      setEdges((currentEdges) =>
        addEdge(
          {
            ...connection,
            id: edgeId,
            type: "editableWire",
            data: {
              width,
              bends: connection.source === connection.target ? [makeDefaultBend(baseEdge, nodes)] : [],
            },
          },
          currentEdges,
        ),
      );
    },
    [circuitNodes, edges, gateDelayEnabled, nodes, pushHistory, setEdges],
  );

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => checkConnection(connection, edges, circuitNodes, { gateDelayEnabled }).ok,
    [circuitNodes, edges, gateDelayEnabled],
  );

  const pasteTemplate = useCallback(
    (template: TemplateData, position: { x: number; y: number }) => {
      const minX = Math.min(...template.nodes.map((node) => node.position.x));
      const minY = Math.min(...template.nodes.map((node) => node.position.y));
      const idMap = new Map<string, string>();
      const newNodes = template.nodes.map((node) => {
        const id = `${node.data.type.toLowerCase()}-${Date.now()}-${nextId++}`;
        idMap.set(node.id, id);
        return {
          ...node,
          id,
          selected: false,
          position: { x: position.x + node.position.x - minX, y: position.y + node.position.y - minY },
          data: { ...node.data, id, position: { x: position.x + node.position.x - minX, y: position.y + node.position.y - minY }, rotation: node.data.rotation ?? 0 },
        };
      });
      const newEdges = template.edges
        .filter((edge) => idMap.has(edge.source) && idMap.has(edge.target))
        .map((edge) => ({
          ...edge,
          id: `template-${Date.now()}-${nextId++}`,
          source: idMap.get(edge.source)!,
          target: idMap.get(edge.target)!,
          selected: false,
        }));
      setNodes((current) => [...current, ...newNodes]);
      setEdges((current) => [...current, ...newEdges]);
    },
    [setEdges, setNodes],
  );

  const onDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const templateId = event.dataTransfer.getData("application/ezmod-template");
      if (templateId) {
        const template = customTemplates.find((item) => item.id === templateId);
        if (template) {
          pushHistory();
          pasteTemplate(template, position);
        }
        return;
      }
      const type = event.dataTransfer.getData("application/ezmod-gate") as ComponentType;
      if (!type) return;
      pushHistory();
      setNodes((currentNodes) => [...currentNodes, makeNode(type, position)]);
    },
    [customTemplates, pasteTemplate, pushHistory, screenToFlowPosition, setNodes],
  );

  const onSignalOutputsChange = useCallback(
    (nodeId: string, outputs: SignalOutputConfig[]) => {
      pushHistory();
      setNodes((currentNodes) =>
        currentNodes.map((node) => {
          if (node.id !== nodeId) return node;
          return { ...node, data: { ...node.data, config: { ...node.data.config, outputs } } };
        }),
      );
      setEdges((currentEdges) =>
        currentEdges.filter((edge) => {
          if (edge.source !== nodeId) return true;
          return outputs.some((output) => output.id === edge.sourceHandle);
        }),
      );
    },
    [pushHistory, setEdges, setNodes],
  );

  const onNodeConfigChange = useCallback(
    (nodeId: string, config: CircuitNodeModel["config"]) => {
      const oldNode = circuitNodes.find((node) => node.id === nodeId);
      const nextNode = oldNode ? { ...oldNode, config } : undefined;
      pushHistory();
      setNodes((currentNodes) =>
        currentNodes.map((node) => (node.id === nodeId ? { ...node, data: { ...node.data, config } } : node)),
      );
      if (!oldNode || !nextNode) return;
      setEdges((currentEdges) =>
        currentEdges.filter((edge) => {
          if (edge.source !== nodeId && edge.target !== nodeId) return true;
          const portId = edge.source === nodeId ? edge.sourceHandle : edge.targetHandle;
          if (!portId) return false;
          const oldPort = getPort(oldNode, portId);
          const nextPort = getPort(nextNode, portId);
          return Boolean(oldPort && nextPort && oldPort.width === nextPort.width);
        }),
      );
    },
    [circuitNodes, pushHistory, setEdges, setNodes],
  );

  const onNodeRotationChange = useCallback(
    (nodeId: string, rotation: NonNullable<CircuitNodeModel["rotation"]>) => {
      pushHistory();
      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  rotation,
                },
              }
            : node,
        ),
      );
      setContextMenu(undefined);
    },
    [pushHistory, setNodes],
  );

  const rotateNodeClockwise = useCallback(
    (nodeId: string) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node) return;
      const current = node.data.rotation ?? 0;
      const next = ((current + 90) % 360) as NonNullable<CircuitNodeModel["rotation"]>;
      onNodeRotationChange(nodeId, next);
    },
    [onNodeRotationChange],
  );

  const onClockPauseChange = useCallback(
    (nodeId: string, paused: boolean, holdValue: boolean) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node || node.data.type !== "CLOCK") return;
      pushHistory();
      setNodes((currentNodes) =>
        currentNodes.map((currentNode) =>
          currentNode.id === nodeId
            ? {
                ...currentNode,
                data: {
                  ...currentNode.data,
                  config: {
                    ...currentNode.data.config,
                    clockPaused: paused,
                    clockHoldValue: paused ? holdValue : undefined,
                  },
                },
              }
            : currentNode,
        ),
      );
      if (!paused) {
        setClockPulses((current) => {
          const next = { ...current };
          delete next[nodeId];
          return next;
        });
      }
    },
    [pushHistory, setNodes],
  );

  const onClockNextCycle = useCallback(
    (nodeId: string) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node || node.data.type !== "CLOCK") return;
      const periodMs = Math.max(100, node.data.config?.periodMs ?? 1000);
      pushHistory();
      setNodes((currentNodes) =>
        currentNodes.map((currentNode) =>
          currentNode.id === nodeId
            ? {
                ...currentNode,
                data: {
                  ...currentNode.data,
                  config: {
                    ...currentNode.data.config,
                    clockPaused: true,
                    clockHoldValue: false,
                  },
                },
              }
            : currentNode,
        ),
      );
      setClockPulses((current) => ({ ...current, [nodeId]: { startMs: Date.now(), periodMs } }));
      setNowMs(Date.now());
    },
    [pushHistory, setNodes],
  );

  const onStartWireBranch = useCallback((edge: Edge, bitIndex?: number) => {
    setPendingWireBranch({ edge: edge as CircuitEdge, bitIndex });
    setBranchNotice(undefined);
  }, []);

  const copySelection = useCallback(() => {
    const clipboard = makeClipboardFromSelection();
    if (!clipboard) return;
    clipboardRef.current = clipboard;
    pasteClipboard();
  }, [makeClipboardFromSelection, pasteClipboard]);

  const addSelectionAsTemplate = useCallback(() => {
    const selectedIds = new Set(selectedNodes.map((node) => node.id));
    if (selectedIds.size === 0) return;
    pushHistory();
    const templateNodes = nodes.filter((node) => selectedIds.has(node.id)).map((node) => ({ ...node, selected: false }));
    const templateEdges = edges
      .filter((edge) => selectedIds.has(edge.source) && selectedIds.has(edge.target))
      .map((edge) => ({ ...edge, selected: false }));
    const template: TemplateData = {
      id: `template-${Date.now()}`,
      name: `模组 ${customTemplates.length + 1}`,
      nodeCount: templateNodes.length,
      nodes: templateNodes,
      edges: templateEdges,
    };
    setCustomTemplates((current) => [...current, template]);
  }, [customTemplates.length, edges, nodes, pushHistory, selectedNodes]);

  const copyToClipboard = useCallback(() => {
    const clipboard = makeClipboardFromSelection();
    if (!clipboard) return;
    clipboardRef.current = clipboard;
    setContextMenu(undefined);
  }, [makeClipboardFromSelection]);

  const deleteSelection = useCallback(() => {
    const selectedIds = new Set(nodesRef.current.filter((node) => node.selected).map((node) => node.id));
    const selectedWireIds = new Set(edgesRef.current.filter((edge) => edge.selected).map((edge) => edge.id));
    if (selectedIds.size === 0 && selectedWireIds.size === 0) return;
    pushHistory();
    setNodes((current) => current.filter((node) => !selectedIds.has(node.id)));
    setEdges((current) =>
      current.filter((edge) => !selectedWireIds.has(edge.id) && !selectedIds.has(edge.source) && !selectedIds.has(edge.target)),
    );
    setContextMenu(undefined);
  }, [pushHistory, setEdges, setNodes]);

  const clearPage = useCallback(() => {
    const confirmed = window.confirm("确定要清空当前画布并删除浏览器缓存吗？此操作不可撤销。");
    if (!confirmed) return;
    skipNextPersistRef.current = true;
    clearPersistedEditorState();
    historyRef.current = [];
    clipboardRef.current = undefined;
    setNodes([]);
    setEdges([]);
    setCustomTemplates([]);
    setSequentialState({});
    setClockMemory({});
    setClockPulses({});
    setDelayedOutputs({});
    setPendingGateUpdates({});
    setPendingWireBranch(undefined);
    setBranchNotice(undefined);
    setContextMenu(undefined);
  }, [setEdges, setNodes]);

  const selectNodeOnly = useCallback(
    (nodeId: string) => {
      setNodes((current) => current.map((node) => ({ ...node, selected: node.id === nodeId })));
      setEdges((current) => current.map((edge) => ({ ...edge, selected: false })));
    },
    [setEdges, setNodes],
  );

  const selectEdgeOnly = useCallback(
    (edgeId: string) => {
      setNodes((current) => current.map((node) => ({ ...node, selected: false })));
      setEdges((current) => current.map((edge) => ({ ...edge, selected: edge.id === edgeId })));
    },
    [setEdges, setNodes],
  );

  const openPaneMenu = useCallback(
    (event: ContextMenuEvent) => {
      event.preventDefault();
      setContextMenu({
        kind: "pane",
        x: event.clientX,
        y: event.clientY,
        flowPosition: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
      });
    },
    [screenToFlowPosition],
  );

  const openNodeMenu = useCallback(
    (event: ReactMouseEvent<Element>, node: CircuitFlowNode) => {
      event.preventDefault();
      if (!node.selected) selectNodeOnly(node.id);
      setContextMenu({ kind: "node", x: event.clientX, y: event.clientY, nodeId: node.id });
    },
    [selectNodeOnly],
  );

  const openEdgeMenu = useCallback(
    (event: ReactMouseEvent<Element>, edge: CircuitEdge) => {
      event.preventDefault();
      if (!edge.selected) selectEdgeOnly(edge.id);
      setContextMenu({ kind: "edge", x: event.clientX, y: event.clientY, edgeId: edge.id });
    },
    [selectEdgeOnly],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isInputLike(event.target)) return;
      const modifier = event.ctrlKey || event.metaKey;
      if (!modifier) return;

      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        undo();
      } else if (key === "c") {
        event.preventDefault();
        copyToClipboard();
      } else if (key === "v") {
        event.preventDefault();
        pasteClipboard();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [copyToClipboard, pasteClipboard, undo]);

  const contextEdge = contextMenu?.kind === "edge" ? edges.find((edge) => edge.id === contextMenu.edgeId) : undefined;

  return (
    <div
      className="app-shell"
      style={{ gridTemplateColumns: `${leftSidebarWidth}px 7px minmax(0, 1fr) 7px ${rightSidebarWidth}px` }}
    >
      <Palette customTemplates={customTemplates} />
      <div
        className="sidebar-resizer sidebar-resizer-left"
        role="separator"
        aria-label="调整左侧栏宽度"
        onPointerDown={(event) => startSidebarResize("left", event)}
      />
      <main className="canvas-area" onClick={() => setContextMenu(undefined)}>
        <div className="top-toolbar">
          <label>
            <input type="checkbox" checked={gateDelayEnabled} onChange={(event) => setGateDelayEnabled(event.target.checked)} />
            门时延
          </label>
          <input
            min={0}
            step={0.1}
            type="number"
            value={gateDelayMs / 1000}
            onChange={(event) => setGateDelayMs(effectiveGateDelayMs((Number(event.target.value) || 0) * 1000))}
          />
          <span>s</span>
          <button type="button" onClick={copySelection} disabled={selectedNodes.length === 0}>
            复制选中
          </button>
          <button type="button" onClick={addSelectionAsTemplate} disabled={selectedNodes.length === 0}>
            加入自定义模组
          </button>
          <button type="button" className="danger-button" onClick={clearPage}>
            清空画布
          </button>
          {pendingWireBranch ? (
            <>
              <span className="branch-status">
                {pendingWireBranch.bitIndex === undefined
                  ? "正在从该线接出，请点击目标输入端口"
                  : `正在接出 bit ${pendingWireBranch.bitIndex}，请点击 1 位输入端口`}
              </span>
              {branchNotice ? <span className="branch-status branch-error">{branchNotice}</span> : null}
              <button
                type="button"
                onClick={() => {
                  setPendingWireBranch(undefined);
                  setBranchNotice(undefined);
                }}
              >
                取消线分叉
              </button>
            </>
          ) : null}
        </div>
        {simulation.errors.message ? <div className="canvas-warning">{simulation.errors.message}</div> : null}
        <ReactFlow
          nodes={renderedNodes}
          edges={renderedEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          isValidConnection={isValidConnection}
          onPaneClick={() => setContextMenu(undefined)}
          onPaneContextMenu={openPaneMenu}
          onNodeContextMenu={openNodeMenu}
          onEdgeContextMenu={openEdgeMenu}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
          }}
          onDrop={onDrop}
          fitView
          deleteKeyCode={["Backspace", "Delete"]}
          selectionOnDrag
          panOnDrag={[1, 2]}
          multiSelectionKeyCode={["Shift", "Control", "Meta"]}
        >
          <Background gap={22} color="#d7dce5" />
          <Controls />
        </ReactFlow>
        {contextMenu ? (
          <div
            className="context-menu"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(event) => event.preventDefault()}
          >
            {contextMenu.kind === "pane" ? (
              <>
                <button type="button" onClick={() => pasteClipboard(contextMenu.flowPosition)} disabled={!clipboardRef.current?.nodes.length}>
                  粘贴
                  <span>Ctrl+V</span>
                </button>
              </>
            ) : null}
            {contextMenu.kind === "node" ? (
              <>
                <button type="button" onClick={copyToClipboard}>
                  复制
                  <span>Ctrl+C</span>
                </button>
                <button type="button" onClick={copySelection}>
                  复制一份
                </button>
                <button type="button" onClick={() => rotateNodeClockwise(contextMenu.nodeId)}>
                  顺时针旋转 90°
                </button>
                <button type="button" onClick={addSelectionAsTemplate} disabled={selectedNodes.length === 0}>
                  加入自定义模组
                </button>
                <button type="button" className="danger" onClick={deleteSelection}>
                  删除
                </button>
              </>
            ) : null}
            {contextMenu.kind === "edge" && contextEdge ? (
              <>
                <button type="button" onClick={() => onAddWireBend(contextEdge)}>
                  添加折点
                </button>
                <button type="button" onClick={() => onStartWireBranch(contextEdge)}>
                  分叉整根线
                </button>
                <button type="button" className="danger" onClick={deleteSelection}>
                  删除连线
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </main>
      <div
        className="sidebar-resizer sidebar-resizer-right"
        role="separator"
        aria-label="调整右侧栏宽度"
        onPointerDown={(event) => startSidebarResize("right", event)}
      />
      <Inspector
        selectedNode={selectedNode}
        selectedEdge={selectedEdge}
        simulation={simulation}
        onSignalOutputsChange={onSignalOutputsChange}
        onNodeConfigChange={onNodeConfigChange}
        onNodeRotationChange={onNodeRotationChange}
        onClockPauseChange={onClockPauseChange}
        onClockNextCycle={onClockNextCycle}
        onAddWireBend={onAddWireBend}
        onStartWireBranch={onStartWireBranch}
      />
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <FlowEditor />
    </ReactFlowProvider>
  );
}
