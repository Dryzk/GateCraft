import { GateType, gateLabels } from "../types";

const items: GateType[] = ["SIGNAL", "AND", "OR", "NAND", "NOR", "NOT"];

export function Palette() {
  return (
    <aside className="sidebar palette">
      <div className="panel-heading">
        <h1>ezMOD</h1>
        <p>拖动部件到画布</p>
      </div>
      <div className="palette-list">
        {items.map((type) => (
          <div
            className="palette-item"
            draggable
            key={type}
            onDragStart={(event) => {
              event.dataTransfer.setData("application/ezmod-gate", type);
              event.dataTransfer.effectAllowed = "move";
            }}
          >
            <strong>{gateLabels[type]}</strong>
            <span>{type === "SIGNAL" ? "自定义 0/1 输入源" : "逻辑门"}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
