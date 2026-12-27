import { Shape } from "@/shape";
import { DrawingElement } from "../context/drawing-context";
import { Point } from "@/types/canvas";
import {
  drawGroupSelectionOverlay,
  drawSelectionNetOverlay,
  drawSelectionOverlay,
} from "./selection-box";

export const RenderCanvas = (
  canvas: HTMLCanvasElement,
  options: any,
  elements: Map<string, DrawingElement>,
  camera: Point,
  selectedEle?: DrawingElement[] | DrawingElement,
  dimmedIds?: Set<string>,
  zoom = 1,
  selectionNet?: { origin: Point; current: Point } | null,
  hiddenIds?: Set<string>,
  snapPort?: Point | null
) => {
  const ctx = canvas.getContext("2d");
  const generator = new Shape(ctx, options);

  if (!ctx) {
    return;
  }

  const dpr =
    typeof window !== "undefined" ? Math.min(3, window.devicePixelRatio || 1) : 1;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(camera.x, camera.y);
  ctx.scale(zoom, zoom);
  generator.draw(elements, dimmedIds, hiddenIds);

  if (selectedEle) {
    const rawList = Array.isArray(selectedEle) ? selectedEle : [selectedEle];
    const liveList: DrawingElement[] = [];
    for (const item of rawList) {
      if (item) {
        liveList.push(elements.get(item.id) ?? item);
      }
    }
    if (liveList.length === 1) {
      drawSelectionOverlay(ctx, liveList[0]);
    } else if (liveList.length > 1) {
      drawGroupSelectionOverlay(ctx, liveList);
    }
  }

  if (selectionNet) {
    drawSelectionNetOverlay(ctx, selectionNet.origin, selectionNet.current);
  }

  if (snapPort) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(snapPort.x, snapPort.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(79, 70, 229, 0.2)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(snapPort.x, snapPort.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#4f46e5";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
};
