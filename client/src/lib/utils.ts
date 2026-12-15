import { DrawingElement } from "@/app/context/drawing-context";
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

export function pointerEventToCanvasPoint(e: React.PointerEvent, camera: Camera){
  return{
    x: Math.round(e.clientX) - camera.x,
    y: Math.round(e.clientY) - camera.y
  }
}

export const getElementBounds = (el: DrawingElement) => {
  const offsetX = el.dimensions.offsetX || 0;
  const offsetY = el.dimensions.offsetY || 0;

  if (el.type === "line" && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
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

export const isPointInElement = (point: Point, el: DrawingElement, tolerance = 6): boolean => {
  if (!el || el.type === "eraser") {
    return false;
  }

  const offsetX = el.dimensions.offsetX || 0;
  const offsetY = el.dimensions.offsetY || 0;
  const strokePad = Math.max(tolerance, (el.options?.lineWidth || 2) / 2 + 4);

  if (el.type === "line" && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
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

  if (el.type === "rectangle") {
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
      if (isPointInElement(sample, el, tolerance)) {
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

  if (original.type === "line" && original.x1 !== undefined && original.y1 !== undefined && original.x2 !== undefined && original.y2 !== undefined) {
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

const average = (a: number, b:number) => (a + b) / 2

export function getSvgPathFromStroke(points: any, closed = true) {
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
  const thickness=  options.lineWidth >5 ? options.lineWidth : 5
  
  const outlinePoints = getStroke(pts,{size: thickness})
  const pathData = getSvgPathFromStroke(outlinePoints)

  return pathData
}

export const serializeMap = (map: Map<string, DrawingElement>): string => {
  const obj: Record<string, DrawingElement> = {};
  map.forEach((value, key) => {
    if(value.type !== "image"){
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