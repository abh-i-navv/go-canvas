import { Shape } from "@/shape";
import { DrawingElement } from "../context/drawing-context";
import { Point } from "@/types/canvas";
import { drawSelectionOverlay } from "./selection-box";

export const RenderCanvas = (
  canvas: HTMLCanvasElement,
  options: any,
  elements: Map<string, DrawingElement>,
  camera: Point,
  selectedEle?: DrawingElement[] | DrawingElement,
  dimmedIds?: Set<string>,
  zoom = 1
) => {
  const ctx = canvas.getContext("2d");
  const generator = new Shape(ctx, options);

  if (!ctx) {
    return;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(camera.x, camera.y);
  ctx.scale(zoom, zoom);
  generator.draw(elements, dimmedIds);

  if (selectedEle) {
    const list = Array.isArray(selectedEle) ? selectedEle : [selectedEle];
    for (const item of list) {
      if (item) {
        const liveEl = elements.get(item.id) ?? item;
        drawSelectionOverlay(ctx, liveEl);
      }
    }
  }

  ctx.restore();
};
