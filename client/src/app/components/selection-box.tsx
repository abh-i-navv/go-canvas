import { getElementBounds, getGroupBounds } from "@/lib/utils";
import { Point, ResizeHandle } from "@/types/canvas";
import { DrawingElement } from "../context/drawing-context";

export interface HandleDescriptor {
  handle: ResizeHandle;
  x: number;
  y: number;
  cursor: string;
}

const SELECTION_COLOR = "#4f46e5";
const HANDLE_SIZE = 8;
const HANDLE_HIT_RADIUS = 8;
const BOX_PADDING = 4;

export const getHandlePositions = (el: DrawingElement): HandleDescriptor[] => {
  const offsetX = el.dimensions.offsetX || 0;
  const offsetY = el.dimensions.offsetY || 0;

  if (
    el.type === "line" &&
    el.x1 !== undefined &&
    el.y1 !== undefined &&
    el.x2 !== undefined &&
    el.y2 !== undefined
  ) {
    return [
      {
        handle: "line-start",
        x: el.x1 + offsetX,
        y: el.y1 + offsetY,
        cursor: "grab",
      },
      {
        handle: "line-end",
        x: el.x2 + offsetX,
        y: el.y2 + offsetY,
        cursor: "grab",
      },
    ];
  }

  const { x, y, w, h } = getElementBounds(el);
  const left = x - BOX_PADDING;
  const top = y - BOX_PADDING;
  const right = x + w + BOX_PADDING;
  const bottom = y + h + BOX_PADDING;
  const midX = (left + right) / 2;
  const midY = (top + bottom) / 2;

  return [
    { handle: "nw", x: left, y: top, cursor: "nwse-resize" },
    { handle: "n", x: midX, y: top, cursor: "ns-resize" },
    { handle: "ne", x: right, y: top, cursor: "nesw-resize" },
    { handle: "e", x: right, y: midY, cursor: "ew-resize" },
    { handle: "se", x: right, y: bottom, cursor: "nwse-resize" },
    { handle: "s", x: midX, y: bottom, cursor: "ns-resize" },
    { handle: "sw", x: left, y: bottom, cursor: "nesw-resize" },
    { handle: "w", x: left, y: midY, cursor: "ew-resize" },
  ];
};

export const getResizeHandleAtPoint = (
  point: Point,
  el: DrawingElement | null | undefined
): HandleDescriptor | null => {
  if (!el) {
    return null;
  }

  const handles = getHandlePositions(el);
  for (const descriptor of handles) {
    if (
      Math.abs(point.x - descriptor.x) <= HANDLE_HIT_RADIUS &&
      Math.abs(point.y - descriptor.y) <= HANDLE_HIT_RADIUS
    ) {
      return descriptor;
    }
  }

  return null;
};

export const getGroupHandlePositions = (bounds: {
  x: number;
  y: number;
  w: number;
  h: number;
}): HandleDescriptor[] => {
  const left = bounds.x - BOX_PADDING;
  const top = bounds.y - BOX_PADDING;
  const right = bounds.x + bounds.w + BOX_PADDING;
  const bottom = bounds.y + bounds.h + BOX_PADDING;
  const midX = (left + right) / 2;
  const midY = (top + bottom) / 2;

  return [
    { handle: "nw", x: left, y: top, cursor: "nwse-resize" },
    { handle: "n", x: midX, y: top, cursor: "ns-resize" },
    { handle: "ne", x: right, y: top, cursor: "nesw-resize" },
    { handle: "e", x: right, y: midY, cursor: "ew-resize" },
    { handle: "se", x: right, y: bottom, cursor: "nwse-resize" },
    { handle: "s", x: midX, y: bottom, cursor: "ns-resize" },
    { handle: "sw", x: left, y: bottom, cursor: "nesw-resize" },
    { handle: "w", x: left, y: midY, cursor: "ew-resize" },
  ];
};

export const getGroupResizeHandleAtPoint = (
  point: Point,
  bounds: { x: number; y: number; w: number; h: number }
): HandleDescriptor | null => {
  const handles = getGroupHandlePositions(bounds);
  for (const descriptor of handles) {
    if (
      Math.abs(point.x - descriptor.x) <= HANDLE_HIT_RADIUS &&
      Math.abs(point.y - descriptor.y) <= HANDLE_HIT_RADIUS
    ) {
      return descriptor;
    }
  }
  return null;
};

