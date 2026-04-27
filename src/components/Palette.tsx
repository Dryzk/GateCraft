import { ComponentType, componentLabels } from "../types";

export type CustomTemplate = {
  id: string;
  name: string;
  nodeCount: number;
};

type Props = {
  customTemplates: CustomTemplate[];
};

const groups: { title: string; items: { type: ComponentType; description: string }[] }[] = [
  {
    title: "输入源",
    items: [
      { type: "SIGNAL", description: "多位输入" },
      { type: "CLOCK", description: "可控时钟" },
    ],
  },
  {
    title: "组合逻辑",
    items: [
      { type: "AND", description: "与门" },
      { type: "OR", description: "或门" },
      { type: "XOR", description: "异或门" },
      { type: "XNOR", description: "同或门" },
      { type: "NAND", description: "与非门" },
      { type: "NOR", description: "或非门" },
      { type: "NOT", description: "非门" },
    ],
  },
  {
    title: "算术单元",
    items: [
      { type: "ADDER", description: "加法器" },
      { type: "SUBTRACTOR", description: "减法器" },
      { type: "NEGATOR", description: "取负器" },
      { type: "BITWISE_NOT", description: "按位取反" },
      { type: "BITWISE_AND", description: "按位与" },
      { type: "BITWISE_OR", description: "按位或" },
      { type: "BITWISE_XOR", description: "按位异或" },
      { type: "BITWISE_XNOR", description: "按位同或" },
      { type: "SHIFTER", description: "移位器" },
      { type: "COMPARATOR", description: "比较器" },
    ],
  },
  {
    title: "总线 / 连接",
    items: [
      { type: "POINT", description: "中转点" },
      { type: "BUS", description: "共享总线" },
      { type: "TRI_BUFFER", description: "三态缓冲" },
    ],
  },
  {
    title: "时序元件",
    items: [
      { type: "DFF", description: "D 触发器" },
      { type: "REGISTER", description: "寄存器" },
    ],
  },
];

function PartIcon({ type }: { type: ComponentType }) {
  if (type === "POINT") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <path d="M4 14 H16 M26 14 H38" />
        <circle cx="21" cy="14" r="5" />
      </svg>
    );
  }
  if (type === "CLOCK") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <path d="M4 22 H10 V8 H18 V22 H26 V8 H34 V22 H39" />
      </svg>
    );
  }
  if (type === "SIGNAL") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <circle cx="10" cy="14" r="5" />
        <path d="M15 14 H38 M24 8 V20" />
      </svg>
    );
  }
  if (type === "BUS") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <path d="M6 9 H36 M6 14 H36 M6 19 H36" />
        <path d="M12 5 V23 M30 5 V23" />
      </svg>
    );
  }
  if (type === "TRI_BUFFER") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <path d="M5 14 H12 M12 6 L12 22 L29 14 Z M29 14 H38 M20 23 V27" />
        <circle cx="20" cy="23" r="2" />
      </svg>
    );
  }
  if (type === "DFF" || type === "REGISTER") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <rect x="8" y="5" width="26" height="18" rx="2" />
        <path d="M8 12 H2 M8 18 H2 M34 14 H40 M8 18 L13 21 L8 24" />
      </svg>
    );
  }
  if (type === "ADDER" || type === "SUBTRACTOR") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <path d="M6 6 H26 L36 14 L26 22 H6 L12 14 Z" />
        <path d="M14 14 H24 M19 9 V19" />
        {type === "SUBTRACTOR" ? <path d="M27 14 H33" /> : null}
      </svg>
    );
  }
  if (type === "SHIFTER") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <rect x="7" y="6" width="28" height="16" rx="2" />
        <path d="M12 14 H28 M24 10 L29 14 L24 18" />
      </svg>
    );
  }
  if (type === "COMPARATOR") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <rect x="7" y="6" width="28" height="16" rx="2" />
        <path d="M15 10 L10 14 L15 18 M27 10 L32 14 L27 18 M18 11 H24 M18 17 H24" />
      </svg>
    );
  }
  if (type.startsWith("BITWISE") || type === "NEGATOR") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <rect x="7" y="6" width="28" height="16" rx="2" />
        <path d="M12 14 H30" />
        {type === "NEGATOR" ? <path d="M21 9 V19" /> : null}
        {type === "BITWISE_XOR" || type === "BITWISE_XNOR" ? <path d="M14 10 L28 18 M28 10 L14 18" /> : null}
      </svg>
    );
  }
  if (type === "NOT") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <path d="M5 14 H13 M13 6 L13 22 L29 14 Z M33 14 H39" />
        <circle cx="31" cy="14" r="2.5" />
      </svg>
    );
  }
  if (type === "OR" || type === "NOR" || type === "XOR" || type === "XNOR") {
    const inverted = type === "NOR" || type === "XNOR";
    const exclusive = type === "XOR" || type === "XNOR";
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <path d="M4 9 H15 M4 19 H15" />
        {exclusive ? <path d="M10 5 C15 11 15 17 10 23" /> : null}
        <path d="M13 5 C23 7 30 10 36 14 C30 18 23 21 13 23 C18 17 18 11 13 5 Z" />
        <path d={inverted ? "M37 14 H40" : "M36 14 H40"} />
        {inverted ? <circle cx="34" cy="14" r="2.5" /> : null}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 42 28" aria-hidden="true">
      <path d="M5 9 H15 M5 19 H15 M15 5 H25 A9 9 0 0 1 25 23 H15 Z M34 14 H39" />
      {type === "NAND" ? <circle cx="32" cy="14" r="2.5" /> : null}
    </svg>
  );
}

export function Palette({ customTemplates }: Props) {
  return (
    <aside className="sidebar palette">
      <div className="panel-heading">
        <h1>ezMOD</h1>
        <p>拖动元器件到画布</p>
      </div>
      <div className="palette-list">
        {groups.map((group) => (
          <section className="palette-group" key={group.title}>
            <h2>{group.title}</h2>
            <div className="palette-grid">
              {group.items.map((item) => (
                <div
                  className="palette-item"
                  draggable
                  key={item.type}
                  title={`${componentLabels[item.type]}：${item.description}`}
                  onDragStart={(event) => {
                    event.dataTransfer.setData("application/ezmod-gate", item.type);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                >
                  <span className="part-icon">
                    <PartIcon type={item.type} />
                  </span>
                  <strong>{componentLabels[item.type]}</strong>
                  <span>{item.description}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
        {customTemplates.length > 0 ? (
          <section className="palette-group">
            <h2>自定义模组</h2>
            <div className="palette-grid">
              {customTemplates.map((template) => (
                <div
                  className="palette-item"
                  draggable
                  key={template.id}
                  onDragStart={(event) => {
                    event.dataTransfer.setData("application/ezmod-template", template.id);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                >
                  <span className="part-icon module-icon">{template.nodeCount}</span>
                  <strong>{template.name}</strong>
                  <span>当前会话内模组</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </aside>
  );
}
