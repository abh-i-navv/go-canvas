import { cn } from "@/lib/utils";
import { CanvasMode, CanvasState, LayerType } from "@/types/canvas";
import { ArrowRight, Circle, Diamond, Hand, Minus, MousePointer2, Square, Type, Brush, Trash2, Eraser } from "lucide-react";
import { useDrawingContext } from "../context/drawing-context";
import { PopoverAnchor, StrokeWidthPopover } from "./stroke-width-popover";
import { RealtimeClient } from "@/lib/realtime-client";
import { useState } from "react";

interface ToolBarProps {
  canvasState: CanvasState;
  setCanvasState: (state: CanvasState) => void;
  Clear: () => void;
  socket?: RealtimeClient;
  boardId?: string;
}

export const Sidebar = ({ canvasState, setCanvasState, Clear }: ToolBarProps) => {
  const { selectedTool, setSelectedTool, setSelection } = useDrawingContext();
  const [strokePopover, setStrokePopover] = useState<PopoverAnchor | null>(null);

  const selectTool = (
    e: React.PointerEvent<HTMLButtonElement>,
    tool: string,
    nextState: CanvasState
  ) => {
    const isAlreadySelected = selectedTool === tool;
    const supportsPopover =
      tool === "brush" ||
      tool === "eraser" ||
      tool === "line" ||
      tool === "arrow" ||
      tool === "rectangle" ||
      tool === "ellipse" ||
      tool === "diamond" ||
      tool === "text";

    if (strokePopover?.tool === tool) {
      e.stopPropagation();
      setStrokePopover(null);
      return;
    }

    setCanvasState(nextState);
    setSelectedTool(tool);
    setSelection(undefined);

    if (isAlreadySelected && supportsPopover) {
      const rect = e.currentTarget.getBoundingClientRect();
      setStrokePopover({
        tool,
        top: rect.top,
        left: rect.right + 10,
      });
    } else if (strokePopover) {
      setStrokePopover(null);
    }
  };

  const isActive = (tool: string, layer: LayerType) =>
    selectedTool === tool || (canvasState.mode === CanvasMode.None && canvasState.layerType === layer);

  const btnClass = (active: boolean) =>
    cn(
      "p-2 rounded-xl transition-all duration-150 cursor-pointer flex items-center justify-center",
      active
        ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/80"
        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
    );

  return (
    <>
    <div className="flex lg:hidden fixed left-2.5 inset-y-0 z-20 items-center pointer-events-none">
      <div className="pointer-events-auto flex flex-col items-center gap-1 p-1.5 select-none max-h-[calc(100dvh-7rem)] overflow-y-auto no-scrollbar bg-white/95 border border-zinc-200/90 rounded-2xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.08)]">
      <button
        type="button"
        title="Select & Move"
        className={btnClass(isActive("none", LayerType.None))}
        onPointerDown={(e) => selectTool(e, "none", { mode: CanvasMode.None, layerType: LayerType.None })}
      >
        <MousePointer2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Pan (Hand)"
        className={btnClass(isActive("pan", LayerType.Pan))}
        onPointerDown={(e) => selectTool(e, "pan", { mode: CanvasMode.None, layerType: LayerType.Pan })}
      >
        <Hand className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Brush (Click again for stroke & color)"
        className={btnClass(isActive("brush", LayerType.Brush))}
        onPointerDown={(e) => selectTool(e, "brush", { mode: CanvasMode.None, layerType: LayerType.Brush })}
      >
        <Brush className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Eraser (Click again for Element / Partial mode)"
        className={btnClass(isActive("eraser", LayerType.Eraser))}
        onPointerDown={(e) => selectTool(e, "eraser", { mode: CanvasMode.None, layerType: LayerType.Eraser })}
      >
        <Eraser className="w-4 h-4" />
      </button>

      <div className="h-px w-5 bg-zinc-200 my-0.5" />

      <button
        type="button"
        title="Line (Click again for stroke & color)"
        className={btnClass(isActive("line", LayerType.Line))}
        onPointerDown={(e) => selectTool(e, "line", { mode: CanvasMode.None, layerType: LayerType.Line })}
      >
        <Minus className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Arrow (Click again for stroke & color)"
        className={btnClass(isActive("arrow", LayerType.Arrow))}
        onPointerDown={(e) => selectTool(e, "arrow", { mode: CanvasMode.None, layerType: LayerType.Arrow })}
      >
        <ArrowRight className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Rectangle (Click again for stroke & color)"
        className={btnClass(isActive("rectangle", LayerType.Rectangle))}
        onPointerDown={(e) => selectTool(e, "rectangle", { mode: CanvasMode.None, layerType: LayerType.Rectangle })}
      >
        <Square className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Ellipse (Click again for stroke & color)"
        className={btnClass(isActive("ellipse", LayerType.Ellipse))}
        onPointerDown={(e) => selectTool(e, "ellipse", { mode: CanvasMode.None, layerType: LayerType.Ellipse })}
      >
        <Circle className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Diamond / Decision (Click again for stroke & color)"
        className={btnClass(isActive("diamond", LayerType.Diamond))}
        onPointerDown={(e) => selectTool(e, "diamond", { mode: CanvasMode.None, layerType: LayerType.Diamond })}
      >
        <Diamond className="w-4 h-4" />
      </button>

      <button
        type="button"
        title="Text (Click again for color)"
        className={btnClass(isActive("text", LayerType.Text))}
        onPointerDown={(e) => selectTool(e, "text", { mode: CanvasMode.None, layerType: LayerType.Text })}
      >
        <Type className="w-4 h-4" />
      </button>

      <div className="h-px w-5 bg-zinc-200 my-0.5" />

      <button
        type="button"
        title="Clear board"
        onPointerDown={(e) => {
          e.preventDefault();
          Clear();
        }}
        className="p-2 rounded-xl text-zinc-500 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
      >
        <Trash2 className="w-4 h-4" />
      </button>
      </div>
    </div>

    {strokePopover && (
      <StrokeWidthPopover
        anchor={strokePopover}
        onClose={() => setStrokePopover(null)}
        showStrokeWidth={strokePopover.tool !== "text"}
      />
    )}
    </>
  );
};
