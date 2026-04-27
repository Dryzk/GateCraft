import { Edge, Node } from "@xyflow/react";
import { useEffect, useState } from "react";
import {
  CircuitNode,
  ComponentType,
  PortDefinition,
  ShiftMode,
  SignalOutputConfig,
  SimulationResult,
  bitVectorToBinary,
  componentLabels,
  defaultSignalOutput,
  formatBitVector,
  getNodeWidth,
  getPortsForNode,
  isArithmeticUnit,
  isBusUnit,
  normalizeVector,
} from "../types";

type CircuitNodeData = CircuitNode & Record<string, unknown>;

type Props = {
  selectedNode?: Node<CircuitNodeData, "circuit">;
  selectedEdge?: Edge;
  simulation: SimulationResult;
  onSignalOutputsChange: (nodeId: string, outputs: SignalOutputConfig[]) => void;
  onNodeConfigChange: (nodeId: string, config: CircuitNode["config"]) => void;
  onNodeRotationChange: (nodeId: string, rotation: NonNullable<CircuitNode["rotation"]>) => void;
  onClockPauseChange: (nodeId: string, paused: boolean, holdValue: boolean) => void;
  onClockNextCycle: (nodeId: string) => void;
  onAddWireBend: (edge: Edge) => void;
  onStartWireBranch: (edge: Edge, bitIndex?: number) => void;
};

type ComponentHelp = {
  summary: string;
  ports: Record<string, string>;
};

type TextNumberInputProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  onValidChange: (value: number) => void;
  suffix?: string;
};

const shiftModes: { value: ShiftMode; label: string }[] = [
  { value: "LSL", label: "逻辑左移" },
  { value: "LSR", label: "逻辑右移" },
  { value: "ASR", label: "算术右移" },
  { value: "ROL", label: "循环左移" },
  { value: "ROR", label: "循环右移" },
];

