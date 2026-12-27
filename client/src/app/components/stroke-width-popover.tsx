"use client"

import { Slider } from "@/components/ui/slider";
import { SliderRange, SliderThumb, SliderTrack } from "@radix-ui/react-slider";
import { useEffect, useRef } from "react";
import { useDrawingContext } from "../context/drawing-context";
import { ColorPicker } from "./color-picker";
import { cn } from "@/lib/utils";

const WIDTH_PRESETS = [1, 2, 4, 8, 14];

export interface PopoverAnchor {
  tool: string;
  top: number;
  left: number;
}

interface StrokeWidthPopoverProps {
  anchor: PopoverAnchor;
  onClose: () => void;
  showStrokeWidth?: boolean;
}

export const StrokeWidthPopover = ({
  anchor,
  onClose,
  showStrokeWidth = true,
}: StrokeWidthPopoverProps) => {
  const {
    strokeWidth,
    setStrokeWidth,
    brushWidth,
    setBrushWidth,
    eraserMode,
    setEraserMode,
  } = useDrawingContext();
  const popoverRef = useRef<HTMLDivElement>(null);
  const isEraser = anchor.tool === "eraser";
  const isBrush = anchor.tool === "brush";
  const activeWidth = isBrush ? brushWidth : strokeWidth;
  const setActiveWidth = isBrush ? setBrushWidth : setStrokeWidth;

  useEffect(() => {
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("pointerdown", handlePointerDownOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const clampedLeft =
    typeof window !== "undefined"
      ? Math.min(Math.max(12, anchor.left), window.innerWidth - 220)
      : anchor.left;
  const clampedTop =
    typeof window !== "undefined"
      ? Math.min(Math.max(12, anchor.top), window.innerHeight - 230)
      : anchor.top;

  return (
    <div
      ref={popoverRef}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ top: clampedTop, left: clampedLeft }}
      className="fixed z-50 w-52 p-3 rounded-2xl bg-white/95 backdrop-blur-md border border-zinc-200/80 shadow-xl space-y-3"
    >
      {isEraser ? (
        <>
          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-500">Eraser mode</div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
              <button
                type="button"
                onClick={() => setEraserMode("element")}
                className={cn(
                  "py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer",
                  eraserMode === "element"
                    ? "bg-white text-indigo-600 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                )}
              >
                Element
              </button>
              <button
                type="button"
                onClick={() => setEraserMode("partial")}
                className={cn(
                  "py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer",
                  eraserMode === "partial"
                    ? "bg-white text-indigo-600 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                )}
              >
                Partial
              </button>
            </div>
          </div>

          <div className="h-px bg-zinc-100" />

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Eraser size</span>
              <span className="tabular-nums text-zinc-800 bg-zinc-100 px-1.5 py-0.5 rounded-md">
                {strokeWidth}px
              </span>
            </div>
            <Slider
              value={[strokeWidth]}
              onValueChange={(val) => setStrokeWidth(val[0])}
              min={2}
              max={24}
              step={1}
              aria-label="Eraser Size"
              className="relative flex items-center select-none touch-none w-full h-5"
            >
              <SliderTrack className="bg-zinc-200 relative grow rounded-full h-1.5">
                <SliderRange className="absolute bg-indigo-500 rounded-full h-full" />
              </SliderTrack>
              <SliderThumb className="block w-4 h-4 bg-white border-2 border-indigo-500 rounded-full shadow-sm hover:scale-110 transition-transform focus:outline-none" />
            </Slider>
          </div>
        </>
      ) : (
        <>
          {showStrokeWidth && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
                  <span>Stroke width</span>
                  <span className="tabular-nums text-zinc-800 bg-zinc-100 px-1.5 py-0.5 rounded-md">
                    {activeWidth}px
                  </span>
                </div>

                <Slider
                  value={[activeWidth]}
                  onValueChange={(val) => setActiveWidth(val[0])}
                  min={1}
                  max={24}
                  step={0.5}
                  aria-label="Stroke Width"
                  className="relative flex items-center select-none touch-none w-full h-5"
                >
                  <SliderTrack className="bg-zinc-200 relative grow rounded-full h-1.5">
                    <SliderRange className="absolute bg-indigo-500 rounded-full h-full" />
                  </SliderTrack>
                  <SliderThumb className="block w-4 h-4 bg-white border-2 border-indigo-500 rounded-full shadow-sm hover:scale-110 transition-transform focus:outline-none" />
                </Slider>

                <div className="flex items-center justify-between gap-1 pt-0.5">
                  {WIDTH_PRESETS.map((preset) => {
                    const isActive = activeWidth === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setActiveWidth(preset)}
                        title={`${preset}px`}
                        className={cn(
                          "flex-1 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer",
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
                            width: Math.min(14, Math.max(3, preset * 0.75)),
                            height: Math.min(14, Math.max(3, preset * 0.75)),
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="h-px bg-zinc-100" />
            </>
          )}

          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-500">Color</div>
            <ColorPicker type="color" />
          </div>

          {(anchor.tool === "rectangle" || anchor.tool === "ellipse" || anchor.tool === "diamond") && (
            <>
              <div className="h-px bg-zinc-100" />
              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-500">Fill color</div>
                <ColorPicker type="fill" />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
