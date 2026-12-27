import { ArrowBinding, DrawingElement, PortSide } from "@/app/context/drawing-context";
import { Point, ResizeHandle } from "@/types/canvas";
import { type ClassValue, clsx } from "clsx"
import getStroke from "perfect-freehand";
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

interface Camera {
  x:number;
  y:number;
}

export function pointerEventToCanvasPoint(
  e: React.PointerEvent,
  camera: Camera,
  zoom = 1,
  canvasEl?: HTMLCanvasElement | null
){
  const rect = canvasEl ? canvasEl.getBoundingClientRect() : null;
  const clientX = rect ? e.clientX - rect.left : e.clientX;
  const clientY = rect ? e.clientY - rect.top : e.clientY;
  return{
    x: Math.round((clientX - camera.x) / zoom),
    y: Math.round((clientY - camera.y) / zoom)
  }
}

export const getElementBounds = (el: DrawingElement) => {
  const offsetX = el.dimensions.offsetX || 0;
  const offsetY = el.dimensions.offsetY || 0;

  if ((el.type === "line" || el.type === "arrow") && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
    if (el.type === "arrow" && el.points && el.points.length >= 2) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of el.points) {
        const px = p.x + offsetX;
        const py = p.y + offsetY;
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
      return {
        x: minX,
        y: minY,
        w: Math.max(0, maxX - minX),
        h: Math.max(0, maxY - minY),
      };
    }
    const x1 = el.x1 + offsetX;
    const y1 = el.y1 + offsetY;
    const x2 = el.x2 + offsetX;
    const y2 = el.y2 + offsetY;
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.abs(x2 - x1),
      h: Math.abs(y2 - y1),
    };
  }

  return {
    x: el.dimensions.x + offsetX,
    y: el.dimensions.y + offsetY,
    w: el.dimensions.w,
    h: el.dimensions.h,
  };
};

export const getElementCenter = (el: DrawingElement): Point => {
  const b = getElementBounds(el);
  return {
    x: b.x + b.w / 2,
    y: b.y + b.h / 2,
  };
};

export const rotatePointAround = (
  point: Point,
  center: Point,
  angle: number
): Point => {
  if (!angle) return point;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
};

export const getGroupBounds = (elements: DrawingElement[]) => {
  if (!elements || elements.length === 0) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    const b = getElementBounds(el);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }

  return {
    x: minX,
    y: minY,
    w: Math.max(0, maxX - minX),
    h: Math.max(0, maxY - minY),
  };
};

export const isPointInBounds = (
  point: Point,
  bounds: { x: number; y: number; w: number; h: number },
  tolerance = 4
): boolean => {
  return (
    point.x >= bounds.x - tolerance &&
    point.x <= bounds.x + bounds.w + tolerance &&
    point.y >= bounds.y - tolerance &&
    point.y <= bounds.y + bounds.h + tolerance
  );
};

export const findElementsInRect = (
  a: Point,
  b: Point,
  elements: Map<string, DrawingElement>
): DrawingElement[] => {
  const rx = Math.min(a.x, b.x);
  const ry = Math.min(a.y, b.y);
  const rw = Math.abs(b.x - a.x);
  const rh = Math.abs(b.y - a.y);

  if (rw < 3 && rh < 3) {
    return [];
  }

  const hits: DrawingElement[] = [];
  elements.forEach((el) => {
    if (!el || el.type === "eraser") return;
    const eb = getElementBounds(el);
    const intersects =
      eb.x <= rx + rw &&
      eb.x + eb.w >= rx &&
      eb.y <= ry + rh &&
      eb.y + eb.h >= ry;
    if (intersects) {
      hits.push(el);
    }
  });
  return hits;
};

const distanceToSegment = (p: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
};

