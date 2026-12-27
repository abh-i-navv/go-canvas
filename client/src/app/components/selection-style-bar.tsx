"use client"

import { ArrowDownToLine, ArrowUpToLine, Ban, Copy, Group, Lock, Trash2, Ungroup, Unlock } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { SliderRange, SliderThumb, SliderTrack } from "@radix-ui/react-slider";
import { useEffect, useRef, useState } from "react";
import { ArrowHeadType, DrawingElement, useDrawingContext } from "../context/drawing-context";
import { ARROW_HEAD_OPTIONS, ArrowHeadIcon } from "./stroke-width-popover";
import { RealtimeClient } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";

const COLOR_PRESETS = ["#18181b", "#4f46e5", "#2563eb", "#059669", "#d97706", "#dc2626"];
const FILL_PRESETS = ["rgba(79, 70, 229, 0.14)", "rgba(37, 99, 235, 0.14)", "rgba(5, 150, 105, 0.14)", "rgba(217, 119, 6, 0.16)", "rgba(220, 38, 38, 0.14)"];
const WIDTH_PRESETS = [1, 2, 4, 8];
const FONT_PRESETS = [24, 36, 48, 64];

interface SelectionStyleBarProps {
  selectedElements: DrawingElement[];
  socket?: RealtimeClient;
  boardId?: string;
}

