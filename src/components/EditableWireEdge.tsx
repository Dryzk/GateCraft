import { BaseEdge, EdgeLabelRenderer, EdgeProps, useStore } from "@xyflow/react";
import { MouseEvent, PointerEvent, useMemo } from "react";

export type WireBend = { x: number; y: number };

export type WireEdgeData = {
  width: number;
  bitIndex?: number;
  sourceWireId?: string;
  bends?: WireBend[];
  onBendChange?: (edgeId: string, bendIndex: number, bend: WireBend) => void;
};

const orthogonalPoints = (sourceX: number, sourceY: number, targetX: number, targetY: number, bends: WireBend[]) => {
  if (bends.length === 0) {
    const midX = (sourceX + targetX) / 2;
    return [
      { x: sourceX, y: sourceY },
      { x: midX, y: sourceY },
      { x: midX, y: targetY },
      { x: targetX, y: targetY },
    ];
  }

  const points = [{ x: sourceX, y: sourceY }];
  let previous = points[0];
  bends.forEach((bend) => {
    points.push({ x: bend.x, y: previous.y }, bend);
    previous = bend;
  });
  points.push({ x: targetX, y: previous.y }, { x: targetX, y: targetY });
  return points;
};

const makePath = (points: WireBend[]) => {
  return points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x},${point.y}`).join(" ");
};

const pathMidpoint = (points: WireBend[]) => points[Math.floor((points.length - 1) / 2)];

export function EditableWireEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
  markerEnd,
  label,
  selected,
  data,
}: EdgeProps) {
  const zoom = useStore((store) => store.transform[2]);
  const edgeData = data as WireEdgeData | undefined;
  const bends = edgeData?.bends ?? [];
  const points = useMemo(() => orthogonalPoints(sourceX, sourceY, targetX, targetY, bends), [bends, sourceX, sourceY, targetX, targetY]);
  const labelPoint = pathMidpoint(points);
  const path = useMemo(() => makePath(points), [points]);

  const stopEvent = (event: MouseEvent<HTMLElement | SVGElement> | PointerEvent<HTMLElement | SVGElement>) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const onPointerDown = (event: PointerEvent<SVGGElement>, bend: WireBend, bendIndex: number) => {
    stopEvent(event);

    const pointerId = event.pointerId;
    const startClient = { x: event.clientX, y: event.clientY };
    const startBend = { ...bend };

    try {
      event.currentTarget.setPointerCapture(pointerId);
    } catch {
      // Some browsers can reject capture if the pointer is already gone.
    }

    document.body.style.cursor = "grabbing";

    const onMove = (moveEvent: globalThis.PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      moveEvent.stopPropagation();
      edgeData?.onBendChange?.(id, bendIndex, {
        x: startBend.x + (moveEvent.clientX - startClient.x) / zoom,
        y: startBend.y + (moveEvent.clientY - startClient.y) / zoom,
      });
    };

    const onUp = (upEvent: globalThis.PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      upEvent.preventDefault();
      upEvent.stopPropagation();
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };

    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
  };

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          ...style,
          strokeDasharray: "none",
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }}
      />
      {bends.map((bend, index) => (
        <g
          className="wire-bend-control nodrag nopan"
          key={`${id}-bend-${index}`}
          onClick={stopEvent}
          onPointerDown={(event) => onPointerDown(event, bend, index)}
          transform={`translate(${bend.x} ${bend.y})`}
        >
          <circle className="wire-bend-hit" r={12} />
          <circle className={`wire-bend-dot ${selected ? "selected" : ""}`} r={5} />
        </g>
      ))}
      <EdgeLabelRenderer>
        <div
          className={`wire-value-label nodrag nopan ${selected ? "selected" : ""}`}
          style={{
            transform: `translate(-50%, -50%) translate(${labelPoint.x}px, ${labelPoint.y}px)`,
          }}
        >
          {label}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