export const isPointInElement = (rawPoint: Point, el: DrawingElement, tolerance = 6): boolean => {
  if (!el || el.type === "eraser") {
    return false;
  }

  const point = el.rotation
    ? rotatePointAround(rawPoint, getElementCenter(el), -el.rotation)
    : rawPoint;

  const offsetX = el.dimensions.offsetX || 0;
  const offsetY = el.dimensions.offsetY || 0;
  const strokePad = Math.max(tolerance, (el.options?.lineWidth || 2) / 2 + 4);

  if ((el.type === "line" || el.type === "arrow") && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
    if (el.type === "arrow" && el.points && el.points.length >= 2) {
      for (let i = 0; i < el.points.length - 1; i++) {
        const a = { x: el.points[i].x + offsetX, y: el.points[i].y + offsetY };
        const b = { x: el.points[i + 1].x + offsetX, y: el.points[i + 1].y + offsetY };
        if (distanceToSegment(point, a, b) <= strokePad) {
          return true;
        }
      }
      return false;
    }
    const a = { x: el.x1 + offsetX, y: el.y1 + offsetY };
    const b = { x: el.x2 + offsetX, y: el.y2 + offsetY };
    return distanceToSegment(point, a, b) <= strokePad;
  }

  if (el.type === "brush" && el.points && el.points.length > 0) {
    if (el.points.length === 1) {
      const p0 = { x: el.points[0].x + offsetX, y: el.points[0].y + offsetY };
      return Math.hypot(point.x - p0.x, point.y - p0.y) <= strokePad;
    }
    for (let i = 0; i < el.points.length - 1; i++) {
      const a = { x: el.points[i].x + offsetX, y: el.points[i].y + offsetY };
      const b = { x: el.points[i + 1].x + offsetX, y: el.points[i + 1].y + offsetY };
      if (distanceToSegment(point, a, b) <= strokePad) {
        return true;
      }
    }
    return false;
  }

  const { x, y, w, h } = getElementBounds(el);

  const hasFill = Boolean(el.options?.fillColor && el.options.fillColor !== "transparent");

  if (el.type === "rectangle") {
    if (hasFill) {
      return (
        point.x >= x - tolerance &&
        point.x <= x + w + tolerance &&
        point.y >= y - tolerance &&
        point.y <= y + h + tolerance
      );
    }
    const topLeft = { x, y };
    const topRight = { x: x + w, y };
    const bottomLeft = { x, y: y + h };
    const bottomRight = { x: x + w, y: y + h };
    return (
      distanceToSegment(point, topLeft, topRight) <= strokePad ||
      distanceToSegment(point, topRight, bottomRight) <= strokePad ||
      distanceToSegment(point, bottomRight, bottomLeft) <= strokePad ||
      distanceToSegment(point, bottomLeft, topLeft) <= strokePad
    );
  }

  if (el.type === "diamond") {
    const cx = x + w / 2;
    const cy = y + h / 2;
    if (hasFill) {
      const rx = Math.max(1, Math.abs(w) / 2) + tolerance;
      const ry = Math.max(1, Math.abs(h) / 2) + tolerance;
      return Math.abs(point.x - cx) / rx + Math.abs(point.y - cy) / ry <= 1;
    }
    const top = { x: cx, y };
    const right = { x: x + w, y: cy };
    const bottom = { x: cx, y: y + h };
    const left = { x, y: cy };
    return (
      distanceToSegment(point, top, right) <= strokePad ||
      distanceToSegment(point, right, bottom) <= strokePad ||
      distanceToSegment(point, bottom, left) <= strokePad ||
      distanceToSegment(point, left, top) <= strokePad
    );
  }

  if (el.type === "ellipse") {
    const rx = Math.max(1, Math.abs(w) / 2);
    const ry = Math.max(1, Math.abs(h) / 2);
    const cx = x + w / 2;
    const cy = y + h / 2;
    const dx = point.x - cx;
    const dy = point.y - cy;

    const outerRx = rx + strokePad;
    const outerRy = ry + strokePad;
    const outerNorm = (dx / outerRx) ** 2 + (dy / outerRy) ** 2;
    if (outerNorm > 1) {
      return false;
    }
    if (hasFill) {
      return true;
    }

    const innerRx = rx - strokePad;
    const innerRy = ry - strokePad;
    if (innerRx <= 0 || innerRy <= 0) {
      return true;
    }
    const innerNorm = (dx / innerRx) ** 2 + (dy / innerRy) ** 2;
    return innerNorm >= 1;
  }

  return (
    point.x >= x - tolerance &&
    point.x <= x + w + tolerance &&
    point.y >= y - tolerance &&
    point.y <= y + h + tolerance
  );
};

export const elementFinder = (point: Point, elements: Map<string, DrawingElement>): DrawingElement | null => {
  if (!elements || elements.size === 0) {
    return null;
  }

  const entries = Array.from(elements.entries());
  for (let i = entries.length - 1; i >= 0; i--) {
    const [, el] = entries[i];
    if (isPointInElement(point, el)) {
      return el;
    }
  }

  return null;
};

