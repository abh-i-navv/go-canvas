"use client"

import { RealtimeClient } from "@/lib/realtime-client";
import { CanvasMode, CanvasState, LayerType, Point } from "@/types/canvas";
import { createContext, useCallback, useContext, useState } from "react";

export type PortSide = "top" | "right" | "bottom" | "left";

export interface ArrowBinding {
  elementId: string;
  port: PortSide;
}

export interface DrawingElement {
  id: string;
  type: string;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  points?: Point[];
  options?: any;
  image?: any;
  text?: string;
  fontSize?: number;
  rotation?: number;
  locked?: boolean;
  groupId?: string;
  startBinding?: ArrowBinding;
  endBinding?: ArrowBinding;
  dimensions: {
    x: number;
    y: number;
    h: number;
    w: number;
    offsetX?: number;
    offsetY?: number;
    options?: any;
  };
}

export type EraserMode = "element" | "partial";

export type ArrowHeadType = "arrow" | "triangle" | "diamond" | "circle" | "bar" | "none";

export type HistoryAction =
  | { type: "add"; elements: DrawingElement[] }
  | { type: "delete"; elements: DrawingElement[] }
  | { type: "clear"; elements: DrawingElement[] }
  | { type: "update"; before: DrawingElement; after: DrawingElement }
  | {
      type: "batch";
      removed: DrawingElement[];
      added: DrawingElement[];
      updated: { before: DrawingElement; after: DrawingElement }[];
    };

export interface DrawingContextType {
  elements: Map<string, DrawingElement>;
  setElements: (el: any) => void;
  addElement: (element: DrawingElement) => void;
  removeElement: (id: string) => void;
  removeElements: (ids: string[]) => void;
  pause: () => void;
  resume: () => void;
  updateElement: (e: string, element: DrawingElement) => void;
  canvasState: CanvasState;
  setCanvasState: (newState: CanvasState) => void;
  selection: DrawingElement | DrawingElement[] | undefined;
  setSelection: (elements: any) => void;
  selectedTool: string;
  setSelectedTool: (tool: string) => void;
  color: string;
  setColor: (color: string) => void;
  strokeWidth: number;
  setStrokeWidth: (width: number) => void;
  brushWidth: number;
  setBrushWidth: (width: number) => void;
  backgroundColor: string;
  setBackgroundColor: (color: string) => void;
  fillColor: string;
  setFillColor: (color: string) => void;
  showGrid: boolean;
  setShowGrid: (show: boolean) => void;
  eraserMode: EraserMode;
  setEraserMode: (mode: EraserMode) => void;
  arrowEnd: ArrowHeadType;
  setArrowEnd: (head: ArrowHeadType) => void;
  recordAction: (action: HistoryAction) => void;
  undo: (socket?: RealtimeClient, boardId?: string) => void;
  redo: (socket?: RealtimeClient, boardId?: string) => void;
  canUndo: boolean;
  canRedo: boolean;
}

const DrawingContext = createContext<DrawingContextType | undefined>(undefined);