export const SelectionStyleBar = ({
  selectedElements,
  socket,
  boardId,
}: SelectionStyleBarProps) => {
  const {
    elements,
    setElements,
    removeElements,
    setSelection,
    recordAction,
  } = useDrawingContext();

  const liveElements = selectedElements.map((el) => elements.get(el.id) ?? el);
  const primary = liveElements[0];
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

  if (!primary) {
    return null;
  }

  const currentColor = primary.options?.strokeStyle || "#000000";
  const currentFill = primary.options?.fillColor || "transparent";
  const currentWidth = primary.options?.lineWidth || 2.5;
  const currentArrowEnd: ArrowHeadType = primary.options?.arrowEnd || "arrow";
  const currentFontSize = primary.fontSize || Math.round(primary.dimensions.h) || 40;
  const anyLocked = liveElements.some((el) => el.locked);
  const allLocked = liveElements.every((el) => el.locked);
  const hasGroup = liveElements.some((el) => Boolean(el.groupId));
  const isSingleGroup =
    liveElements.length > 1 &&
    Boolean(primary.groupId) &&
    liveElements.every((el) => el.groupId === primary.groupId);
  const canGroup = liveElements.length > 1 && !isSingleGroup && !anyLocked;

  const applyGroupUpdate = (
    updater: (el: DrawingElement) => DrawingElement
  ) => {
    const updatedPairs: { before: DrawingElement; after: DrawingElement }[] = [];
    const nextMap = new Map(elements);

    for (const el of liveElements) {
      const next = updater(el);
      updatedPairs.push({ before: el, after: next });
      nextMap.set(next.id, next);
    }

    setElements(nextMap);
    const nextList = updatedPairs.map((p) => p.after);
    setSelection(nextList);

    if (updatedPairs.length === 1) {
      recordAction({
        type: "update",
        before: updatedPairs[0].before,
        after: updatedPairs[0].after,
      });
    } else if (updatedPairs.length > 1) {
      recordAction({
        type: "batch",
        removed: [],
        added: [],
        updated: updatedPairs,
      });
    }

    if (socket && boardId) {
      for (const pair of updatedPairs) {
        socket.emit("update-board", { boardId, data: pair.after });
      }
    }
  };

  const handleColorChange = (nextColor: string) => {
    applyGroupUpdate((el) => ({
      ...el,
      options: {
        ...(el.options || {}),
        strokeStyle: nextColor,
      },
    }));
  };

  const handleFillChange = (nextFill: string) => {
    applyGroupUpdate((el) => {
      if (el.type !== "rectangle" && el.type !== "ellipse" && el.type !== "diamond") return el;
      return {
        ...el,
        options: {
          ...(el.options || {}),
          fillColor: nextFill,
        },
      };
    });
  };

  const handleReorder = (direction: "front" | "back") => {
    const selectedIds = new Set(liveElements.map((el) => el.id));
    const entries = Array.from(elements.entries());
    const unselected = entries.filter(([id]) => !selectedIds.has(id));
    const selected = entries.filter(([id]) => selectedIds.has(id));
    const reordered =
      direction === "front"
        ? [...unselected, ...selected]
        : [...selected, ...unselected];

    const nextMap = new Map(reordered);
    setElements(nextMap);
    if (socket && boardId) {
      socket.emit("reorder-board", {
        boardId,
        data: { order: Array.from(nextMap.keys()) },
      });
    }
  };

  const handleWidthChange = (nextWidth: number) => {
    applyGroupUpdate((el) => ({
      ...el,
      options: {
        ...(el.options || {}),
        lineWidth: nextWidth,
      },
    }));
  };

  const handleArrowEndChange = (nextHead: ArrowHeadType) => {
    applyGroupUpdate((el) => {
      if (el.type !== "arrow") return el;
      return {
        ...el,
        options: {
          ...(el.options || {}),
          arrowEnd: nextHead,
        },
      };
    });
  };

  const handleFontSizeChange = (nextSize: number) => {
    applyGroupUpdate((el) => {
      if (el.type !== "text") return el;
      const prevSize = el.fontSize || Math.max(10, el.dimensions.h) || 40;
      const scale = nextSize / prevSize;
      return {
        ...el,
        fontSize: nextSize,
        dimensions: {
          ...el.dimensions,
          w: Math.max(10, Math.round(el.dimensions.w * scale)),
          h: Math.max(10, Math.round(el.dimensions.h * scale)),
        },
      };
    });
  };

  const handleToggleLock = () => {
    const nextLocked = !allLocked;
    applyGroupUpdate((el) => ({
      ...el,
      locked: nextLocked,
    }));
  };

  const handleGroup = () => {
    if (!canGroup) return;
    const newGroupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    applyGroupUpdate((el) => ({
      ...el,
      groupId: newGroupId,
    }));
  };

  const handleUngroup = () => {
    if (!hasGroup || anyLocked) return;
    applyGroupUpdate((el) => {
      const { groupId: _removed, ...rest } = el;
      return rest as DrawingElement;
    });
  };

  const handleDuplicate = () => {
    const nextMap = new Map(elements);
    const duplicated: DrawingElement[] = [];
    const groupIdMap = new Map<string, string>();

    for (let i = 0; i < liveElements.length; i++) {
      const el = liveElements[i];
      const cloned: DrawingElement =
        el.type === "image" ? { ...el } : structuredClone(el);
      cloned.id =
        String.fromCharCode(65 + Math.floor(Math.random() * 26)) +
        Date.now() +
        i;
      cloned.locked = false;
      if (cloned.groupId) {
        let mapped = groupIdMap.get(cloned.groupId);
        if (!mapped) {
          mapped = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${i}`;
          groupIdMap.set(cloned.groupId, mapped);
        }
        cloned.groupId = mapped;
      }
      cloned.dimensions = {
        ...cloned.dimensions,
        offsetX: (cloned.dimensions.offsetX || 0) + 20,
        offsetY: (cloned.dimensions.offsetY || 0) + 20,
      };
      nextMap.set(cloned.id, cloned);
      duplicated.push(cloned);
    }

    setElements(nextMap);
    setSelection(duplicated);
    recordAction({ type: "add", elements: duplicated });
    if (socket && boardId) {
      for (const d of duplicated) {
        socket.emit("draw", { boardId, data: d });
      }
    }
  };

  const handleDelete = () => {
    const deletable = liveElements.filter((el) => !el.locked);
    if (deletable.length === 0) return;
    const ids = deletable.map((el) => el.id);
    recordAction({ type: "delete", elements: deletable });
    removeElements(ids);
    setSelection(undefined);
    if (socket && boardId) {
      socket.emit("delete-elements", { boardId, data: { ids } });
    }
  };

  const showStrokeWidth =
    !anyLocked &&
    liveElements.some(
      (el) =>
        el.type === "rectangle" ||
        el.type === "ellipse" ||
        el.type === "diamond" ||
        el.type === "line" ||
        el.type === "arrow" ||
        el.type === "brush"
    );

  const showFill =
    !anyLocked &&
    liveElements.some(
      (el) => el.type === "rectangle" || el.type === "ellipse" || el.type === "diamond"
    );

  const showFontSize =
    !anyLocked && liveElements.length === 1 && primary.type === "text";

  const showArrowEnd =
    !anyLocked && liveElements.some((el) => el.type === "arrow");

  const showColor = !anyLocked && liveElements.some((el) => el.type !== "image");

  return (
    <div className="fixed bottom-16 md:bottom-4 inset-x-0 z-20 flex justify-center pointer-events-none px-3">
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 px-3 py-2 max-w-[calc(100vw-1.5rem)] md:max-w-[calc(100vw-18rem)] bg-white/95 border border-zinc-200/90 rounded-2xl shadow-[0_6px_24px_-4px_rgba(0,0,0,0.1)]"
      >
        {liveElements.length > 1 && (
          <>
            <span className="text-[11px] font-medium text-indigo-600 bg-indigo-50 px-2 py-1 rounded-lg whitespace-nowrap shrink-0">
              {isSingleGroup ? `Group (${liveElements.length})` : `${liveElements.length} selected`}
            </span>
            <div className="hidden md:block w-px h-5 bg-zinc-200 mx-0.5" />
          </>
        )}

        {showColor && (
          <div className="flex items-center gap-1.5 shrink-0">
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

        {showColor && (showFill || showStrokeWidth || showFontSize || showArrowEnd) && (
          <div className="hidden md:block w-px h-5 bg-zinc-200 mx-0.5" />
        )}

        {showFill && (
          <>
            <div className="flex items-center gap-1 shrink-0" title="Fill color">
              <button
                type="button"
                title="No fill"
                onClick={() => handleFillChange("transparent")}
                className={cn(
                  "w-5 h-5 rounded-full border flex items-center justify-center transition-colors cursor-pointer",
                  currentFill === "transparent"
                    ? "ring-2 ring-indigo-500 ring-offset-1 border-zinc-300 bg-white"
                    : "border-zinc-200 bg-white hover:bg-zinc-50"
                )}
              >
                <Ban className="w-3 h-3 text-zinc-400" />
              </button>
              {FILL_PRESETS.map((swatch) => {
                const isActive = currentFill === swatch;
                return (
                  <button
                    key={swatch}
                    type="button"
                    title="Fill color"
                    onClick={() => handleFillChange(swatch)}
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
                title="Custom fill color"
                className="w-5 h-5 rounded-full border border-dashed border-zinc-300 flex items-center justify-center cursor-pointer overflow-hidden hover:border-zinc-400"
                style={{
                  backgroundColor: currentFill === "transparent" ? "#ffffff" : currentFill,
                }}
              >
                <input
                  type="color"
                  value={currentFill.startsWith("#") ? currentFill : "#4f46e5"}
                  onChange={(e) => handleFillChange(e.target.value)}
                  className="opacity-0 w-full h-full cursor-pointer"
                />
              </label>
            </div>
            <div className="hidden md:block w-px h-5 bg-zinc-200 mx-0.5" />
          </>
        )}

        {showStrokeWidth && (
          <div className="relative flex items-center gap-1 shrink-0" ref={customWidthRef}>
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
              <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-48 p-3 rounded-2xl bg-white/95 backdrop-blur-md border border-zinc-200/80 shadow-xl space-y-2">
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
                  step={0.5}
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

        {showFontSize && (
          <div className="flex items-center gap-1 shrink-0">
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

        {showArrowEnd && (
          <div className="flex items-center gap-1 shrink-0">
            {ARROW_HEAD_OPTIONS.map((opt) => {
              const isActive = currentArrowEnd === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  title={`Arrowhead: ${opt.label}`}
                  onClick={() => handleArrowEndChange(opt.value)}
                  className={cn(
                    "px-1.5 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer",
                    isActive
                      ? "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-300"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                  )}
                >
                  <ArrowHeadIcon type={opt.value} />
                </button>
              );
            })}
          </div>
        )}

        <div className="hidden md:block w-px h-5 bg-zinc-200 mx-0.5" />

        <div className="flex items-center gap-1 shrink-0">
        {canGroup && (
          <button
            type="button"
            title="Group (Ctrl+G)"
            onClick={handleGroup}
            className="p-1.5 rounded-lg text-zinc-600 hover:bg-indigo-50 hover:text-indigo-600 transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium"
          >
            <Group className="w-4 h-4" />
            <span className="hidden sm:inline">Group</span>
          </button>
        )}

        {hasGroup && !anyLocked && (
          <button
            type="button"
            title="Ungroup (Ctrl+Shift+G)"
            onClick={handleUngroup}
            className="p-1.5 rounded-lg text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium"
          >
            <Ungroup className="w-4 h-4" />
            <span className="hidden sm:inline">Ungroup</span>
          </button>
        )}

        <button
          type="button"
          title={allLocked ? "Unlock" : "Lock"}
          onClick={handleToggleLock}
          className={cn(
            "p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium",
            allLocked
              ? "bg-amber-50 text-amber-700 ring-1 ring-amber-300 hover:bg-amber-100"
              : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
          )}
        >
          {allLocked ? (
            <>
              <Unlock className="w-4 h-4" />
              <span>Unlock</span>
            </>
          ) : (
            <Lock className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          title="Bring to front"
          onClick={() => handleReorder("front")}
          className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
        >
          <ArrowUpToLine className="w-4 h-4" />
        </button>

        <button
          type="button"
          title="Send to back"
          onClick={() => handleReorder("back")}
          className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
        >
          <ArrowDownToLine className="w-4 h-4" />
        </button>

        <button
          type="button"
          title="Duplicate"
          onClick={handleDuplicate}
          className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
        >
          <Copy className="w-4 h-4" />
        </button>

        {!allLocked && (
          <button
            type="button"
            title="Delete"
            onClick={handleDelete}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
        </div>
      </div>
    </div>
  );
};