export const findElementsAlongSegment = (
  a: Point,
  b: Point,
  elements: Map<string, DrawingElement>,
  tolerance = 10
): DrawingElement[] => {
  if (!elements || elements.size === 0) {
    return [];
  }

  const entries = Array.from(elements.entries());
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / 6));
  const hitMap = new Map<string, DrawingElement>();

  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const sample = {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    };

    for (let i = entries.length - 1; i >= 0; i--) {
      const [, el] = entries[i];
      if (!el.locked && isPointInElement(sample, el, tolerance)) {
        if (!hitMap.has(el.id)) {
          hitMap.set(el.id, el);
        }
        break;
      }
    }
  }

  return Array.from(hitMap.values());
};

const MIN_ELEMENT_SIZE = 10;

export const resizeElement = (
  original: DrawingElement,
  handle: ResizeHandle,
  delta: Point,
  preserveAspect = false
): DrawingElement => {
  const offsetX = original.dimensions.offsetX || 0;
  const offsetY = original.dimensions.offsetY || 0;

  if ((original.type === "line" || original.type === "arrow") && original.x1 !== undefined && original.y1 !== undefined && original.x2 !== undefined && original.y2 !== undefined) {
    let x1 = original.x1 + offsetX;
    let y1 = original.y1 + offsetY;
    let x2 = original.x2 + offsetX;
    let y2 = original.y2 + offsetY;

    if (handle === "line-start") {
      x1 += delta.x;
      y1 += delta.y;
    } else if (handle === "line-end") {
      x2 += delta.x;
      y2 += delta.y;
    }

    return {
      ...original,
      x1,
      y1,
      x2,
      y2,
      dimensions: {
        ...original.dimensions,
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.abs(x2 - x1),
        h: Math.abs(y2 - y1),
        offsetX: 0,
        offsetY: 0,
      },
    };
  }

  const origX = original.dimensions.x + offsetX;
  const origY = original.dimensions.y + offsetY;
  const origW = Math.max(1, original.dimensions.w);
  const origH = Math.max(1, original.dimensions.h);

  let newX = origX;
  let newY = origY;
  let newW = origW;
  let newH = origH;

  if (handle.includes("e")) {
    newW = Math.max(MIN_ELEMENT_SIZE, origW + delta.x);
  }
  if (handle.includes("s")) {
    newH = Math.max(MIN_ELEMENT_SIZE, origH + delta.y);
  }
  if (handle.includes("w")) {
    const maxShift = origW - MIN_ELEMENT_SIZE;
    const shift = Math.min(delta.x, maxShift);
    newX = origX + shift;
    newW = origW - shift;
  }
  if (handle.includes("n")) {
    const maxShift = origH - MIN_ELEMENT_SIZE;
    const shift = Math.min(delta.y, maxShift);
    newY = origY + shift;
    newH = origH - shift;
  }

  if (
    preserveAspect &&
    (handle === "nw" || handle === "ne" || handle === "sw" || handle === "se")
  ) {
    const ratio = origW / origH;
    if (newW / newH > ratio) {
      newH = Math.max(MIN_ELEMENT_SIZE, newW / ratio);
    } else {
      newW = Math.max(MIN_ELEMENT_SIZE, newH * ratio);
    }
    if (handle.includes("w")) {
      newX = origX + origW - newW;
    }
    if (handle.includes("n")) {
      newY = origY + origH - newH;
    }
  }

  if (original.type === "text") {
    const origFontSize = original.fontSize || Math.max(10, origH);
    let scale = 1;
    if (handle === "n" || handle === "s") {
      scale = newH / origH;
    } else if (handle === "e" || handle === "w") {
      scale = newW / origW;
    } else {
      scale = Math.max(newW / origW, newH / origH);
    }

    const nextFontSize = Math.max(10, Math.round(origFontSize * scale));
    const appliedScale = nextFontSize / origFontSize;
    newW = Math.max(MIN_ELEMENT_SIZE, Math.round(origW * appliedScale));
    newH = Math.max(MIN_ELEMENT_SIZE, Math.round(origH * appliedScale));

    if (handle.includes("w")) {
      newX = origX + origW - newW;
    } else {
      newX = origX;
    }
    if (handle.includes("n")) {
      newY = origY + origH - newH;
    } else {
      newY = origY;
    }

    return {
      ...original,
      fontSize: nextFontSize,
      dimensions: {
        ...original.dimensions,
        x: newX,
        y: newY,
        w: newW,
        h: newH,
        offsetX: 0,
        offsetY: 0,
      },
    };
  }

  let nextPoints = original.points;
  if (original.type === "brush" && original.points && original.points.length > 0) {
    nextPoints = original.points.map((pt) => ({
      x: newX + ((pt.x + offsetX - origX) / origW) * newW,
      y: newY + ((pt.y + offsetY - origY) / origH) * newH,
    }));
  }

  return {
    ...original,
    points: nextPoints,
    dimensions: {
      ...original.dimensions,
      x: newX,
      y: newY,
      w: newW,
      h: newH,
      offsetX: 0,
      offsetY: 0,
    },
  };
};

