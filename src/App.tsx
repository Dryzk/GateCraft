import {
  Background,
  Connection,
  Controls,
  Edge,
  MarkerType,
  Node,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { DragEvent, useCallback, useMemo } from "react";
import { CircuitNode } from "./components/CircuitNode";
import { Inspector } from "./components/Inspector";
import { Palette } from "./components/Palette";
import { canConnect } from "./connectionRules";
import { simulateCircuit } from "./simulation";
import { CircuitNode as CircuitNodeModel, GateType } from "./types";

const nodeTypes = { circuit: CircuitNode };
type CircuitNodeData = CircuitNodeModel & Record<string, unknown>;
type CircuitFlowNode = Node<CircuitNodeData, "circuit">;

const starterNodes: CircuitFlowNode[] = [
  {
    id: "signal-1",
    type: "circuit",
    position: { x: 80, y: 120 },
    data: { id: "signal-1", type: "SIGNAL", position: { x: 80, y: 120 }, config: { outputs: [true, false] } },
  },
  {
    id: "and-1",
    type: "circuit",
    position: { x: 360, y: 130 },
    data: { id: "and-1", type: "AND", position: { x: 360, y: 130 } },
  },
];

let nextId = 1;

function makeNode(type: GateType, position: { x: number; y: number }): CircuitFlowNode {
  const id = `${type.toLowerCase()}-${Date.now()}-${nextId++}`;
  return {
    id,
    type: "circuit",
    position,
    data: {
      id,
      type,
      position,
      config: type === "SIGNAL" ? { outputs: [false] } : undefined,
    },
  };
}

function FlowEditor() {
  const [nodes, setNodes, onNodesChange] = useNodesState<CircuitFlowNode>(starterNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const { screenToFlowPosition } = useReactFlow();

  const circuitNodes = useMemo(
    () =>
      nodes.map((node) => ({
        ...node.data,
        position: node.position,
      })),
    [nodes],
  );

  const circuitWires = useMemo(
    () =>
      edges.map((edge) => ({
        id: edge.id,
        fromNodeId: edge.source,
        fromPortId: edge.sourceHandle ?? "out-0",
        toNodeId: edge.target,
        toPortId: edge.targetHandle ?? "in-0",
      })),
    [edges],
  );

  const simulation = useMemo(() => simulateCircuit(circuitNodes, circuitWires), [circuitNodes, circuitWires]);
  const errorNodeIds = useMemo(() => new Set(simulation.errors.cycleNodeIds), [simulation.errors.cycleNodeIds]);
  const errorEdgeIds = useMemo(() => new Set(simulation.errors.cycleWireIds), [simulation.errors.cycleWireIds]);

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
        },
      })),
    [errorNodeIds, nodes, simulation.nodeValues],
  );

  const renderedEdges: Edge[] = useMemo(
    () =>
      edges.map((edge) => {
        const value = simulation.wireValues[edge.id];
        const isError = errorEdgeIds.has(edge.id);
        return {
          ...edge,
          animated: value && !isError,
          label: value ? "1" : "0",
          markerEnd: { type: MarkerType.ArrowClosed },
          style: {
            stroke: isError ? "#ef4444" : value ? "#13a66b" : "#8b95a7",
            strokeWidth: 2.5,
          },
          labelStyle: {
            fill: isError ? "#b91c1c" : value ? "#0f7a4f" : "#566176",
            fontWeight: 700,
          },
        };
      }),
    [edges, errorEdgeIds, simulation.wireValues],
  );

  const selectedNode = nodes.find((node) => node.selected);
  const selectedEdge = edges.find((edge) => edge.selected);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!canConnect(connection, edges)) return;

      setEdges((currentEdges) =>
        addEdge(
          {
            ...connection,
            id: `${connection.source}:${connection.sourceHandle}->${connection.target}:${connection.targetHandle}`,
            type: "smoothstep",
          },
          currentEdges,
        ),
      );
    },
    [edges, setEdges],
  );

  const isValidConnection = useCallback((connection: Connection | Edge) => canConnect(connection, edges), [edges]);

  const onDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const type = event.dataTransfer.getData("application/ezmod-gate") as GateType;
      if (!type) return;
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      setNodes((currentNodes) => [...currentNodes, makeNode(type, position)]);
    },
    [screenToFlowPosition, setNodes],
  );

  const onSignalOutputsChange = useCallback(
    (nodeId: string, outputs: boolean[]) => {
      setNodes((currentNodes) =>
        currentNodes.map((node) => {
          if (node.id !== nodeId) return node;
          return {
            ...node,
            data: {
              ...node.data,
              config: { outputs },
            },
          };
        }),
      );
      setEdges((currentEdges) =>
        currentEdges.filter((edge) => {
          if (edge.source !== nodeId) return true;
          const outputIndex = Number((edge.sourceHandle ?? "out-0").split("-")[1] ?? 0);
          return outputIndex < outputs.length;
        }),
      );
    },
    [setEdges, setNodes],
  );

  return (
    <div className="app-shell">
      <Palette />
      <main className="canvas-area">
        {simulation.errors.message ? <div className="canvas-warning">{simulation.errors.message}</div> : null}
        <ReactFlow
          nodes={renderedNodes}
          edges={renderedEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          isValidConnection={isValidConnection}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
          }}
          onDrop={onDrop}
          fitView
          deleteKeyCode={["Backspace", "Delete"]}
        >
          <Background gap={22} color="#d7dce5" />
          <Controls />
        </ReactFlow>
      </main>
      <Inspector
        selectedNode={selectedNode}
        selectedEdge={selectedEdge}
        simulation={simulation}
        onSignalOutputsChange={onSignalOutputsChange}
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
