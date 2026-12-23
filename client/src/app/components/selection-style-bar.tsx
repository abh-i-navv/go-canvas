"use client"

import { Copy, Trash2 } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { SliderRange, SliderThumb, SliderTrack } from "@radix-ui/react-slider";
import { useEffect, useRef, useState } from "react";
import { DrawingElement, useDrawingContext } from "../context/drawing-context";
import { RealtimeClient } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";

const COLOR_PRESETS = ["#18181b", "#4f46e5", "#2563eb", "#059669", "#d97706", "#dc2626"];
const WIDTH_PRESETS = [2, 4, 8, 12];
const FONT_PRESETS = [24, 36, 48, 64];

interface SelectionStyleBarProps {
  element: DrawingElement;
  socket?: RealtimeClient;
  boardId?: string;
}

export const SelectionStyleBar = ({
  element,
  socket,
  boardId,
}: SelectionStyleBarProps) => {
  const {
    elements,
    updateElement,
    addElement,
    removeElement,
    setSelection,
    recordAction,
  } = useDrawingContext();

  const liveElement = elements.get(element.id) ?? element;
  const currentColor = liveElement.options?.strokeStyle || "#000000";
  const currentWidth = liveElement.options?.lineWidth || 3;
  const currentFontSize = liveElement.fontSize || Math.round(liveElement.dimensions.h) || 40;
  const [showCustomWidth, setShowCustomWidth] = useState(false);
  const customWidthRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showCustomWidth) return;
    const onOutside = (e: PointerEvent) => {
      if (customWidthRef.current && !customWidthRef.current.contains(e.target as Node)) {
        setShowCustomWidth(false);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [showCustomWidth]);

  const applyUpdate = (next: DrawingElement) => {
    recordAction({ type: "update", before: liveElement, after: next });
    updateElement(next.id, next);
    setSelection(next);
    if (socket && boardId) {
      socket.emit("update-board", { boardId, data: next });
    }
  };

  const handleColorChange = (nextColor: string) => {
    const next: DrawingElement = {
      ...liveElement,
      options: {
        ...(liveElement.options || {}),
        strokeStyle: nextColor,
      },
    };
    applyUpdate(next);
  };

  const handleWidthChange = (nextWidth: number) => {
    const next: DrawingElement = {
      ...liveElement,
      options: {
        ...(liveElement.options || {}),
        lineWidth: nextWidth,
      },
    };
    applyUpdate(next);
  };

  const handleFontSizeChange = (nextSize: number) => {
    const prevSize = liveElement.fontSize || Math.max(10, liveElement.dimensions.h) || 40;
    const scale = nextSize / prevSize;
    const next: DrawingElement = {
      ...liveElement,
      fontSize: nextSize,
      dimensions: {
        ...liveElement.dimensions,
        w: Math.max(10, Math.round(liveElement.dimensions.w * scale)),
        h: Math.max(10, Math.round(liveElement.dimensions.h * scale)),
      },
    };
    applyUpdate(next);
  };

  const handleDuplicate = () => {
    const cloned: DrawingElement =
      liveElement.type === "image"
        ? { ...liveElement }
        : structuredClone(liveElement);
    const newId =
      String.fromCharCode(65 + Math.floor(Math.random() * 26)) + Date.now();
    cloned.id = newId;
    cloned.dimensions = {
      ...cloned.dimensions,
      offsetX: (cloned.dimensions.offsetX || 0) + 20,
      offsetY: (cloned.dimensions.offsetY || 0) + 20,
    };

    addElement(cloned);
    setSelection(cloned);
    recordAction({ type: "add", elements: [cloned] });
    if (socket && boardId) {
      socket.emit("draw", { boardId, data: cloned });
    }
  };

  const handleDelete = () => {
    recordAction({ type: "delete", elements: [liveElement] });
    removeElement(liveElement.id);
    setSelection(undefined);
    if (socket && boardId) {
      socket.emit("delete-elements", { boardId, data: { ids: [liveElement.id] } });
    }
  };

  const showStrokeWidth =
    liveElement.type === "rectangle" ||
    liveElement.type === "ellipse" ||
    liveElement.type === "line" ||
    liveElement.type === "brush";

  const showColor = liveElement.type !== "image";

  return (
    <div className="fixed bottom-4 inset-x-0 z-20 flex justify-center pointer-events-none px-3">
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto flex items-center gap-2 px-3 py-2 max-w-full overflow-x-auto no-scrollbar bg-white/95 backdrop-blur-md border border-zinc-200/80 rounded-2xl shadow-[0_6px_24px_-4px_rgba(0,0,0,0.1)]"
      >
      {showColor && (
        <div className="flex items-center gap-1.5">
          {COLOR_PRESETS.map((swatch) => {
            const isActive = currentColor.toLowerCase() === swatch.toLowerCase();
            return (
              <button
                key={swatch}
                type="button"
                title={`Color ${swatch}`}
                onClick={() => handleColorChange(swatch)}
                className={cn(
                  "w-5 h-5 rounded-full border transition-transform duration-150 hover:scale-110 cursor-pointer",
                  isActive
                    ? "ring-2 ring-indigo-500 ring-offset-1 border-zinc-300"
                    : "border-zinc-200"
                )}
                style={{ backgroundColor: swatch }}
              />
            );
          })}
          <label
            title="Custom color"
            className="w-5 h-5 rounded-full border border-dashed border-zinc-300 flex items-center justify-center cursor-pointer overflow-hidden hover:border-zinc-400"
            style={{ backgroundColor: currentColor }}
          >
            <input
              type="color"
              value={currentColor}
              onChange={(e) => handleColorChange(e.target.value)}
              className="opacity-0 w-full h-full cursor-pointer"
            />
          </label>
        </div>
      )}

      {showColor && (showStrokeWidth || liveElement.type === "text") && (
        <div className="w-px h-5 bg-zinc-200 mx-0.5" />
      )}

      {showStrokeWidth && (
        <div className="relative flex items-center gap-1" ref={customWidthRef}>
          {WIDTH_PRESETS.map((w) => {
            const isActive = currentWidth === w;
            return (
              <button
                key={w}
                type="button"
                title={`Stroke ${w}px`}
                onClick={() => handleWidthChange(w)}
                className={cn(
                  "w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer",
                  isActive
                    ? "bg-indigo-50 ring-1 ring-indigo-300"
                    : "hover:bg-zinc-100"
                )}
              >
                <span
                  className={cn(
                    "rounded-full block",
                    isActive ? "bg-indigo-600" : "bg-zinc-700"
                  )}
                  style={{
                    width: Math.min(12, Math.max(3, w)),
                    height: Math.min(12, Math.max(3, w)),
                  }}
                />
              </button>
            );
          })}
          <button
            type="button"
            title="Custom stroke width"
            onClick={() => setShowCustomWidth((prev) => !prev)}
            className={cn(
              "px-2 h-7 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer",
              showCustomWidth || !WIDTH_PRESETS.includes(currentWidth)
                ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-300"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            )}
          >
            {currentWidth}px
          </button>

          {showCustomWidth && (
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-48 p-3 rounded-2xl bg-white/95 backdrop-blur-md border border-zinc-200/80 shadow-lg space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
                <span>Custom width</span>
                <input
                  type="number"
                  min={1}
                  max={32}
                  value={currentWidth}
                  onChange={(e) => {
                    const val = Math.min(32, Math.max(1, Number(e.target.value) || 1));
                    handleWidthChange(val);
                  }}
                  className="w-12 text-right tabular-nums text-zinc-800 bg-zinc-100 px-1.5 py-0.5 rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-400"
                />
              </div>
              <Slider
                value={[currentWidth]}
                onValueChange={(val) => handleWidthChange(val[0])}
                min={1}
                max={32}
                step={1}
                aria-label="Custom Stroke Width"
                className="relative flex items-center select-none touch-none w-full h-5"
              >
                <SliderTrack className="bg-zinc-200 relative grow rounded-full h-1.5">
                  <SliderRange className="absolute bg-indigo-500 rounded-full h-full" />
                </SliderTrack>
                <SliderThumb className="block w-4 h-4 bg-white border-2 border-indigo-500 rounded-full shadow-sm hover:scale-110 transition-transform focus:outline-none" />
              </Slider>
            </div>
          )}
        </div>
      )}

      {liveElement.type === "text" && (
        <div className="flex items-center gap-1">
          {FONT_PRESETS.map((size) => {
            const isActive = Math.abs(currentFontSize - size) <= 3;
            return (
              <button
                key={size}
                type="button"
                title={`Font size ${size}px`}
                onClick={() => handleFontSizeChange(size)}
                className={cn(
                  "px-2 h-7 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer",
                  isActive
                    ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-300"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                )}
              >
                {size}
              </button>
            );
          })}
        </div>
      )}

      <div className="w-px h-5 bg-zinc-200 mx-0.5" />

      <button
        type="button"
        title="Duplicate"
        onClick={handleDuplicate}
        className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
      >
        <Copy className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Delete"
        onClick={handleDelete}
        className="p-1.5 rounded-lg text-zinc-500 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
      >
        <Trash2 className="w-4 h-4" />
      </button>
      </div>
    </div>
  );
};
