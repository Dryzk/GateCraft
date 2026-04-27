import { Edge, Node } from "@xyflow/react";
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

const shiftModes: { value: ShiftMode; label: string }[] = [
  { value: "LSL", label: "逻辑左移" },
  { value: "LSR", label: "逻辑右移" },
  { value: "ASR", label: "算术右移" },
  { value: "ROL", label: "循环左移" },
  { value: "ROR", label: "循环右移" },
];

const componentHelp: Record<ComponentType, ComponentHelp> = {
  SIGNAL: {
    summary: "可配置输入源，用来直接产生一位或多位的 0/1/Z/X 信号，常用于给电路提供测试输入。",
    ports: {},
  },
  CLOCK: {
    summary: "周期性时钟源，输出 0/1 方波；完整周期由属性里的周期 ms 决定，也可以暂停并手动推进一个周期。",
    ports: {
      "out-0": "时钟输出。D 触发器和寄存器会在它从 0 变成 1 的上升沿采样输入。",
    },
  },
  AND: {
    summary: "一位与门。只有 A 和 B 都为 1 时，Y 才为 1。",
    ports: {
      "in-0": "输入 A，1 位。",
      "in-1": "输入 B，1 位。",
      "out-0": "输出 Y，结果为 A AND B。",
    },
  },
  OR: {
    summary: "一位或门。A 或 B 任意一个为 1 时，Y 为 1。",
    ports: {
      "in-0": "输入 A，1 位。",
      "in-1": "输入 B，1 位。",
      "out-0": "输出 Y，结果为 A OR B。",
    },
  },
  XOR: {
    summary: "一位异或门。A 和 B 不同时，Y 为 1；相同时，Y 为 0。",
    ports: {
      "in-0": "输入 A，1 位。",
      "in-1": "输入 B，1 位。",
      "out-0": "输出 Y，结果为 A XOR B。",
    },
  },
  XNOR: {
    summary: "一位同或门。A 和 B 相同时，Y 为 1；不同时，Y 为 0。",
    ports: {
      "in-0": "输入 A，1 位。",
      "in-1": "输入 B，1 位。",
      "out-0": "输出 Y，结果为 NOT(A XOR B)。",
    },
  },
  NAND: {
    summary: "一位与非门。先做 A AND B，再把结果取反。",
    ports: {
      "in-0": "输入 A，1 位。",
      "in-1": "输入 B，1 位。",
      "out-0": "输出 Y，结果为 NOT(A AND B)。",
    },
  },
  NOR: {
    summary: "一位或非门。先做 A OR B，再把结果取反。",
    ports: {
      "in-0": "输入 A，1 位。",
      "in-1": "输入 B，1 位。",
      "out-0": "输出 Y，结果为 NOT(A OR B)。",
    },
  },
  NOT: {
    summary: "一位非门，把输入 A 反相后输出到 Y。",
    ports: {
      "in-0": "输入 A，1 位。",
      "out-0": "输出 Y，结果为 NOT A。",
    },
  },
  DFF: {
    summary: "D 触发器。在 CLK 上升沿采样 D，并保持到 Q；适合做一位或多位状态单元。",
    ports: {
      "in-0": "数据输入 D，位宽由属性设置。",
      clk: "时钟输入 CLK，上升沿触发采样。",
      "out-0": "状态输出 Q，保持上一次上升沿采样到的 D。",
    },
  },
  REGISTER: {
    summary: "多位寄存器。在 CLK 上升沿把 D 保存到内部状态，并从 Q 输出。",
    ports: {
      "in-0": "数据输入 D，通常连接一条等宽总线。",
      clk: "时钟输入 CLK，上升沿更新寄存器内容。",
      "out-0": "寄存器输出 Q，位宽与 D 相同。",
    },
  },
  ADDER: {
    summary: "固定宽度二进制加法器，计算 A + B + Cin；Y 是截断后的结果，标志位反映进位、零、负数和补码溢出。",
    ports: {
      "in-0": "加数 A，位宽由属性设置。",
      "in-1": "加数 B，位宽由属性设置。",
      cin: "进位输入 Cin，1 位；为 1 时结果额外加 1。",
      "out-0": "和输出 Y，保留低 width 位。",
      cout: "无符号进位 Cout，最高位向外产生进位时为 1。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
      v: "补码溢出标志 V，有符号加法溢出时为 1。",
    },
  },
  SUBTRACTOR: {
    summary: "固定宽度二进制减法器，计算 A - B - Bin；Y 是截断后的结果，并输出借位和补码标志。",
    ports: {
      "in-0": "被减数 A，位宽由属性设置。",
      "in-1": "减数 B，位宽由属性设置。",
      bin: "借位输入 Bin，1 位；为 1 时结果额外减 1。",
      "out-0": "差输出 Y，保留低 width 位。",
      bout: "无符号借位 Bout，当 A 小于 B + Bin 时为 1。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
      v: "补码溢出标志 V，有符号减法溢出时为 1。",
    },
  },
  NEGATOR: {
    summary: "二补码取负器，计算 -A，也就是按位取反后再加 1。",
    ports: {
      "in-0": "输入 A，位宽由属性设置。",
      "out-0": "输出 Y，结果为 A 的二补码相反数。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
      v: "补码溢出标志 V，最小负数取负仍不可表示时为 1。",
    },
  },
  BITWISE_NOT: {
    summary: "按位取反器，对 A 的每一位分别取反。",
    ports: {
      "in-0": "输入 A，位宽由属性设置。",
      "out-0": "输出 Y，每一位都是 NOT A[i]。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
    },
  },
  BITWISE_AND: {
    summary: "按位与器，对 A 和 B 的每一位分别执行 AND。",
    ports: {
      "in-0": "输入 A，位宽由属性设置。",
      "in-1": "输入 B，必须与 A 等宽。",
      "out-0": "输出 Y，每一位为 A[i] AND B[i]。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
    },
  },
  BITWISE_OR: {
    summary: "按位或器，对 A 和 B 的每一位分别执行 OR。",
    ports: {
      "in-0": "输入 A，位宽由属性设置。",
      "in-1": "输入 B，必须与 A 等宽。",
      "out-0": "输出 Y，每一位为 A[i] OR B[i]。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
    },
  },
  BITWISE_XOR: {
    summary: "按位异或器，对 A 和 B 的每一位分别执行 XOR；两位不同时输出 1。",
    ports: {
      "in-0": "输入 A，位宽由属性设置。",
      "in-1": "输入 B，必须与 A 等宽。",
      "out-0": "输出 Y，每一位为 A[i] XOR B[i]。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
    },
  },
  BITWISE_XNOR: {
    summary: "按位同或器，对 A 和 B 的每一位分别执行 XNOR；两位相同时输出 1。",
    ports: {
      "in-0": "输入 A，位宽由属性设置。",
      "in-1": "输入 B，必须与 A 等宽。",
      "out-0": "输出 Y，每一位为 NOT(A[i] XOR B[i])。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
    },
  },
  SHIFTER: {
    summary: "移位器。A 按 S 指定的位数移动，具体执行逻辑左移、逻辑右移、算术右移或循环移位由属性选择。",
    ports: {
      "in-0": "输入 A，要被移动的数据。",
      shift: "移位量 S，表示移动多少位；端口宽度会随器件位宽自动计算。",
      "out-0": "输出 Y，移位后的结果。",
      cout: "移出位 Cout，记录最后被移出的一位；无移出时为 0。",
      z: "零标志 Z，Y 全为 0 时为 1。",
      n: "负标志 N，等于 Y 的最高位。",
    },
  },
  COMPARATOR: {
    summary: "比较器，同时给出 A 与 B 的相等、无符号大小关系和补码有符号大小关系。",
    ports: {
      "in-0": "输入 A，位宽由属性设置。",
      "in-1": "输入 B，必须与 A 等宽。",
      eq: "相等标志 EQ，A 等于 B 时为 1。",
      ltu: "无符号小于 LTU，把 A/B 当无符号数比较。",
      gtu: "无符号大于 GTU，把 A/B 当无符号数比较。",
      lts: "有符号小于 LTS，把 A/B 当二补码有符号数比较。",
      gts: "有符号大于 GTS，把 A/B 当二补码有符号数比较。",
    },
  },
  TRI_BUFFER: {
    summary: "三态缓冲器。EN=1 时把 A 透传到 Y，EN=0 时输出高阻 Z，可用于多个驱动器共享 Bus。",
    ports: {
      "in-0": "数据输入 A，位宽由属性设置。",
      en: "使能输入 EN，1 位；为 1 透传，为 0 输出 Z，为 X/Z 时输出 X。",
      "out-0": "三态输出 Y，可连接到 Bus 的 D 端口。",
    },
  },
  BUS: {
    summary: "共享总线节点，解析多路三态驱动。全部为 Z 时输出 Z；多个驱动值冲突时对应位输出 X 并提示冲突。",
    ports: {
      "out-0": "总线输出 Y，接收器从这里读取解析后的总线值。",
    },
  },
};