export const resizeGroupElements = (
  originals: DrawingElement[],
  origBounds: { x: number; y: number; w: number; h: number },
  handle: ResizeHandle,
  delta: Point,
  preserveAspect = false
): DrawingElement[] => {
  const origX = origBounds.x;
  const origY = origBounds.y;
  const origW = Math.max(1, origBounds.w);
  const origH = Math.max(1, origBounds.h);

  let newX = origX;
  let newY = origY;
  let newW = origW;
  let newH = origH;

  if (handle.includes("e")) {
    newW = Math.max(MIN_ELEMENT_SIZE, origW + delta.x);
  }
  if (handle.includes("s")) {
    newH = Math.max(MIN_ELEMENT_SIZE, origH + delta.y);
  }
  if (handle.includes("w")) {
    const maxShift = origW - MIN_ELEMENT_SIZE;
    const shift = Math.min(delta.x, maxShift);
    newX = origX + shift;
    newW = origW - shift;
  }
  if (handle.includes("n")) {
    const maxShift = origH - MIN_ELEMENT_SIZE;
    const shift = Math.min(delta.y, maxShift);
    newY = origY + shift;
    newH = origH - shift;
  }

  if (
    preserveAspect &&
    (handle === "nw" || handle === "ne" || handle === "sw" || handle === "se")
  ) {
    const ratio = origW / origH;
    if (newW / newH > ratio) {
      newH = Math.max(MIN_ELEMENT_SIZE, newW / ratio);
    } else {
      newW = Math.max(MIN_ELEMENT_SIZE, newH * ratio);
    }
    if (handle.includes("w")) {
      newX = origX + origW - newW;
    }
    if (handle.includes("n")) {
      newY = origY + origH - newH;
    }
  }

  const scaleX = newW / origW;
  const scaleY = newH / origH;

  return originals.map((el) => {
    const ox = el.dimensions.offsetX || 0;
    const oy = el.dimensions.offsetY || 0;

    if (
      (el.type === "line" || el.type === "arrow") &&
      el.x1 !== undefined &&
      el.y1 !== undefined &&
      el.x2 !== undefined &&
      el.y2 !== undefined
    ) {
      const nx1 = newX + (el.x1 + ox - origX) * scaleX;
      const ny1 = newY + (el.y1 + oy - origY) * scaleY;
      const nx2 = newX + (el.x2 + ox - origX) * scaleX;
      const ny2 = newY + (el.y2 + oy - origY) * scaleY;
      return {
        ...el,
        x1: nx1,
        y1: ny1,
        x2: nx2,
        y2: ny2,
        dimensions: {
          ...el.dimensions,
          x: Math.min(nx1, nx2),
          y: Math.min(ny1, ny2),
          w: Math.abs(nx2 - nx1),
          h: Math.abs(ny2 - ny1),
          offsetX: 0,
          offsetY: 0,
        },
      };
    }

    const ex = newX + (el.dimensions.x + ox - origX) * scaleX;
    const ey = newY + (el.dimensions.y + oy - origY) * scaleY;
    const ew = Math.max(4, el.dimensions.w * scaleX);
    const eh = Math.max(4, el.dimensions.h * scaleY);

    let nextPoints = el.points;
    if (el.type === "brush" && el.points) {
      nextPoints = el.points.map((pt) => ({
        x: newX + (pt.x + ox - origX) * scaleX,
        y: newY + (pt.y + oy - origY) * scaleY,
      }));
    }

    const nextFontSize =
      el.type === "text"
        ? Math.max(10, Math.round((el.fontSize || el.dimensions.h || 40) * scaleY))
        : el.fontSize;

    return {
      ...el,
      points: nextPoints,
      fontSize: nextFontSize,
      dimensions: {
        ...el.dimensions,
        x: ex,
        y: ey,
        w: ew,
        h: eh,
        offsetX: 0,
        offsetY: 0,
      },
    };
  });
};