export const drawGroupSelectionOverlay = (
  ctx: CanvasRenderingContext2D,
  elements: DrawingElement[]
) => {
  if (!elements || elements.length === 0) return;

  const bounds = getGroupBounds(elements);
  const handles = getGroupHandlePositions(bounds);

  ctx.save();

  // Subtle dashed outlines around individual group members
  ctx.strokeStyle = "rgba(79, 70, 229, 0.35)";
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  for (const el of elements) {
    const eb = getElementBounds(el);
    ctx.strokeRect(eb.x - 2, eb.y - 2, eb.w + 4, eb.h + 4);
  }
  ctx.setLineDash([]);

  // Outer group bounding box
  const left = bounds.x - BOX_PADDING;
  const top = bounds.y - BOX_PADDING;
  const width = bounds.w + BOX_PADDING * 2;
  const height = bounds.h + BOX_PADDING * 2;

  ctx.strokeStyle = SELECTION_COLOR;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, 6);
  ctx.stroke();

  const half = HANDLE_SIZE / 2;
  for (const hnd of handles) {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = SELECTION_COLOR;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(hnd.x - half, hnd.y - half, HANDLE_SIZE, HANDLE_SIZE, 2.5);
    ctx.fill();
    ctx.stroke();
  }

  const label = `${elements.length} items · ${Math.round(bounds.w)} × ${Math.round(bounds.h)}`;
  ctx.font = "500 11px ui-sans-serif, system-ui, sans-serif";
  const textMetrics = ctx.measureText(label);
  const pillW = textMetrics.width + 12;
  const pillH = 20;
  const pillX = left + width / 2 - pillW / 2;
  const pillY = top + height + 10;

  ctx.fillStyle = SELECTION_COLOR;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 5);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5);

  ctx.restore();
};

export const drawSelectionNetOverlay = (
  ctx: CanvasRenderingContext2D,
  origin: Point,
  current: Point
) => {
  const x = Math.min(origin.x, current.x);
  const y = Math.min(origin.y, current.y);
  const w = Math.abs(current.x - origin.x);
  const h = Math.abs(current.y - origin.y);

  ctx.save();
  ctx.fillStyle = "rgba(79, 70, 229, 0.08)";
  ctx.strokeStyle = SELECTION_COLOR;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
};

export const drawSelectionOverlay = (
  ctx: CanvasRenderingContext2D,
  el: DrawingElement
) => {
  if (!el) {
    return;
  }

  const handles = getHandlePositions(el);
  const { x, y, w, h } = getElementBounds(el);

  ctx.save();

  if (el.type === "line" && handles.length === 2) {
    ctx.strokeStyle = SELECTION_COLOR;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(handles[0].x, handles[0].y);
    ctx.lineTo(handles[1].x, handles[1].y);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const hnd of handles) {
      ctx.beginPath();
      ctx.arc(hnd.x, hnd.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = SELECTION_COLOR;
      ctx.stroke();
    }
  } else {
    const left = x - BOX_PADDING;
    const top = y - BOX_PADDING;
    const width = w + BOX_PADDING * 2;
    const height = h + BOX_PADDING * 2;

    ctx.strokeStyle = SELECTION_COLOR;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(left, top, width, height, 6);
    ctx.stroke();

    const half = HANDLE_SIZE / 2;
    for (const hnd of handles) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = SELECTION_COLOR;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(hnd.x - half, hnd.y - half, HANDLE_SIZE, HANDLE_SIZE, 2.5);
      ctx.fill();
      ctx.stroke();
    }

    // Dimension badge below selection box
    const label = `${Math.round(w)} × ${Math.round(h)}`;
    ctx.font = "500 11px ui-sans-serif, system-ui, sans-serif";
    const textMetrics = ctx.measureText(label);
    const pillW = textMetrics.width + 12;
    const pillH = 20;
    const pillX = left + width / 2 - pillW / 2;
    const pillY = top + height + 10;

    ctx.fillStyle = SELECTION_COLOR;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 5);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  }

  ctx.restore();
};

export const drawDeletePreviewOverlay = (
  ctx: CanvasRenderingContext2D,
  el: DrawingElement
) => {
  if (!el) {
    return;
  }

  const offsetX = el.dimensions.offsetX || 0;
  const offsetY = el.dimensions.offsetY || 0;
  const DELETE_COLOR = "#ef4444";

  ctx.save();
  ctx.strokeStyle = DELETE_COLOR;
  ctx.fillStyle = "rgba(239, 68, 68, 0.1)";

  if (
    el.type === "line" &&
    el.x1 !== undefined &&
    el.y1 !== undefined &&
    el.x2 !== undefined &&
    el.y2 !== undefined
  ) {
    const x1 = el.x1 + offsetX;
    const y1 = el.y1 + offsetY;
    const x2 = el.x2 + offsetX;
    const y2 = el.y2 + offsetY;

    ctx.lineCap = "round";
    ctx.lineWidth = (el.options?.lineWidth || 3) + 8;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else {
    const { x, y, w, h } = getElementBounds(el);
    const pad = 5;
    const left = x - pad;
    const top = y - pad;
    const width = w + pad * 2;
    const height = h + pad * 2;

    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);

    if (el.type === "ellipse") {
      ctx.beginPath();
      ctx.ellipse(
        left + width / 2,
        top + height / 2,
        Math.max(1, width / 2),
        Math.max(1, height / 2),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.roundRect(left, top, width, height, 4);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
};
