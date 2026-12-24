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
  hiddenIds?: Set<string>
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

  ctx.restore();
};