export const rotateGroupElements = (
  originals: DrawingElement[],
  groupCenter: Point,
  deltaAngle: number
): DrawingElement[] => {
  return originals.map((el) => {
    const elCenter = getElementCenter(el);
    const nextCenter = rotatePointAround(elCenter, groupCenter, deltaAngle);
    const dx = nextCenter.x - elCenter.x;
    const dy = nextCenter.y - elCenter.y;

    return {
      ...el,
      rotation: (el.rotation || 0) + deltaAngle,
      dimensions: {
        ...el.dimensions,
        offsetX: (el.dimensions.offsetX || 0) + dx,
        offsetY: (el.dimensions.offsetY || 0) + dy,
      },
    };
  });
};

export interface PartialEraseResult {
  action: "keep" | "update" | "split" | "delete";
  updated?: DrawingElement;
  added?: DrawingElement[];
}

const generateElementId = () =>
  String.fromCharCode(65 + Math.floor(Math.random() * 26)) +
  Date.now() +
  Math.floor(Math.random() * 1000);

const computeBrushBounds = (pts: Point[]) => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX,
    y: minY,
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
  };
};

export const partiallyEraseElement = (
  el: DrawingElement,
  from: Point,
  to: Point,
  radius: number
): PartialEraseResult => {
  if (!el || el.type === "eraser" || el.locked) {
    return { action: "keep" };
  }

  const offsetX = el.dimensions.offsetX || 0;
  const offsetY = el.dimensions.offsetY || 0;

  if (el.type === "brush" && el.points && el.points.length > 0) {
    // Subdivide long segments slightly so fast brush strokes split accurately
    const densePts: Point[] = [];
    for (let i = 0; i < el.points.length; i++) {
      const curr = { x: el.points[i].x + offsetX, y: el.points[i].y + offsetY };
      if (i > 0) {
        const prev = densePts[densePts.length - 1];
        const segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
        if (segLen > 8) {
          const steps = Math.ceil(segLen / 6);
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            densePts.push({
              x: prev.x + (curr.x - prev.x) * t,
              y: prev.y + (curr.y - prev.y) * t,
            });
          }
        }
      }
      densePts.push(curr);
    }

    const segments: Point[][] = [];
    let currentSeg: Point[] = [];
    let hitAny = false;

    for (const pt of densePts) {
      if (distanceToSegment(pt, from, to) <= radius) {
        hitAny = true;
        if (currentSeg.length >= 2) {
          segments.push(currentSeg);
        }
        currentSeg = [];
      } else {
        currentSeg.push(pt);
      }
    }
    if (currentSeg.length >= 2 || (el.points.length === 1 && currentSeg.length === 1)) {
      segments.push(currentSeg);
    }

    if (!hitAny) {
      return { action: "keep" };
    }
    if (segments.length === 0) {
      return { action: "delete" };
    }

    const firstBounds = computeBrushBounds(segments[0]);
    const updated: DrawingElement = {
      ...el,
      points: segments[0],
      dimensions: {
        ...el.dimensions,
        ...firstBounds,
        offsetX: 0,
        offsetY: 0,
      },
    };

    if (segments.length === 1) {
      return { action: "update", updated };
    }

    const added: DrawingElement[] = segments.slice(1).map((seg) => ({
      ...el,
      id: generateElementId(),
      points: seg,
      dimensions: {
        ...el.dimensions,
        ...computeBrushBounds(seg),
        offsetX: 0,
        offsetY: 0,
      },
    }));

    return { action: "split", updated, added };
  }

  if (
    (el.type === "line" || el.type === "arrow") &&
    el.x1 !== undefined &&
    el.y1 !== undefined &&
    el.x2 !== undefined &&
    el.y2 !== undefined
  ) {
    const ax = el.x1 + offsetX;
    const ay = el.y1 + offsetY;
    const bx = el.x2 + offsetX;
    const by = el.y2 + offsetY;
    const totalLen = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(2, Math.ceil(totalLen / 4));

    const spans: { startT: number; endT: number }[] = [];
    let spanStart: number | null = null;
    let hitAny = false;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sample = { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
      if (distanceToSegment(sample, from, to) <= radius) {
        hitAny = true;
        if (spanStart !== null) {
          const prevT = (i - 1) / steps;
          if ((prevT - spanStart) * totalLen >= 4) {
            spans.push({ startT: spanStart, endT: prevT });
          }
          spanStart = null;
        }
      } else if (spanStart === null) {
        spanStart = t;
      }
    }
    if (spanStart !== null && (1 - spanStart) * totalLen >= 4) {
      spans.push({ startT: spanStart, endT: 1 });
    }

    if (!hitAny) {
      return { action: "keep" };
    }
    if (spans.length === 0) {
      return { action: "delete" };
    }

    const makeLine = (id: string, s: { startT: number; endT: number }): DrawingElement => {
      const nx1 = Math.round(ax + (bx - ax) * s.startT);
      const ny1 = Math.round(ay + (by - ay) * s.startT);
      const nx2 = Math.round(ax + (bx - ax) * s.endT);
      const ny2 = Math.round(ay + (by - ay) * s.endT);
      return {
        ...el,
        id,
        x1: nx1,
        y1: ny1,
        x2: nx2,
        y2: ny2,
        dimensions: {
          ...el.dimensions,
          x: Math.min(nx1, nx2),
          y: Math.min(ny1, ny2),
          w: Math.abs(nx2 - nx1),
          h: Math.abs(ny2 - ny1),
          offsetX: 0,
          offsetY: 0,
        },
      };
    };

    const updated = makeLine(el.id, spans[0]);
    if (spans.length === 1) {
      return { action: "update", updated };
    }
    const added = spans.slice(1).map((s) => makeLine(generateElementId(), s));
    return { action: "split", updated, added };
  }

  // Other elements (rectangle, ellipse, text, image): delete if segment touches them
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / 6));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const sample = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    if (isPointInElement(sample, el, radius)) {
      return { action: "delete" };
    }
  }

  return { action: "keep" };
};

