import { Edge, Node } from "@xyflow/react";
import {
  CircuitNode,
  ComponentType,
  SignalOutputConfig,
  SimulationResult,
  bitVectorToBinary,
  componentLabels,
  defaultSignalOutput,
  formatBitVector,
  getNodeWidth,
  getPortsForNode,
  normalizeVector,
} from "../types";

type CircuitNodeData = CircuitNode & Record<string, unknown>;

type Props = {
  selectedNode?: Node<CircuitNodeData, "circuit">;
  selectedEdge?: Edge;
  simulation: SimulationResult;
  onSignalOutputsChange: (nodeId: string, outputs: SignalOutputConfig[]) => void;
  onNodeConfigChange: (nodeId: string, config: CircuitNode["config"]) => void;
  onAddWireBend: (edge: Edge) => void;
  onStartWireBranch: (edge: Edge, bitIndex?: number) => void;
};

const parseBinary = (text: string, width: number) => {
  const cleaned = text.replace(/[^01]/g, "").slice(0, width);
  return normalizeVector(
    Array.from({ length: width }, (_, index) => cleaned[index] === "1"),
    width,
  );
};

export function Inspector({
  selectedNode,
  selectedEdge,
  simulation,
  onSignalOutputsChange,
  onNodeConfigChange,
  onAddWireBend,
  onStartWireBranch,
}: Props) {
  if (selectedNode) {
    const node = selectedNode.data;
    const values = simulation.nodeValues[node.id] ?? { inputs: {}, outputs: {} };
    const ports = getPortsForNode(node);
    const signalOutputs = node.config?.outputs?.length ? node.config.outputs : [defaultSignalOutput()];

    return (
      <aside className="sidebar inspector">
        <h2>属性</h2>
        <div className="field">
          <span>类型</span>
          <strong>{componentLabels[node.type as ComponentType]}</strong>
        </div>

        {node.type === "SIGNAL" ? (
          <>
            <label className="field">
              <span>输出端口数</span>
              <input
                max={8}
                min={1}
                type="number"
                value={signalOutputs.length}
                onChange={(event) => {
                  const count = Math.max(1, Math.min(8, Number(event.target.value) || 1));
                  const next = Array.from({ length: count }, (_, index) => {
                    return signalOutputs[index] ?? defaultSignalOutput(`out-${index}`);
                  }).map((output, index) => ({ ...output, id: `out-${index}` }));
                  onSignalOutputsChange(node.id, next);
                }}
              />
            </label>
            <div className="signal-config-list">
              {signalOutputs.map((output, index) => (
                <div className="signal-config" key={output.id || index}>
                  <strong>out-{index}</strong>
                  <label>
                    位宽
                    <input
                      max={32}
                      min={1}
                      type="number"
                      value={output.width}
                      onChange={(event) => {
                        const width = Math.max(1, Math.min(32, Number(event.target.value) || 1));
                        const next = [...signalOutputs];
                        next[index] = { ...output, id: `out-${index}`, width, value: normalizeVector(output.value, width) };
                        onSignalOutputsChange(node.id, next);
                      }}
                    />
                  </label>
                  <label>
                    二进制值
                    <input
                      value={bitVectorToBinary(output.value, output.width)}
                      onChange={(event) => {
                        const next = [...signalOutputs];
                        next[index] = { ...output, id: `out-${index}`, value: parseBinary(event.target.value, output.width) };
                        onSignalOutputsChange(node.id, next);
                      }}
                    />
                  </label>
                </div>
              ))}
            </div>
          </>
        ) : null}

        {node.type === "CLOCK" ? (
          <label className="field">
            <span>周期 ms</span>
            <input
              min={100}
              step={100}
              type="number"
              value={node.config?.periodMs ?? 1000}
              onChange={(event) => onNodeConfigChange(node.id, { ...node.config, periodMs: Math.max(100, Number(event.target.value) || 1000) })}
            />
          </label>
        ) : null}

        {node.type === "DFF" || node.type === "REGISTER" ? (
          <label className="field">
            <span>位宽</span>
            <input
              max={32}
              min={1}
              type="number"
              value={getNodeWidth(node)}
              onChange={(event) => {
                const width = Math.max(1, Math.min(32, Number(event.target.value) || 1));
                onNodeConfigChange(node.id, { ...node.config, width, state: normalizeVector(node.config?.state, width) });
              }}
            />
          </label>
        ) : null}

        <h3>端口</h3>
        {ports.map((port) => {
          const value = port.direction === "input" ? values.inputs[port.id] : values.outputs[port.id];
          return (
            <div className="field compact" key={port.id}>
              <span>
                {port.label} · {port.width} 位
              </span>
              <strong>{formatBitVector(value, port.width)}</strong>
            </div>
          );
        })}
      </aside>
    );
  }

  if (selectedEdge) {
    const value = simulation.wireValues[selectedEdge.id];
    const width = Number(selectedEdge.data?.width ?? value?.length ?? 1);
    return (
      <aside className="sidebar inspector">
        <h2>连线</h2>
        <div className="field">
          <span>线宽</span>
          <strong>{width} 位</strong>
        </div>
        <div className="field">
          <span>当前值</span>
          <strong>{formatBitVector(value, width)}</strong>
        </div>
        <div className="field">
          <span>来源端口</span>
          <strong>
            {selectedEdge.source}.{selectedEdge.sourceHandle}
          </strong>
        </div>
        <div className="field">
          <span>目标端口</span>
          <strong>
            {selectedEdge.target}.{selectedEdge.targetHandle}
          </strong>
        </div>
        <button className="wide-action" type="button" onClick={() => onStartWireBranch(selectedEdge)}>
          分叉整根线
        </button>
        <button className="wide-action" type="button" onClick={() => onAddWireBend(selectedEdge)}>
          添加折点
        </button>
        {width > 1 ? (
          <>
            <h3>接出某一位</h3>
            <div className="bit-tap-grid">
              {Array.from({ length: width }, (_, index) => (
                <button type="button" key={index} onClick={() => onStartWireBranch(selectedEdge, index)}>
                  接出 bit {index}
                </button>
              ))}
            </div>
          </>
        ) : null}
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
