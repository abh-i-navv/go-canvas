import { cn } from "@/lib/utils";
import { CanvasMode, CanvasState, LayerType } from "@/types/canvas";
import {
  ArrowRight,
  Circle,
  Diamond,
  Hand,
  Minus,
  MousePointer2,
  Square,
  Type,
  Undo2,
  Redo2,
  Brush,
  Trash2,
  Eraser,
  SlidersHorizontal,
} from "lucide-react";
import { useDrawingContext } from "../context/drawing-context";
import { Sidebar } from "./sidebar";
import { ContextMenu } from "./context-menu";
import { PopoverAnchor, StrokeWidthPopover } from "./stroke-width-popover";
import { RealtimeClient } from "@/lib/realtime-client";
import { useState } from "react";

interface ToolBarProps {
  canvasState: CanvasState;
  setCanvasState: (state: CanvasState) => void;
  socket?: RealtimeClient;
  boardId?: string;
}

export const ToolBar = ({ canvasState, setCanvasState, socket, boardId }: ToolBarProps) => {
  const {
    selectedTool,
    setSelectedTool,
    elements,
    setSelection,
    setElements,
    recordAction,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useDrawingContext();
  const [strokePopover, setStrokePopover] = useState<PopoverAnchor | null>(null);

  const handleToolPointerDown = (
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
        top: rect.bottom + 10,
        left: rect.left + rect.width / 2 - 104,
      });
    } else if (strokePopover) {
      setStrokePopover(null);
    }
  };

  const Undo = () => {
    undo(socket, boardId);
  };

  const Redo = () => {
    redo(socket, boardId);
  };

  const Clear = () => {
    if (!elements || elements.size === 0) {
      return;
    }
    const snapshot = Array.from(elements.values());
    recordAction({ type: "clear", elements: snapshot });
    setElements(new Map());
    setSelection(undefined);
    if (socket && boardId) {
      socket.emit("clear-board", { boardId });
    }
  };

  const selectTool = (
    e: React.PointerEvent<HTMLButtonElement>,
    tool: string,
    nextState: CanvasState
  ) => {
    handleToolPointerDown(e, tool, nextState);
  };

  const isActive = (tool: string, layer: LayerType) =>
    selectedTool === tool || (canvasState.mode === CanvasMode.None && canvasState.layerType === layer);

  const toolBtnClass = (active: boolean) =>
    cn(
      "p-2.5 rounded-xl transition-all duration-150 cursor-pointer flex items-center justify-center",
      active
        ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/80 shadow-xs"
        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
    );

  return (
    <>
      <Sidebar canvasState={canvasState} setCanvasState={setCanvasState} Clear={Clear} socket={socket} boardId={boardId} />

      {/* Centered floating main toolbar (flex-centered to avoid subpixel transform blur) */}
      <div className="hidden lg:flex fixed top-3 inset-x-0 z-20 justify-center pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-2 select-none bg-white/95 border border-zinc-200/90 rounded-2xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.08)]">
        <button
          type="button"
          title="Select & Move"
          className={toolBtnClass(isActive("none", LayerType.None))}
          onPointerDown={(e) => selectTool(e, "none", { mode: CanvasMode.None, layerType: LayerType.None })}
        >
          <MousePointer2 className="w-5 h-5" />
        </button>

        <button
          type="button"
          title="Pan (Hand)"
          className={toolBtnClass(isActive("pan", LayerType.Pan))}
          onPointerDown={(e) => selectTool(e, "pan", { mode: CanvasMode.None, layerType: LayerType.Pan })}
        >
          <Hand className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-zinc-200 mx-1" />

        <button
          type="button"
          title="Brush (Click again for stroke & color)"
          className={toolBtnClass(isActive("brush", LayerType.Brush))}
          onPointerDown={(e) => selectTool(e, "brush", { mode: CanvasMode.None, layerType: LayerType.Brush })}
        >
          <Brush className="w-5 h-5" />
        </button>

        <button
          type="button"
          title="Eraser (Click again for Element / Partial mode)"
          className={toolBtnClass(isActive("eraser", LayerType.Eraser))}
          onPointerDown={(e) => selectTool(e, "eraser", { mode: CanvasMode.None, layerType: LayerType.Eraser })}
        >
          <Eraser className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-zinc-200 mx-1" />

        <button
          type="button"
          title="Line (Click again for stroke & color)"
          className={toolBtnClass(isActive("line", LayerType.Line))}
          onPointerDown={(e) => selectTool(e, "line", { mode: CanvasMode.None, layerType: LayerType.Line })}
        >
          <Minus className="w-5 h-5" />
        </button>

        <button
          type="button"
          title="Arrow (Click again for stroke & color)"
          className={toolBtnClass(isActive("arrow", LayerType.Arrow))}
          onPointerDown={(e) => selectTool(e, "arrow", { mode: CanvasMode.None, layerType: LayerType.Arrow })}
        >
          <ArrowRight className="w-5 h-5" />
        </button>

        <button
          type="button"
          title="Rectangle (Click again for stroke & color)"
          className={toolBtnClass(isActive("rectangle", LayerType.Rectangle))}
          onPointerDown={(e) => selectTool(e, "rectangle", { mode: CanvasMode.None, layerType: LayerType.Rectangle })}
        >
          <Square className="w-5 h-5" />
        </button>

        <button
          type="button"
          title="Ellipse (Click again for stroke & color)"
          className={toolBtnClass(isActive("ellipse", LayerType.Ellipse))}
          onPointerDown={(e) => selectTool(e, "ellipse", { mode: CanvasMode.None, layerType: LayerType.Ellipse })}
        >
          <Circle className="w-5 h-5" />
        </button>

        <button
          type="button"
          title="Diamond / Decision (Click again for stroke & color)"
          className={toolBtnClass(isActive("diamond", LayerType.Diamond))}
          onPointerDown={(e) => selectTool(e, "diamond", { mode: CanvasMode.None, layerType: LayerType.Diamond })}
        >
          <Diamond className="w-5 h-5" />
        </button>

        <button
          type="button"
          title="Text (Click again for color)"
          className={toolBtnClass(isActive("text", LayerType.Text))}
          onPointerDown={(e) => selectTool(e, "text", { mode: CanvasMode.None, layerType: LayerType.Text })}
        >
          <Type className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-zinc-200 mx-1" />

        <button
          type="button"
          title="Clear board"
          onPointerDown={(e) => {
            e.preventDefault();
            Clear();
          }}
          className="p-2.5 rounded-xl text-zinc-500 hover:bg-red-50 hover:text-red-600 transition-all duration-150 cursor-pointer flex items-center justify-center"
        >
          <Trash2 className="w-5 h-5" />
        </button>
        </div>
      </div>

      {/* Top-right undo/redo pill */}
      <div className="fixed top-3 right-3 z-20 flex items-center gap-1 p-1.5 bg-white/95 border border-zinc-200/90 rounded-xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.08)]">
        <button
          type="button"
          title="Undo (Ctrl+Z)"
          disabled={!canUndo}
          onPointerDown={(e) => {
            e.preventDefault();
            Undo();
          }}
          className={cn(
            "p-2 lg:p-2.5 rounded-lg transition-colors",
            canUndo
              ? "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
              : "text-zinc-300 cursor-not-allowed"
          )}
        >
          <Undo2 className="w-4 h-4 lg:w-5 lg:h-5" />
        </button>
        <button
          type="button"
          title="Redo (Ctrl+Y)"
          disabled={!canRedo}
          onPointerDown={(e) => {
            e.preventDefault();
            Redo();
          }}
          className={cn(
            "p-2 lg:p-2.5 rounded-lg transition-colors",
            canRedo
              ? "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
              : "text-zinc-300 cursor-not-allowed"
          )}
        >
          <Redo2 className="w-4 h-4 lg:w-5 lg:h-5" />
        </button>
      </div>

      {/* Top-left style settings */}
      <div className="fixed top-3 left-3 z-20">
        <ContextMenu Icon={SlidersHorizontal} />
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