const average = (a: number, b:number) => (a + b) / 2

export interface ShapePort {
  elementId: string;
  port: PortSide;
  point: Point;
}

export const getShapePorts = (el: DrawingElement): ShapePort[] => {
  if (
    el.type !== "rectangle" &&
    el.type !== "ellipse" &&
    el.type !== "diamond"
  ) {
    return [];
  }
  const { x, y, w, h } = getElementBounds(el);
  const center = { x: x + w / 2, y: y + h / 2 };
  const rawPorts: { port: PortSide; point: Point }[] = [
    { port: "top", point: { x: x + w / 2, y } },
    { port: "right", point: { x: x + w, y: y + h / 2 } },
    { port: "bottom", point: { x: x + w / 2, y: y + h } },
    { port: "left", point: { x, y: y + h / 2 } },
  ];
  return rawPorts.map((p) => ({
    elementId: el.id,
    port: p.port,
    point: el.rotation ? rotatePointAround(p.point, center, el.rotation) : p.point,
  }));
};

export const findNearestPort = (
  point: Point,
  elements: Map<string, DrawingElement>,
  excludeId?: string,
  maxDist = 18
): ShapePort | null => {
  let best: ShapePort | null = null;
  let bestDist = maxDist;

  elements.forEach((el) => {
    if (!el || el.id === excludeId) return;
    const ports = getShapePorts(el);
    for (const p of ports) {
      const d = Math.hypot(point.x - p.point.x, point.y - p.point.y);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
  });

  return best;
};

export const getPortPointByBinding = (
  binding: ArrowBinding | undefined,
  elements: Map<string, DrawingElement>
): Point | null => {
  if (!binding) return null;
  const target = elements.get(binding.elementId);
  if (!target) return null;
  const ports = getShapePorts(target);
  const match = ports.find((p) => p.port === binding.port);
  return match ? match.point : null;
};

export const computeArrowPath = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  startBinding?: ArrowBinding,
  endBinding?: ArrowBinding
): Point[] | undefined => {
  if (!startBinding && !endBinding) {
    return undefined;
  }

  const LEAD = 24;
  const dirVec = (port?: PortSide, fallbackDx = 0, fallbackDy = 0): Point => {
    if (port === "top") return { x: 0, y: -1 };
    if (port === "bottom") return { x: 0, y: 1 };
    if (port === "left") return { x: -1, y: 0 };
    if (port === "right") return { x: 1, y: 0 };
    if (Math.abs(fallbackDx) >= Math.abs(fallbackDy)) {
      return { x: fallbackDx >= 0 ? 1 : -1, y: 0 };
    }
    return { x: 0, y: fallbackDy >= 0 ? 1 : -1 };
  };

  const sDir = dirVec(startBinding?.port, x2 - x1, y2 - y1);
  const eDir = dirVec(endBinding?.port, x1 - x2, y1 - y2);

  const p1: Point = startBinding
    ? { x: x1 + sDir.x * LEAD, y: y1 + sDir.y * LEAD }
    : { x: x1, y: y1 };
  const p2: Point = endBinding
    ? { x: x2 + eDir.x * LEAD, y: y2 + eDir.y * LEAD }
    : { x: x2, y: y2 };

  const raw: Point[] = [{ x: x1, y: y1 }];
  if (startBinding) raw.push(p1);

  const sHoriz = sDir.x !== 0;
  const eHoriz = eDir.x !== 0;

  if (sHoriz && eHoriz) {
    // Both horizontal: Z-route if facing or U-route if same side
    const midX = (p1.x + p2.x) / 2;
    if (
      (sDir.x > 0 && p2.x >= p1.x) ||
      (sDir.x < 0 && p2.x <= p1.x)
    ) {
      raw.push({ x: midX, y: p1.y }, { x: midX, y: p2.y });
    } else {
      const midY = (p1.y + p2.y) / 2;
      raw.push({ x: p1.x, y: midY }, { x: p2.x, y: midY });
    }
  } else if (!sHoriz && !eHoriz) {
    // Both vertical: Z-route
    const midY = (p1.y + p2.y) / 2;
    if (
      (sDir.y > 0 && p2.y >= p1.y) ||
      (sDir.y < 0 && p2.y <= p1.y)
    ) {
      raw.push({ x: p1.x, y: midY }, { x: p2.x, y: midY });
    } else {
      const midX = (p1.x + p2.x) / 2;
      raw.push({ x: midX, y: p1.y }, { x: midX, y: p2.y });
    }
  } else if (sHoriz && !eHoriz) {
    // Horizontal start -> Vertical end
    const p1InFrontOfStart = !startBinding || (p2.x - p1.x) * sDir.x >= 0;
    const p1OnEntrySideOfEnd = !endBinding || (p1.y - p2.y) * eDir.y >= 0;
    if (p1InFrontOfStart && p1OnEntrySideOfEnd) {
      raw.push({ x: p2.x, y: p1.y });
    } else if (!p1InFrontOfStart && p1OnEntrySideOfEnd) {
      raw.push({ x: p1.x, y: p2.y });
    } else {
      const midX = (p1.x + p2.x) / 2;
      raw.push({ x: midX, y: p1.y }, { x: midX, y: p2.y });
    }
  } else {
    // Vertical start -> Horizontal end
    const p1InFrontOfStart = !startBinding || (p2.y - p1.y) * sDir.y >= 0;
    const p1OnEntrySideOfEnd = !endBinding || (p1.x - p2.x) * eDir.x >= 0;
    if (p1InFrontOfStart && p1OnEntrySideOfEnd) {
      raw.push({ x: p1.x, y: p2.y });
    } else if (!p1InFrontOfStart && p1OnEntrySideOfEnd) {
      raw.push({ x: p2.x, y: p1.y });
    } else {
      const midY = (p1.y + p2.y) / 2;
      raw.push({ x: p1.x, y: midY }, { x: p2.x, y: midY });
    }
  }

  if (endBinding) raw.push(p2);
  raw.push({ x: x2, y: y2 });

  // Clean up duplicate consecutive points and collinear middle points
  const dedup: Point[] = [];
  for (const pt of raw) {
    const last = dedup[dedup.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.5) {
      dedup.push({ x: Math.round(pt.x), y: Math.round(pt.y) });
    }
  }

  const simplified: Point[] = [];
  for (let i = 0; i < dedup.length; i++) {
    const prev = simplified[simplified.length - 1];
    const curr = dedup[i];
    const next = dedup[i + 1];
    if (
      prev &&
      next &&
      ((prev.x === curr.x && curr.x === next.x) ||
        (prev.y === curr.y && curr.y === next.y))
    ) {
      continue;
    }
    simplified.push(curr);
  }

  return simplified.length >= 2 ? simplified : [{ x: x1, y: y1 }, { x: x2, y: y2 }];
};