const parseBinary = (text: string, width: number) => {
  const cleaned = text.replace(/[^01ZX]/gi, "").toUpperCase().slice(0, width);
  return normalizeVector(
    Array.from({ length: width }, (_, index) => {
      const char = cleaned[index];
      return char === "Z" || char === "X" ? char : char === "1";
    }),
    width,
  );
};

const getPortHelp = (node: CircuitNode, port: PortDefinition) => {
  if (node.type === "SIGNAL" && port.id.startsWith("out-")) {
    return "信号器输出端口，可在上方配置位宽和值，用来驱动其他器件输入。";
  }

  if (node.type === "BUS" && port.id.startsWith("d-")) {
    return "总线驱动输入端口，通常接三态缓冲器输出；多个 D 端口会逐位解析成总线值。";
  }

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
          <select
            value={node.rotation ?? 0}
            onChange={(event) => onNodeRotationChange(node.id, Number(event.target.value) as NonNullable<CircuitNode["rotation"]>)}
          >
            <option value={0}>0°</option>
            <option value={90}>90°</option>
            <option value={180}>180°</option>
            <option value={270}>270°</option>
          </select>
        </label>

        {node.type === "SIGNAL" ? (
          <>
            <label className="field">
              <span>输出端口数</span>
              <input
                max={64}
                min={1}
                type="number"
                value={signalOutputs.length}
                onChange={(event) => {
                  const count = Math.max(1, Math.min(64, Number(event.target.value) || 1));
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
          <>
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
            <div className="field">
              <span>当前电平</span>
              <strong>{clockOutput ? "1" : "0"}</strong>
            </div>
            <div className="clock-controls">
              <button
                type="button"
                onClick={() => onClockPauseChange(node.id, !node.config?.clockPaused, clockOutput)}
              >
                {node.config?.clockPaused ? "继续运行" : "暂停"}
              </button>
              <button type="button" onClick={() => onClockNextCycle(node.id)}>
                下一周期
              </button>
            </div>
          </>
        ) : null}

        {node.type === "DFF" || node.type === "REGISTER" || isArithmeticUnit(node.type as ComponentType) || isBusUnit(node.type as ComponentType) ? (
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

        {node.type === "BUS" ? (
          <>
            <label className="field">
              <span>驱动端口数</span>
              <input
                max={8}
                min={1}
                type="number"
                value={node.config?.driverCount ?? 4}
                onChange={(event) => onNodeConfigChange(node.id, { ...node.config, driverCount: Math.max(1, Math.min(8, Number(event.target.value) || 4)) })}
              />
            </label>
            <div className="field">
              <span>总线值</span>
              <strong>{formatBitVector(values.outputs["out-0"], getNodeWidth(node))}</strong>
            </div>
            {conflictBits.length > 0 ? (
              <div className="error-banner">冲突位：{conflictBits.map((bit) => `bit ${bit}`).join(", ")}</div>
            ) : null}
          </>
        ) : null}

        {node.type === "SHIFTER" ? (
          <label className="field">
            <span>移位模式</span>
            <select
              value={node.config?.shiftMode ?? "LSL"}
              onChange={(event) => onNodeConfigChange(node.id, { ...node.config, shiftMode: event.target.value as ShiftMode })}
            >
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
