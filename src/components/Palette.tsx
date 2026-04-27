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
      { type: "SIGNAL", description: "可配置多位输入" },
      { type: "CLOCK", description: "0101 时钟" },
    ],
  },
  {
    title: "组合逻辑",
    items: [
      { type: "AND", description: "1 位与门" },
      { type: "OR", description: "1 位或门" },
      { type: "NAND", description: "1 位与非" },
      { type: "NOR", description: "1 位或非" },
      { type: "NOT", description: "1 位非门" },
    ],
  },
  {
    title: "时序元件",
    items: [
      { type: "DFF", description: "上升沿采样" },
      { type: "REGISTER", description: "多位寄存器" },
    ],
  },
];

function PartIcon({ type }: { type: ComponentType }) {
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
  if (type === "DFF" || type === "REGISTER") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <rect x="8" y="5" width="26" height="18" rx="2" />
        <path d="M8 12 H2 M8 18 H2 M34 14 H40 M8 18 L13 21 L8 24" />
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
  if (type === "OR" || type === "NOR") {
    return (
      <svg viewBox="0 0 42 28" aria-hidden="true">
        <path d="M4 9 H15 M4 19 H15" />
        <path d="M13 5 C23 7 30 10 36 14 C30 18 23 21 13 23 C18 17 18 11 13 5 Z" />
        <path d="M36 14 H39" />
        {type === "NOR" ? <circle cx="34" cy="14" r="2.5" /> : null}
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
            {group.items.map((item) => (
              <div
                className="palette-item"
                draggable
                key={item.type}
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
          </section>
        ))}
        {customTemplates.length > 0 ? (
          <section className="palette-group">
            <h2>自定义模组</h2>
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
          </section>
        ) : null}
      </div>
    </aside>
  );
}