const componentHelp: Record<ComponentType, ComponentHelp> = {
  SIGNAL: { summary: "可配置输入源，用来直接产生一位或多位的 0/1/Z/X 信号。", ports: {} },
  CLOCK: { summary: "周期性时钟源，可暂停，也可手动推进一个周期。", ports: { "out-0": "时钟输出，供触发器和寄存器采样。" } },
  AND: { summary: "一位与门。A 和 B 都为 1 时，Y 为 1。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "输出 A AND B。" } },
  OR: { summary: "一位或门。A 或 B 任意为 1 时，Y 为 1。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "输出 A OR B。" } },
  XOR: { summary: "一位异或门。A 和 B 不同时，Y 为 1。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "输出 A XOR B。" } },
  XNOR: { summary: "一位同或门。A 和 B 相同时，Y 为 1。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "输出 NOT(A XOR B)。" } },
  NAND: { summary: "一位与非门。先做与，再取反。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "输出 NOT(A AND B)。" } },
  NOR: { summary: "一位或非门。先做或，再取反。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "输出 NOT(A OR B)。" } },
  NOT: { summary: "一位非门，把输入 A 反相后输出。", ports: { "in-0": "输入 A。", "out-0": "输出 NOT A。" } },
  DFF: { summary: "D 触发器，在 CLK 上升沿采样 D 到 Q。", ports: { "in-0": "数据输入 D。", clk: "时钟输入，上升沿采样。", "out-0": "状态输出 Q。" } },
  REGISTER: { summary: "多位寄存器，在 CLK 上升沿保存 D 并从 Q 输出。", ports: { "in-0": "数据输入 D。", clk: "时钟输入。", "out-0": "寄存器输出 Q。" } },
  ADDER: { summary: "固定宽度加法器，计算 A + B + Cin。", ports: { "in-0": "加数 A。", "in-1": "加数 B。", cin: "进位输入。", "out-0": "和输出 Y。", cout: "无符号进位。", z: "零标志。", n: "负标志。", v: "补码溢出标志。" } },
  SUBTRACTOR: { summary: "固定宽度减法器，计算 A - B - Bin。", ports: { "in-0": "被减数 A。", "in-1": "减数 B。", bin: "借位输入。", "out-0": "差输出 Y。", bout: "无符号借位。", z: "零标志。", n: "负标志。", v: "补码溢出标志。" } },
  NEGATOR: { summary: "二补码取负器，计算 -A。", ports: { "in-0": "输入 A。", "out-0": "输出 -A。", z: "零标志。", n: "负标志。", v: "补码溢出标志。" } },
  BITWISE_NOT: { summary: "按位取反器。", ports: { "in-0": "输入 A。", "out-0": "逐位取反输出。", z: "零标志。", n: "负标志。" } },
  BITWISE_AND: { summary: "按位与器。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "逐位 AND 输出。", z: "零标志。", n: "负标志。" } },
  BITWISE_OR: { summary: "按位或器。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "逐位 OR 输出。", z: "零标志。", n: "负标志。" } },
  BITWISE_XOR: { summary: "按位异或器。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "逐位 XOR 输出。", z: "零标志。", n: "负标志。" } },
  BITWISE_XNOR: { summary: "按位同或器。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", "out-0": "逐位 XNOR 输出。", z: "零标志。", n: "负标志。" } },
  SHIFTER: { summary: "移位器，A 按 S 指定的位数移动。", ports: { "in-0": "待移位数据。", shift: "移位量。", "out-0": "移位结果。", cout: "移出位。", z: "零标志。", n: "负标志。" } },
  COMPARATOR: { summary: "比较器，同时输出无符号和有符号比较结果。", ports: { "in-0": "输入 A。", "in-1": "输入 B。", eq: "相等。", ltu: "无符号小于。", gtu: "无符号大于。", lts: "有符号小于。", gts: "有符号大于。" } },
  TRI_BUFFER: { summary: "三态缓冲器。EN=1 透传，EN=0 输出 Z。", ports: { "in-0": "数据输入 A。", en: "使能输入。", "out-0": "三态输出 Y。" } },
  BUS: { summary: "共享总线节点，解析多路三态驱动，冲突时输出 X。", ports: { "out-0": "总线解析输出。" } },
};

function validateIntegerText(text: string, min: number, max: number) {
  if (!/^\d+$/.test(text)) return "请输入整数";
  const value = Number(text);
  if (value < min || value > max) return `范围必须是 ${min} ~ ${max}`;
  return undefined;
}

function TextNumberInput({ label, value, min, max, onValidChange, suffix }: TextNumberInputProps) {
  const [draft, setDraft] = useState(String(value));
  const error = validateIntegerText(draft, min, max);

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  return (
    <label className="field field-with-error">
      <span>{label}</span>
      <div className="field-input-stack">
        <div className="inline-input">
          <input
            inputMode="numeric"
            value={draft}
            onChange={(event) => {
              const nextDraft = event.target.value.trim();
              setDraft(nextDraft);
              if (!validateIntegerText(nextDraft, min, max)) onValidChange(Number(nextDraft));
            }}
          />
          {suffix ? <em>{suffix}</em> : null}
        </div>
        {error ? <small className="input-error">{error}</small> : null}
      </div>
    </label>
  );
}

function BinaryInput({ value, width, onValidChange }: { value: SignalOutputConfig["value"]; width: number; onValidChange: (text: string) => void }) {
  const [draft, setDraft] = useState(bitVectorToBinary(value, width));
  const normalizedDraft = draft.toUpperCase();
  const error = !/^[01ZX]*$/i.test(draft)
    ? "只能输入 0 / 1 / Z / X"
    : normalizedDraft.length !== width
      ? `位数必须正好是 ${width} 位`
      : undefined;

  useEffect(() => {
    setDraft(bitVectorToBinary(value, width));
  }, [value, width]);

  return (
    <label>
      二进制值
      <input
        value={draft}
        onChange={(event) => {
          const nextDraft = event.target.value.trim().toUpperCase();
          setDraft(nextDraft);
          if (/^[01ZX]*$/i.test(nextDraft) && nextDraft.length === width) onValidChange(nextDraft);
        }}
      />
      {error ? <small className="input-error">{error}</small> : null}
    </label>
  );
}

const parseBinary = (text: string, width: number) =>
  normalizeVector(
    Array.from({ length: width }, (_, index) => {
      const char = text[index];
      return char === "Z" || char === "X" ? char : char === "1";
    }),
    width,
  );

const getPortHelp = (node: CircuitNode, port: PortDefinition) => {
  if (node.type === "SIGNAL" && port.id.startsWith("out-")) return "信号器输出端口，可配置位宽和值，用来驱动其他器件输入。";
  if (node.type === "BUS" && port.id.startsWith("d-")) return "总线驱动输入，通常接三态缓冲器输出。";
  return componentHelp[node.type].ports[port.id] ?? `${port.label} 端口，${port.direction === "input" ? "输入" : "输出"}方向，位宽为 ${port.width}。`;
};

export function Inspector({
  selectedNode,
  selectedEdge,
  simulation,
  onSignalOutputsChange,
  onNodeConfigChange,
  onNodeRotationChange,
  onClockPauseChange,
  onClockNextCycle,
  onAddWireBend,
  onStartWireBranch,
}: Props) {
  if (selectedNode) {
    const node = selectedNode.data;
    const values = simulation.nodeValues[node.id] ?? { inputs: {}, outputs: {} };
    const ports = getPortsForNode(node);
    const signalOutputs = node.config?.outputs?.length ? node.config.outputs : [defaultSignalOutput()];
    const conflictBits = simulation.errors.conflictBits?.[node.id] ?? [];
    const help = componentHelp[node.type as ComponentType];
    const clockOutput = values.outputs["out-0"]?.[0] === "1";

    return (
      <aside className="sidebar inspector">
        <h2>属性</h2>
        <div className="field">
          <span>类型</span>
          <strong>{componentLabels[node.type as ComponentType]}</strong>
        </div>
        <label className="field">
          <span>旋转</span>
          <select value={node.rotation ?? 0} onChange={(event) => onNodeRotationChange(node.id, Number(event.target.value) as NonNullable<CircuitNode["rotation"]>)}>
            <option value={0}>0°</option>
            <option value={90}>90°</option>
            <option value={180}>180°</option>
            <option value={270}>270°</option>
          </select>
        </label>

        {node.type === "SIGNAL" ? (
          <>
            <TextNumberInput
              label="输出端口数"
              min={1}
              max={64}
              value={signalOutputs.length}
              onValidChange={(count) => {
                const next = Array.from({ length: count }, (_, index) => signalOutputs[index] ?? defaultSignalOutput(`out-${index}`)).map((output, index) => ({
                  ...output,
                  id: `out-${index}`,
                }));
                onSignalOutputsChange(node.id, next);
              }}
            />
            <div className="signal-config-list">
              {signalOutputs.map((output, index) => (
                <div className="signal-config" key={output.id || index}>
                  <strong>out-{index}</strong>
                  <TextNumberInput
                    label="位宽"
                    min={1}
                    max={32}
                    value={output.width}
                    onValidChange={(width) => {
                      const next = [...signalOutputs];
                      next[index] = { ...output, id: `out-${index}`, width, value: normalizeVector(output.value, width) };
                      onSignalOutputsChange(node.id, next);
                    }}
                  />
                  <BinaryInput
                    value={output.value}
                    width={output.width}
                    onValidChange={(text) => {
                      const next = [...signalOutputs];
                      next[index] = { ...output, id: `out-${index}`, value: parseBinary(text, output.width) };
                      onSignalOutputsChange(node.id, next);
                    }}
                  />
                </div>
              ))}
            </div>
          </>
        ) : null}

        {node.type === "CLOCK" ? (
          <>
            <TextNumberInput
              label="周期"
              min={100}
              max={60000}
              suffix="ms"
              value={node.config?.periodMs ?? 1000}
              onValidChange={(periodMs) => onNodeConfigChange(node.id, { ...node.config, periodMs })}
            />
            <div className="field">
              <span>当前电平</span>
              <strong>{clockOutput ? "1" : "0"}</strong>
            </div>
            <div className="clock-controls">
              <button type="button" onClick={() => onClockPauseChange(node.id, !node.config?.clockPaused, clockOutput)}>
                {node.config?.clockPaused ? "继续运行" : "暂停"}
              </button>
              <button type="button" onClick={() => onClockNextCycle(node.id)}>
                下一周期
              </button>
            </div>
          </>
        ) : null}

        {node.type === "DFF" || node.type === "REGISTER" || isArithmeticUnit(node.type as ComponentType) || isBusUnit(node.type as ComponentType) ? (
          <TextNumberInput
            label="位宽"
            min={1}
            max={32}
            value={getNodeWidth(node)}
            onValidChange={(width) => onNodeConfigChange(node.id, { ...node.config, width, state: normalizeVector(node.config?.state, width) })}
          />
        ) : null}

        {node.type === "BUS" ? (
          <>
            <TextNumberInput
              label="驱动端口数"
              min={1}
              max={8}
              value={node.config?.driverCount ?? 4}
              onValidChange={(driverCount) => onNodeConfigChange(node.id, { ...node.config, driverCount })}
            />
            <div className="field">
              <span>总线值</span>
              <strong>{formatBitVector(values.outputs["out-0"], getNodeWidth(node))}</strong>
            </div>
            {conflictBits.length > 0 ? <div className="error-banner">冲突位：{conflictBits.map((bit) => `bit ${bit}`).join(", ")}</div> : null}
          </>
        ) : null}

        {node.type === "SHIFTER" ? (
          <label className="field">
            <span>移位模式</span>
            <select value={node.config?.shiftMode ?? "LSL"} onChange={(event) => onNodeConfigChange(node.id, { ...node.config, shiftMode: event.target.value as ShiftMode })}>
              {shiftModes.map((mode) => (
                <option key={mode.value} value={mode.value}>
                  {mode.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <h3>端口</h3>
        {ports.map((port) => {
          const value = port.direction === "input" ? values.inputs[port.id] : values.outputs[port.id];
          return (
            <div className="field compact" key={port.id}>
              <span>
                {port.label} / {port.width} 位
              </span>
              <strong>{formatBitVector(value, port.width)}</strong>
            </div>
          );
        })}

        <section className="help-panel">
          <h3>器件说明</h3>
          <p>{help.summary}</p>
          <h3>端口说明</h3>
          <div className="port-help-list">
            {ports.map((port) => (
              <div className="port-help-item" key={port.id}>
                <strong>
                  {port.label} · {port.direction === "input" ? "输入" : "输出"} · {port.width} 位
                </strong>
                <span>{getPortHelp(node, port)}</span>
              </div>
            ))}
          </div>
        </section>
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
