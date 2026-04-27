import { Edge, Node } from "@xyflow/react";
import { CircuitNode, GateType, SimulationResult, gateLabels, inputCountForGate } from "../types";

type CircuitNodeData = CircuitNode & Record<string, unknown>;

type Props = {
  selectedNode?: Node<CircuitNodeData, "circuit">;
  selectedEdge?: Edge;
  simulation: SimulationResult;
  onSignalOutputsChange: (nodeId: string, outputs: boolean[]) => void;
};

const bit = (value: boolean | undefined) => (value ? "1" : "0");

export function Inspector({ selectedNode, selectedEdge, simulation, onSignalOutputsChange }: Props) {
  if (selectedNode) {
    const node = selectedNode.data;
    const values = simulation.nodeValues[node.id] ?? { inputs: {}, outputs: {} };
    const outputs = node.config?.outputs ?? [false];

    return (
      <aside className="sidebar inspector">
        <h2>属性</h2>
        <div className="field">
          <span>类型</span>
          <strong>{gateLabels[node.type as GateType]}</strong>
        </div>

        {node.type === "SIGNAL" ? (
          <>
            <label className="field">
              <span>输出个数</span>
              <input
                max={8}
                min={1}
                type="number"
                value={outputs.length}
                onChange={(event) => {
                  const count = Math.max(1, Math.min(8, Number(event.target.value) || 1));
                  const next = Array.from({ length: count }, (_, index) => outputs[index] ?? false);
                  onSignalOutputsChange(node.id, next);
                }}
              />
            </label>
            <div className="switch-list">
              {outputs.map((value, index) => (
                <label className="switch-row" key={index}>
                  <span>out-{index}</span>
                  <button
                    className={`bit-toggle ${value ? "on" : ""}`}
                    type="button"
                    onClick={() => {
                      const next = [...outputs];
                      next[index] = !next[index];
                      onSignalOutputsChange(node.id, next);
                    }}
                  >
                    {value ? "1" : "0"}
                  </button>
                </label>
              ))}
            </div>
          </>
        ) : (
          <>
            <h3>输入</h3>
            {Array.from({ length: inputCountForGate(node.type) }, (_, index) => (
              <div className="field compact" key={index}>
                <span>in-{index}</span>
                <strong>{bit(values.inputs[`in-${index}`])}</strong>
              </div>
            ))}
          </>
        )}

        <h3>输出</h3>
        {Object.entries(values.outputs).map(([port, value]) => (
          <div className="field compact" key={port}>
            <span>{port}</span>
            <strong>{bit(value)}</strong>
          </div>
        ))}
      </aside>
    );
  }

  if (selectedEdge) {
    const value = simulation.wireValues[selectedEdge.id];
    return (
      <aside className="sidebar inspector">
        <h2>连线</h2>
        <div className="field">
          <span>来源</span>
          <strong>
            {selectedEdge.source}.{selectedEdge.sourceHandle}
          </strong>
        </div>
        <div className="field">
          <span>目标</span>
          <strong>
            {selectedEdge.target}.{selectedEdge.targetHandle}
          </strong>
        </div>
        <div className="field">
          <span>信号</span>
          <strong>{bit(value)}</strong>
        </div>
      </aside>
    );
  }

  return (
    <aside className="sidebar inspector">
      <h2>属性</h2>
      <p className="empty-state">选择一个部件或连线查看状态。按 Delete 删除选中对象。</p>
      {simulation.errors.message ? <div className="error-banner">{simulation.errors.message}</div> : null}
    </aside>
  );
}