const DrawingProvider = ({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) => {
  const [elements, setElements] = useState(new Map<string, DrawingElement>());
  const [isPaused, setIsPaused] = useState(false);
  const [canvasState, setCanvasState] = useState<CanvasState>({
    mode: CanvasMode.None,
    layerType: LayerType.None,
  });
  const [selection, setSelection] = useState<DrawingElement[] | DrawingElement | undefined>([]);
  const [selectedTool, setSelectedTool] = useState("none");
  const [color, setColor] = useState("#000000");
  const [strokeWidth, setStrokeWidth] = useState(2.5);
  const [brushWidth, setBrushWidth] = useState(2.5);
  const [backgroundColor, setBackgroundColor] = useState("#ffffff");
  const [fillColor, setFillColor] = useState("transparent");
  const [showGrid, setShowGrid] = useState(true);
  const [eraserMode, setEraserMode] = useState<EraserMode>("element");
  const [arrowEnd, setArrowEnd] = useState<ArrowHeadType>("arrow");
  const [undoStack, setUndoStack] = useState<HistoryAction[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryAction[]>([]);

  const addElement = useCallback(
    (element: DrawingElement | undefined) => {
      if (isPaused || !element) {
        return;
      }
      setElements((prevElements) => {
        const newElements = new Map(prevElements);
        newElements.set(element.id, element);
        return newElements;
      });
    },
    [isPaused]
  );

  const removeElement = useCallback((id: string) => {
    setElements((prevElements) => {
      const newElements = new Map(prevElements);
      newElements.delete(id);
      return newElements;
    });
  }, []);

  const removeElements = useCallback((ids: string[]) => {
    if (!ids || ids.length === 0) {
      return;
    }
    setElements((prevElements) => {
      let changed = false;
      const newElements = new Map(prevElements);
      for (const id of ids) {
        if (newElements.delete(id)) {
          changed = true;
        }
      }
      return changed ? newElements : prevElements;
    });
  }, []);

  const updateElement = useCallback((id: string, element: DrawingElement) => {
    if (!element || !id) {
      return;
    }
    setElements((prevElements) => {
      const newElements = new Map(prevElements);
      newElements.set(id, element);
      return newElements;
    });
  }, []);

  const recordAction = useCallback((action: HistoryAction) => {
    setUndoStack((prev) => [...prev, action]);
    setRedoStack([]);
  }, []);

  const undo = useCallback(
    (socket?: RealtimeClient, boardId?: string) => {
      if (undoStack.length === 0) {
        return;
      }
      const action = undoStack[undoStack.length - 1];
      setUndoStack((prev) => prev.slice(0, -1));
      setRedoStack((prev) => [...prev, action]);
      setSelection(undefined);

      if (action.type === "add") {
        const ids = action.elements.map((el) => el.id);
        removeElements(ids);
        if (socket && boardId && ids.length > 0) {
          socket.emit("delete-elements", { boardId, data: { ids } });
        }
      } else if (action.type === "delete" || action.type === "clear") {
        setElements((prev) => {
          const next = new Map(prev);
          for (const el of action.elements) {
            next.set(el.id, el);
          }
          return next;
        });
        if (socket && boardId) {
          for (const el of action.elements) {
            socket.emit("draw", { boardId, data: el });
          }
        }
      } else if (action.type === "update") {
        updateElement(action.before.id, action.before);
        if (socket && boardId) {
          socket.emit("update-board", { boardId, data: action.before });
        }
      } else if (action.type === "batch") {
        const addedIds = action.added.map((el) => el.id);
        setElements((prev) => {
          const next = new Map(prev);
          for (const id of addedIds) {
            next.delete(id);
          }
          for (const el of action.removed) {
            next.set(el.id, el);
          }
          for (const item of action.updated) {
            next.set(item.before.id, item.before);
          }
          return next;
        });
        if (socket && boardId) {
          if (addedIds.length > 0) {
            socket.emit("delete-elements", { boardId, data: { ids: addedIds } });
          }
          for (const el of action.removed) {
            socket.emit("draw", { boardId, data: el });
          }
          for (const item of action.updated) {
            socket.emit("update-board", { boardId, data: item.before });
          }
        }
      }
    },
    [undoStack, removeElements, updateElement]
  );

  const redo = useCallback(
    (socket?: RealtimeClient, boardId?: string) => {
      if (redoStack.length === 0) {
        return;
      }
      const action = redoStack[redoStack.length - 1];
      setRedoStack((prev) => prev.slice(0, -1));
      setUndoStack((prev) => [...prev, action]);
      setSelection(undefined);

      if (action.type === "add") {
        setElements((prev) => {
          const next = new Map(prev);
          for (const el of action.elements) {
            next.set(el.id, el);
          }
          return next;
        });
        if (socket && boardId) {
          for (const el of action.elements) {
            socket.emit("draw", { boardId, data: el });
          }
        }
      } else if (action.type === "delete") {
        const ids = action.elements.map((el) => el.id);
        removeElements(ids);
        if (socket && boardId && ids.length > 0) {
          socket.emit("delete-elements", { boardId, data: { ids } });
        }
      } else if (action.type === "clear") {
        setElements(new Map());
        if (socket && boardId) {
          socket.emit("clear-board", { boardId });
        }
      } else if (action.type === "update") {
        updateElement(action.after.id, action.after);
        if (socket && boardId) {
          socket.emit("update-board", { boardId, data: action.after });
        }
      } else if (action.type === "batch") {
        const removedIds = action.removed.map((el) => el.id);
        setElements((prev) => {
          const next = new Map(prev);
          for (const id of removedIds) {
            next.delete(id);
          }
          for (const el of action.added) {
            next.set(el.id, el);
          }
          for (const item of action.updated) {
            next.set(item.after.id, item.after);
          }
          return next;
        });
        if (socket && boardId) {
          if (removedIds.length > 0) {
            socket.emit("delete-elements", { boardId, data: { ids: removedIds } });
          }
          for (const el of action.added) {
            socket.emit("draw", { boardId, data: el });
          }
          for (const item of action.updated) {
            socket.emit("update-board", { boardId, data: item.after });
          }
        }
      }
    },
    [redoStack, removeElements, updateElement]
  );

  const pause = () => {
    setIsPaused(true);
  };

  const resume = () => {
    setIsPaused(false);
  };

  return (
    <DrawingContext.Provider
      value={{
        elements,
        setElements,
        addElement,
        removeElement,
        removeElements,
        pause,
        resume,
        updateElement,
        canvasState,
        setCanvasState,
        setSelection,
        selection,
        selectedTool,
        setSelectedTool,
        color,
        setColor,
        strokeWidth,
        setStrokeWidth,
        brushWidth,
        setBrushWidth,
        backgroundColor,
        setBackgroundColor,
        fillColor,
        setFillColor,
        showGrid,
        setShowGrid,
        eraserMode,
        setEraserMode,
        arrowEnd,
        setArrowEnd,
        recordAction,
        undo,
        redo,
        canUndo: undoStack.length > 0,
        canRedo: redoStack.length > 0,
      }}
    >
      {children}
    </DrawingContext.Provider>
  );
};

const useDrawingContext = () => {
  const context = useContext(DrawingContext);
  if (context === undefined) {
    throw new Error("useDrawingContext must be used within a DrawingProvider");
  }
  return context;
};

export { DrawingProvider, useDrawingContext };