export const updateBoundArrows = (
  changedIds: Set<string>,
  elementsMap: Map<string, DrawingElement>
): DrawingElement[] => {
  const updatedArrows: DrawingElement[] = [];

  elementsMap.forEach((el) => {
    if (el.type !== "arrow" && el.type !== "line") return;
    const startHit = el.startBinding && changedIds.has(el.startBinding.elementId);
    const endHit = el.endBinding && changedIds.has(el.endBinding.elementId);
    if (!startHit && !endHit) return;

    const ox = el.dimensions.offsetX || 0;
    const oy = el.dimensions.offsetY || 0;
    let x1 = (el.x1 ?? el.dimensions.x) + ox;
    let y1 = (el.y1 ?? el.dimensions.y) + oy;
    let x2 = (el.x2 ?? el.dimensions.x + el.dimensions.w) + ox;
    let y2 = (el.y2 ?? el.dimensions.y + el.dimensions.h) + oy;

    if (startHit) {
      const pt = getPortPointByBinding(el.startBinding, elementsMap);
      if (pt) {
        x1 = pt.x;
        y1 = pt.y;
      }
    }
    if (endHit) {
      const pt = getPortPointByBinding(el.endBinding, elementsMap);
      if (pt) {
        x2 = pt.x;
        y2 = pt.y;
      }
    }

    const routedPoints =
      el.type === "arrow"
        ? computeArrowPath(x1, y1, x2, y2, el.startBinding, el.endBinding)
        : undefined;

    let minX = Math.min(x1, x2);
    let minY = Math.min(y1, y2);
    let maxX = Math.max(x1, x2);
    let maxY = Math.max(y1, y2);
    if (routedPoints) {
      minX = Infinity;
      minY = Infinity;
      maxX = -Infinity;
      maxY = -Infinity;
      for (const p of routedPoints) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }

    const updated: DrawingElement = {
      ...el,
      x1,
      y1,
      x2,
      y2,
      points: routedPoints,
      dimensions: {
        ...el.dimensions,
        x: minX,
        y: minY,
        w: Math.max(0, maxX - minX),
        h: Math.max(0, maxY - minY),
        offsetX: 0,
        offsetY: 0,
      },
    };
    elementsMap.set(updated.id, updated);
    updatedArrows.push(updated);
  });

  return updatedArrows;
};

export const getSvgPathFromStroke = (points: any, closed = true) => {
  const len = points.length

  if (len < 4) {
    return ``
  }

  let a = points[0]
  let b = points[1]
  const c = points[2]

  let result = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(
    2
  )},${b[1].toFixed(2)} ${average(b[0], c[0]).toFixed(2)},${average(
    b[1],
    c[1]
  ).toFixed(2)} T`

  for (let i = 2, max = len - 1; i < max; i++) {
    a = points[i]
    b = points[i + 1]
    result += `${average(a[0], b[0]).toFixed(2)},${average(a[1], b[1]).toFixed(
      2
    )} `
  }

  if (closed) {
    result += 'Z'
  }

  return result
}

export const getPathData = (pts: Point[],options: any) => {
  if(!pts){
    return
  }
  const thickness = options?.lineWidth ? Math.max(2, options.lineWidth) : 5
  
  const outlinePoints = getStroke(pts, {
    size: thickness,
    thinning: 0,
    simulatePressure: false,
    smoothing: 0.65,
    streamline: 0.5,
  })
  const pathData = getSvgPathFromStroke(outlinePoints)

  return pathData
}

export const serializeMap = (map: Map<string, DrawingElement>): string => {
  const obj: Record<string, DrawingElement> = {};
  map.forEach((value, key) => {
    if (value.type !== "image" || typeof value.image === "string") {
      obj[key] = value;
    }
  });
  return JSON.stringify(obj);
};

export const deserializeMap = (str: string): Map<string, DrawingElement> => {
  const obj = JSON.parse(str);
  const map = new Map<string, DrawingElement>();
  Object.keys(obj).forEach(key => {
    map.set(key, obj[key]);
  });
  return map;
};