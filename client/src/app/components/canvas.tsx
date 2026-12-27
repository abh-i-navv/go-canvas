"use client"

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { Shape } from "../../shape";
import { DrawingElement, useDrawingContext } from '../context/drawing-context';
import { CanvasMode, LayerType, Point } from '@/types/canvas';
import { ToolBar } from './toolbar';
import {
  computeArrowPath,
  deserializeMap,
  elementFinder,
  findElementsAlongSegment,
  findElementsInRect,
  findNearestPort,
  getElementBounds,
  getElementCenter,
  getGroupBounds,
  isPointInBounds,
  partiallyEraseElement,
  pointerEventToCanvasPoint,
  resizeElement,
  resizeGroupElements,
  rotateGroupElements,
  serializeMap,
  updateBoundArrows,
} from '@/lib/utils';
import {
  getGroupResizeHandleAtPoint,
  getGroupRotateHandleAtPoint,
  getResizeHandleAtPoint,
  getRotateHandleAtPoint,
} from './selection-box';
import { SelectionStyleBar } from './selection-style-bar';
import { RenderCanvas } from './render';
import { RealtimeClient } from '@/lib/realtime-client';

function expandWithGroupMembers(
  items: DrawingElement[],
  allElements: Map<string, DrawingElement>
): DrawingElement[] {
  const seen = new Set<string>();
  const groupIds = new Set<string>();
  const result: DrawingElement[] = [];

  for (const item of items) {
    if (item.groupId) {
      groupIds.add(item.groupId);
    }
    if (!seen.has(item.id)) {
      seen.add(item.id);
      result.push(allElements.get(item.id) ?? item);
    }
  }

  if (groupIds.size > 0) {
    for (const el of allElements.values()) {
      if (el.groupId && groupIds.has(el.groupId) && !seen.has(el.id)) {
        seen.add(el.id);
        result.push(el);
      }
    }
  }

  return result;
}

export const Canvas = ({
  socket,
  boardId,
  isReadOnly = false,
}: {
  socket?: RealtimeClient;
  boardId?: string;
  isReadOnly?: boolean;
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [dpr, setDpr] = useState(1);
  const {
    elements,
    setElements,
    addElement,
    removeElement,
    removeElements,
    updateElement,
    setCanvasState,
    canvasState,
    selection,
    setSelection,
    color,
    strokeWidth,
    brushWidth,
    backgroundColor,
    fillColor,
    arrowEnd,
    showGrid,
    eraserMode,
    recordAction,
    undo,
    redo,
  } = useDrawingContext();
  const [camera, setCamera] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [currEle, setCurrEle] = useState<DrawingElement>();
  const [eraserPreviewEle, setEraserPreviewEle] = useState<DrawingElement | null>(null);
  const [snapPort, setSnapPort] = useState<Point | null>(null);
  const [pendingEraseIds, setPendingEraseIds] = useState<Set<string>>(() => new Set());
  const [hoverCursor, setHoverCursor] = useState<string>('default');
  const pendingEraseRef = useRef<Set<string>>(new Set());
  const partialBatchRef = useRef<{
    beforeMap: Map<string, DrawingElement>;
    addedIds: Set<string>;
  }>({ beforeMap: new Map(), addedIds: new Set() });
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const copiedElementsRef = useRef<DrawingElement[]>([]);
  const editingTextBeforeRef = useRef<DrawingElement | null>(null);
  const lastTextTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });
  const hasHydratedLocalRef = useRef(false);
  const skipFirstSaveRef = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const [currText, setCurrText] = useState<string>('');

  const selectedElements: DrawingElement[] = Array.isArray(selection)
    ? selection.filter(Boolean)
    : selection
      ? [selection]
      : [];
  const selectedElement = selectedElements[0];

  const isInteractingRef = useRef(false);
  const panReturnLayerRef = useRef<LayerType | null>(null);
  const canvasStateRef = useRef(canvasState);
  const currEleRef = useRef(currEle);
  if (!isInteractingRef.current) {
    canvasStateRef.current = canvasState;
    currEleRef.current = currEle;
  }
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const dprRef = useRef(dpr);
  dprRef.current = dpr;
  const colorRef = useRef(color);
  colorRef.current = color;
  const strokeWidthRef = useRef(strokeWidth);
  strokeWidthRef.current = strokeWidth;
  const brushWidthRef = useRef(brushWidth);
  brushWidthRef.current = brushWidth;
  const fillColorRef = useRef(fillColor);
  fillColorRef.current = fillColor;
  const arrowEndRef = useRef(arrowEnd);
  arrowEndRef.current = arrowEnd;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const selectedElementsRef = useRef(selectedElements);
  selectedElementsRef.current = selectedElements;
  const eraserModeRef = useRef(eraserMode);
  eraserModeRef.current = eraserMode;
  const isReadOnlyRef = useRef(isReadOnly);
  isReadOnlyRef.current = isReadOnly;
  const socketRef = useRef(socket);
  socketRef.current = socket;
  const boardIdRef = useRef(boardId);
  boardIdRef.current = boardId;
  const dimensionsRef = useRef(dimensions);
  dimensionsRef.current = dimensions;
  const currTextRef = useRef(currText);
  currTextRef.current = currText;
  const lastBrushSyncRef = useRef<number>(0);
  const brushRafRef = useRef<number | null>(null);

  const setCanvasStateSync = useCallback(
    (next: any) => {
      canvasStateRef.current = next;
      setCanvasState(next);
    },
    [setCanvasState]
  );

  const setCurrEleSync = useCallback((next: DrawingElement | undefined) => {
    currEleRef.current = next;
    setCurrEle(next);
  }, []);

  const commitTextEdit = useCallback(
    (overrideText?: string) => {
      if (
        !(
          canvasState.mode === CanvasMode.Inserting &&
          canvasState.layerType === LayerType.Text &&
          currEle
        )
      ) {
        return;
      }

      const trimmed = (overrideText ?? currText).trim();
      const editingBefore = editingTextBeforeRef.current;
      editingTextBeforeRef.current = null;

      // Inline label inside a flowchart shape (rectangle, ellipse, diamond)
      if (currEle.type !== 'text') {
        const updatedShape: DrawingElement = {
          ...currEle,
          text: trimmed || undefined,
        };
        updateElement(updatedShape.id, updatedShape);
        if (editingBefore) {
          recordAction({ type: 'update', before: editingBefore, after: updatedShape });
        }
        if (socket && boardId) {
          socket.emit('update-board', { data: updatedShape, boardId });
        }
        setSelection(undefined);
        setCanvasState({ mode: CanvasMode.None, layerType: LayerType.None });
        setCurrText('');
        setCurrEle(undefined);
        return;
      }

      if (!trimmed) {
        if (editingBefore) {
          recordAction({ type: 'delete', elements: [editingBefore] });
          if (socket && boardId) {
            socket.emit('delete-elements', { boardId, data: { ids: [editingBefore.id] } });
          }
        }
        removeElement(currEle.id);
        setCanvasState({
          mode: CanvasMode.None,
          layerType: editingBefore ? LayerType.None : LayerType.Text,
        });
        setCurrText('');
        setCurrEle(undefined);
        return;
      }

      const effectiveFontSize = editingBefore?.fontSize || currEle.fontSize || 40;
      let measuredW = Math.max(20, trimmed.length * effectiveFontSize * 0.6);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.font = `${effectiveFontSize}px serif`;
        const metrics = ctx.measureText(trimmed);
        ctx.restore();
        if (metrics.width > 0) {
          measuredW = Math.ceil(metrics.width);
        }
      }

      const finalizedText: DrawingElement = {
        ...currEle,
        text: trimmed,
        fontSize: effectiveFontSize,
        dimensions: {
          ...currEle.dimensions,
          w: measuredW,
          h: effectiveFontSize,
        },
      };

      updateElement(finalizedText.id, finalizedText);
      setSelection(undefined);
      if (editingBefore) {
        recordAction({ type: 'update', before: editingBefore, after: finalizedText });
      } else {
        recordAction({ type: 'add', elements: [finalizedText] });
      }
      if (socket && boardId) {
        socket.emit('update-board', { data: finalizedText, boardId });
      }
      setCanvasState({
        mode: CanvasMode.None,
        layerType: editingBefore ? LayerType.None : LayerType.Text,
      });
      setCurrText('');
      setCurrEle(undefined);
    },
    [
      canvasState,
      currEle,
      currText,
      socket,
      boardId,
      recordAction,
      removeElement,
      updateElement,
      setCanvasState,
    ]
  );

  const applyZoom = useCallback(
    (nextZoomRaw: number, focalX?: number, focalY?: number) => {
      const clampedZoom = Math.min(4, Math.max(0.2, Math.round(nextZoomRaw * 100) / 100));
      const fx = focalX ?? (dimensions.width > 0 ? dimensions.width / 2 : 0);
      const fy = focalY ?? (dimensions.height > 0 ? dimensions.height / 2 : 0);

      setZoom((prevZoom) => {
        if (prevZoom === clampedZoom) return prevZoom;
        setCamera((prevCam) => {
          const worldX = (fx - prevCam.x) / prevZoom;
          const worldY = (fy - prevCam.y) / prevZoom;
          return {
            x: Math.round(fx - worldX * clampedZoom),
            y: Math.round(fy - worldY * clampedZoom),
          };
        });
        return clampedZoom;
      });
    },
    [dimensions.width, dimensions.height]
  );

  const activeLayerType = 'layerType' in canvasState ? canvasState.layerType : undefined;

  // Switch to Pan and clear selection when room becomes read-only
  useEffect(() => {
    if (isReadOnly) {
      setSelection(undefined);
      setCurrEle(undefined);
      setEraserPreviewEle(null);
      setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Pan });
    }
  }, [isReadOnly, setCanvasState, setSelection]);

  // Clear eraser preview when switching away from Eraser tool
  useEffect(() => {
    if (activeLayerType !== LayerType.Eraser) {
      setEraserPreviewEle(null);
      pendingEraseRef.current = new Set();
      setPendingEraseIds(new Set());
    }
    if (activeLayerType !== LayerType.None) {
      setHoverCursor('default');
    }
  }, [activeLayerType]);

  // Hydrate local-only canvas from localStorage when not connected to a collaborative board
  useEffect(() => {
    if (boardId) {
      return;
    }
    try {
      const localEle = localStorage.getItem('elements');
      if (localEle) {
        const storageEle = deserializeMap(localEle);
        if (storageEle) {
          setElements(storageEle);
        }
      }
    } catch {
      // Ignore malformed localStorage
    } finally {
      hasHydratedLocalRef.current = true;
    }
  }, [boardId, setElements]);

  // Export board as PNG when triggered from settings menu
  useEffect(() => {
    const handleExportPng = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = dimensions.width * dpr;
      exportCanvas.height = dimensions.height * dpr;
      const ectx = exportCanvas.getContext('2d');
      if (!ectx) return;

      ectx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ectx.fillStyle = backgroundColor || '#ffffff';
      ectx.fillRect(0, 0, dimensions.width, dimensions.height);

      ectx.save();
      ectx.translate(camera.x, camera.y);
      ectx.scale(zoom, zoom);
      const gen = new Shape(ectx, {
        lineWidth: strokeWidth,
        strokeStyle: color,
        lineCap: 'round',
        lineJoin: 'round',
      });
      gen.draw(elementsRef.current);
      ectx.restore();

      const link = document.createElement('a');
      link.download = `go-canvas-${Date.now()}.png`;
      link.href = exportCanvas.toDataURL('image/png');
      link.click();
    };

    window.addEventListener('export-canvas-png', handleExportPng);
    return () => window.removeEventListener('export-canvas-png', handleExportPng);
  }, [backgroundColor, camera, zoom, color, strokeWidth, dimensions, dpr]);

  // Re-render when a remote image finishes decoding
  useEffect(() => {
    const handleImageLoaded = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const options = {
        lineWidth: strokeWidth,
        strokeStyle: color,
        lineCap: 'round',
        lineJoin: 'round',
      };
      RenderCanvas(canvas, options, elementsRef.current, camera, selection, undefined, zoom);
    };
    window.addEventListener('canvas-image-loaded', handleImageLoaded);
    return () => window.removeEventListener('canvas-image-loaded', handleImageLoaded);
  }, [camera, zoom, color, strokeWidth, selection]);

  // Dedicated realtime WebSocket event listeners
  useEffect(() => {
    if (!socket) {
      return;
    }

    const handleBoardState = (data: any) => {
      if (!Array.isArray(data)) {
        return;
      }
      if (data.length === 0 && boardId) {
        const seededRaw = localStorage.getItem(`seed-board:${boardId}`);
        if (seededRaw) {
          localStorage.removeItem(`seed-board:${boardId}`);
          const seededMap = deserializeMap(seededRaw);
          if (seededMap && seededMap.size > 0) {
            setElements(seededMap);
            seededMap.forEach((el) => {
              socket.emit('draw', { boardId, data: el });
            });
            setSelection(undefined);
            setCurrEle(undefined);
            return;
          }
        }
      }
      const hydrated = new Map<string, DrawingElement>();
      for (const el of data) {
        if (el && el.id) {
          hydrated.set(el.id, el);
        }
      }
      setElements(hydrated);
      setSelection(undefined);
      setCurrEle(undefined);
    };

    const handleDrawData = (data: any) => {
      if (!data || !data.id) {
        return;
      }
      addElement(data);
    };

    const handleUpdateData = (data: any) => {
      if (!data || !data.id) {
        return;
      }
      updateElement(data.id, data);
    };

    const handleDeleteElements = (data: any) => {
      const ids: string[] = Array.isArray(data?.ids)
        ? data.ids
        : data?.id
          ? [data.id]
          : [];
      if (ids.length === 0) {
        return;
      }

      const deletedElements: DrawingElement[] = [];
      for (const id of ids) {
        const el = elementsRef.current.get(id);
        if (el) {
          deletedElements.push(el);
        }
      }
      if (deletedElements.length > 0) {
        recordAction({ type: 'delete', elements: deletedElements });
      }

      removeElements(ids);
      setSelection((prev: any) => {
        const current = Array.isArray(prev) ? prev[0] : prev;
        if (current && ids.includes(current.id)) {
          return undefined;
        }
        return prev;
      });
    };

    const handleClearBoard = () => {
      if (elementsRef.current.size > 0) {
        recordAction({
          type: 'clear',
          elements: Array.from(elementsRef.current.values()),
        });
      }
      setElements(new Map());
      setSelection(undefined);
      setCurrEle(undefined);
    };

    const handleBoardReordered = (data: any) => {
      const order: string[] = Array.isArray(data?.order) ? data.order : [];
      if (order.length === 0) return;
      setElements((prev: Map<string, DrawingElement>) => {
        const next = new Map<string, DrawingElement>();
        for (const id of order) {
          const el = prev.get(id);
          if (el) next.set(id, el);
        }
        prev.forEach((el, id) => {
          if (!next.has(id)) next.set(id, el);
        });
        return next;
      });
    };

    socket.on('board-state', handleBoardState);
    socket.on('draw-data', handleDrawData);
    socket.on('update-data', handleUpdateData);
    socket.on('delete-elements', handleDeleteElements);
    socket.on('clear-board', handleClearBoard);
    socket.on('board-reordered', handleBoardReordered);

    return () => {
      socket.off('board-state', handleBoardState);
      socket.off('draw-data', handleDrawData);
      socket.off('update-data', handleUpdateData);
      socket.off('delete-elements', handleDeleteElements);
      socket.off('clear-board', handleClearBoard);
      socket.off('board-reordered', handleBoardReordered);
    };
  }, [socket, boardId, addElement, updateElement, removeElements, setElements, setSelection, recordAction]);

  const commitTextEditRef = useRef(commitTextEdit);
  commitTextEditRef.current = commitTextEdit;

  const actionsRef = useRef({
    addElement,
    removeElement,
    removeElements,
    updateElement,
    setElements,
    setSelection,
    recordAction,
    undo,
    redo,
    applyZoom,
  });
  actionsRef.current = {
    addElement,
    removeElement,
    removeElements,
    updateElement,
    setElements,
    setSelection,
    recordAction,
    undo,
    redo,
    applyZoom,
  };

  // Render-only effect (does not detach/re-attach pointer listeners)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const options = {
      lineWidth: strokeWidth,
      strokeStyle: color,
      fillColor,
      lineCap: 'round',
      lineJoin: 'round',
    };

    const dimmedIds = new Set<string>(pendingEraseIds);
    if (eraserPreviewEle) {
      dimmedIds.add(eraserPreviewEle.id);
    }

    const selectionNet =
      canvasState.mode === CanvasMode.SelectionNet && canvasState.current
        ? { origin: canvasState.origin, current: canvasState.current }
        : null;

    const hiddenIds =
      canvasState.mode === CanvasMode.Inserting &&
      canvasState.layerType === LayerType.Text &&
      currEle &&
      currEle.type === 'text'
        ? new Set<string>([currEle.id])
        : undefined;

    RenderCanvas(
      canvas,
      options,
      elements,
      camera,
      selection,
      dimmedIds.size > 0 ? dimmedIds : undefined,
      zoom,
      selectionNet,
      hiddenIds,
      snapPort
    );
  }, [
    elements,
    dimensions,
    canvasState,
    camera,
    zoom,
    currEle,
    eraserPreviewEle,
    snapPort,
    pendingEraseIds,
    color,
    strokeWidth,
    fillColor,
    selection,
  ]);

  // Stable event listeners attached once (prevents dropped Apple Pencil strokes)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const getOptions = () => ({
      lineWidth: strokeWidthRef.current,
      strokeStyle: colorRef.current,
      fillColor: fillColorRef.current,
      arrowEnd: arrowEndRef.current,
      lineCap: 'round',
      lineJoin: 'round',
    });

    const markEraseAtSegment = (from: Point, to: Point) => {
      const hits = findElementsAlongSegment(from, to, elementsRef.current, 10);
      if (hits.length === 0) {
        return;
      }
      let added = false;
      for (const hit of hits) {
        if (!pendingEraseRef.current.has(hit.id)) {
          pendingEraseRef.current.add(hit.id);
          added = true;
        }
      }
      if (added) {
        setPendingEraseIds(new Set(pendingEraseRef.current));
      }
    };

    const partialEraseAtSegment = (from: Point, to: Point) => {
      const radius = Math.max(8, strokeWidthRef.current * 1.5);
      const currentSnapshot = new Map(elementsRef.current);
      let changed = false;
      const toDelete: string[] = [];
      const toUpdate: DrawingElement[] = [];
      const toAdd: DrawingElement[] = [];

      currentSnapshot.forEach((el) => {
        const res = partiallyEraseElement(el, from, to, radius);
        if (res.action === 'keep') {
          return;
        }
        changed = true;
        if (
          !partialBatchRef.current.addedIds.has(el.id) &&
          !partialBatchRef.current.beforeMap.has(el.id)
        ) {
          partialBatchRef.current.beforeMap.set(el.id, el);
        }

        if (res.action === 'delete') {
          toDelete.push(el.id);
          currentSnapshot.delete(el.id);
        } else if (res.action === 'update' && res.updated) {
          toUpdate.push(res.updated);
          currentSnapshot.set(res.updated.id, res.updated);
        } else if (res.action === 'split' && res.updated) {
          toUpdate.push(res.updated);
          currentSnapshot.set(res.updated.id, res.updated);
          if (res.added) {
            for (const extra of res.added) {
              partialBatchRef.current.addedIds.add(extra.id);
              toAdd.push(extra);
              currentSnapshot.set(extra.id, extra);
            }
          }
        }
      });

      if (!changed) {
        return;
      }

      elementsRef.current = currentSnapshot;
      actionsRef.current.setElements(currentSnapshot);

      const sock = socketRef.current;
      const bId = boardIdRef.current;
      if (sock && bId) {
        if (toDelete.length > 0) {
          sock.emit('delete-elements', { boardId: bId, data: { ids: toDelete } });
        }
        for (const u of toUpdate) {
          sock.emit('update-board', { boardId: bId, data: u });
        }
        for (const a of toAdd) {
          sock.emit('draw', { boardId: bId, data: a });
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      e.preventDefault();
      isInteractingRef.current = true;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }

      const cs = canvasStateRef.current;
      const activeEl = currEleRef.current;

      if (
        cs.mode === CanvasMode.Inserting &&
        cs.layerType === LayerType.Text &&
        activeEl
      ) {
        commitTextEditRef.current();
        actionsRef.current.setSelection(undefined);
        return;
      }

      const cam = cameraRef.current;
      const z = zoomRef.current;
      const d = dprRef.current;
      const point = pointerEventToCanvasPoint(
        e as unknown as React.PointerEvent,
        cam,
        z,
        canvas
      );

      if (e.button === 1 || (cs.mode === CanvasMode.None && cs.layerType === LayerType.Pan)) {
        panReturnLayerRef.current =
          cs.mode === CanvasMode.None ? (cs.layerType ?? LayerType.None) : LayerType.None;
        setCanvasStateSync({
          mode: CanvasMode.Panning,
          origin: { x: e.clientX, y: e.clientY },
          initialCamera: { ...cam },
        });
        return;
      }

      if (isReadOnlyRef.current) {
        return;
      }

      const els = elementsRef.current;
      const options = getOptions();
      const generator = new Shape(ctx, options);
      const sock = socketRef.current;
      const bId = boardIdRef.current;

      if (cs.mode === CanvasMode.None && cs.layerType === LayerType.None) {
        const liveSelected = selectedElementsRef.current.map(
          (el) => els.get(el.id) ?? el
        );
        const isMultiSelect = e.shiftKey || e.ctrlKey || e.metaKey;

        if (liveSelected.length === 1 && !liveSelected[0].locked) {
          const rotateHit = getRotateHandleAtPoint(point, liveSelected[0]);
          if (rotateHit) {
            const center = getElementCenter(liveSelected[0]);
            const startAngle = Math.atan2(point.y - center.y, point.x - center.x);
            const clone =
              liveSelected[0].type === 'image'
                ? liveSelected[0]
                : structuredClone(liveSelected[0]);
            setCurrEleSync(liveSelected[0]);
            setCanvasStateSync({
              mode: CanvasMode.Rotating,
              center,
              startAngle,
              initialRotation: liveSelected[0].rotation || 0,
              element: clone,
            });
            return;
          }

          const handleHit = getResizeHandleAtPoint(point, liveSelected[0]);
          if (handleHit) {
            const bounds = getElementBounds(liveSelected[0]);
            const clone =
              liveSelected[0].type === 'image'
                ? liveSelected[0]
                : structuredClone(liveSelected[0]);
            setCurrEleSync(liveSelected[0]);
            setCanvasStateSync({
              mode: CanvasMode.Resizing,
              handle: handleHit.handle,
              initialBounds: {
                x: bounds.x,
                y: bounds.y,
                width: bounds.w,
                height: bounds.h,
              },
              origin: point,
              element: clone,
            });
            return;
          }
        } else if (liveSelected.length > 1) {
          const groupBounds = getGroupBounds(liveSelected);
          const groupHasLocked = liveSelected.some((el) => el.locked);
          if (!groupHasLocked && getGroupRotateHandleAtPoint(point, groupBounds)) {
            const center = {
              x: groupBounds.x + groupBounds.w / 2,
              y: groupBounds.y + groupBounds.h / 2,
            };
            const startAngle = Math.atan2(point.y - center.y, point.x - center.x);
            const clones = liveSelected.map((el) =>
              el.type === 'image' ? el : structuredClone(el)
            );
            setCurrEleSync(liveSelected[0]);
            setCanvasStateSync({
              mode: CanvasMode.Rotating,
              center,
              startAngle,
              initialRotation: 0,
              element: clones[0],
              elements: clones,
            });
            return;
          }

          const groupHandle = !groupHasLocked
            ? getGroupResizeHandleAtPoint(point, groupBounds)
            : null;
          if (groupHandle) {
            const clones = liveSelected.map((el) =>
              el.type === 'image' ? el : structuredClone(el)
            );
            setCurrEleSync(liveSelected[0]);
            setCanvasStateSync({
              mode: CanvasMode.Resizing,
              handle: groupHandle.handle,
              initialBounds: {
                x: groupBounds.x,
                y: groupBounds.y,
                width: groupBounds.w,
                height: groupBounds.h,
              },
              origin: point,
              element: clones[0],
              elements: clones,
            });
            return;
          }

          if (!isMultiSelect && !groupHasLocked && isPointInBounds(point, groupBounds)) {
            const clones = liveSelected.map((el) =>
              el.type === 'image' ? el : structuredClone(el)
            );
            setCurrEleSync(liveSelected[0]);
            setCanvasStateSync({
              mode: CanvasMode.Translating,
              current: point,
              id: clones[0].id,
              element: clones[0],
              elements: clones,
            });
            return;
          }
        }

        const hitEle = elementFinder(point, els);
        if (!hitEle || hitEle.type === 'eraser') {
          if (!isMultiSelect) {
            actionsRef.current.setSelection(undefined);
            setCurrEleSync(undefined);
          }
          setCanvasStateSync({
            mode: CanvasMode.SelectionNet,
            origin: point,
            current: point,
          });
          return;
        }

        if (isMultiSelect) {
          const targetGroup = expandWithGroupMembers([hitEle], els);
          const targetIds = new Set(targetGroup.map((el) => el.id));
          const allInSelection = targetGroup.every((el) =>
            liveSelected.some((sel) => sel.id === el.id)
          );
          const nextGroup = allInSelection
            ? liveSelected.filter((el) => !targetIds.has(el.id))
            : expandWithGroupMembers([...liveSelected, ...targetGroup], els);
          actionsRef.current.setSelection(nextGroup.length > 0 ? nextGroup : undefined);
          setCurrEleSync(nextGroup[0]);
          return;
        }

        const now = Date.now();
        const isEditableLabelShape =
          hitEle.type === 'text' ||
          hitEle.type === 'rectangle' ||
          hitEle.type === 'ellipse' ||
          hitEle.type === 'diamond';
        const isDoubleClickLabel =
          isEditableLabelShape &&
          lastTextTapRef.current.id === hitEle.id &&
          now - lastTextTapRef.current.time < 450;
        lastTextTapRef.current = { id: hitEle.id, time: now };

        if (isDoubleClickLabel && !hitEle.locked) {
          const ox = hitEle.dimensions.offsetX || 0;
          const oy = hitEle.dimensions.offsetY || 0;
          const screenPt =
            hitEle.type === 'text'
              ? {
                  x: (hitEle.dimensions.x + ox) * z + cam.x,
                  y: (hitEle.dimensions.y + oy) * z + cam.y,
                }
              : {
                  x: (hitEle.dimensions.x + ox + hitEle.dimensions.w / 2) * z + cam.x,
                  y: (hitEle.dimensions.y + oy + hitEle.dimensions.h / 2) * z + cam.y,
                };
          editingTextBeforeRef.current = structuredClone(hitEle);
          actionsRef.current.setSelection(undefined);
          setCurrEleSync(hitEle);
          setCurrText(hitEle.text || '');
          setCanvasStateSync({
            mode: CanvasMode.Inserting,
            layerType: LayerType.Text,
            current: screenPt,
          });
          setTimeout(() => {
            const el = inputRef.current;
            if (el) {
              el.focus();
              const len = el.value.length;
              el.setSelectionRange(len, len);
            }
          }, 0);
          return;
        }

        const selectedGroup = expandWithGroupMembers([hitEle], els);
        if (selectedGroup.length > 1) {
          actionsRef.current.setSelection(selectedGroup);
          setCurrEleSync(selectedGroup[0]);

          if (selectedGroup.some((el) => el.locked)) {
            return;
          }

          const clones = selectedGroup.map((el) =>
            el.type === 'image' ? el : structuredClone(el)
          );
          setCanvasStateSync({
            mode: CanvasMode.Translating,
            current: point,
            id: clones[0].id,
            element: clones[0],
            elements: clones,
          });
          return;
        }

        const newDimensions = {
          x: point.x - (hitEle.dimensions.offsetX || 0),
          y: point.y - (hitEle.dimensions.offsetY || 0),
        };

        actionsRef.current.setSelection([hitEle]);
        setCurrEleSync(hitEle);

        if (hitEle.locked) {
          return;
        }

        const cloneEle = hitEle.type === 'image' ? hitEle : structuredClone(hitEle);
        setCanvasStateSync({
          mode: CanvasMode.Translating,
          current: newDimensions,
          id: hitEle.id,
          element: cloneEle,
        });
      } else if (cs.mode === CanvasMode.None && cs.layerType === LayerType.Line) {
        actionsRef.current.setSelection(undefined);
        setCanvasStateSync({ mode: CanvasMode.Inserting, layerType: LayerType.Line });
        const nearStart = findNearestPort(point, els);
        const sx = nearStart ? nearStart.point.x : point.x;
        const sy = nearStart ? nearStart.point.y : point.y;
        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const line: any = generator.line(sx, sy, sx, sy, options);
        ctx.restore();
        if (line && nearStart) {
          line.startBinding = { elementId: nearStart.elementId, port: nearStart.port };
        }
        if (sock && bId) {
          sock.emit('draw', { boardId: bId, data: line });
        }
        setCurrEleSync(line);
        actionsRef.current.addElement(line);
      } else if (cs.mode === CanvasMode.None && cs.layerType === LayerType.Arrow) {
        actionsRef.current.setSelection(undefined);
        setCanvasStateSync({ mode: CanvasMode.Inserting, layerType: LayerType.Arrow });
        const nearStart = findNearestPort(point, els);
        const sx = nearStart ? nearStart.point.x : point.x;
        const sy = nearStart ? nearStart.point.y : point.y;
        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const arrow: any = generator.arrow(sx, sy, sx, sy, options);
        ctx.restore();
        if (arrow && nearStart) {
          arrow.startBinding = { elementId: nearStart.elementId, port: nearStart.port };
        }
        if (sock && bId) {
          sock.emit('draw', { boardId: bId, data: arrow });
        }
        setCurrEleSync(arrow);
        actionsRef.current.addElement(arrow);
      } else if (cs.mode === CanvasMode.None && cs.layerType === LayerType.Diamond) {
        actionsRef.current.setSelection(undefined);
        setCanvasStateSync({ mode: CanvasMode.Inserting, layerType: LayerType.Diamond });
        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const diamond: any = generator.diamond(point.x, point.y, 0, 0, options);
        ctx.restore();
        setCurrEleSync(diamond);
        actionsRef.current.addElement(diamond);
        if (sock && bId) {
          sock.emit('draw', { boardId: bId, data: diamond });
        }
      } else if (cs.mode === CanvasMode.None && cs.layerType === LayerType.Rectangle) {
        actionsRef.current.setSelection(undefined);
        setCanvasStateSync({ mode: CanvasMode.Inserting, layerType: LayerType.Rectangle });
        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const rect: any = generator.rectangle(point.x, point.y, 0, 0, options);
        ctx.restore();
        setCurrEleSync(rect);
        actionsRef.current.addElement(rect);
        if (sock && bId) {
          sock.emit('draw', { boardId: bId, data: rect });
        }
      } else if (cs.mode === CanvasMode.None && cs.layerType === LayerType.Ellipse) {
        actionsRef.current.setSelection(undefined);
        setCanvasStateSync({ mode: CanvasMode.Inserting, layerType: LayerType.Ellipse });
        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const ellipse: any = generator.ellipse(point.x, point.y, 0, 0, options);
        ctx.restore();
        setCurrEleSync(ellipse);
        actionsRef.current.addElement(ellipse);
        if (sock && bId) {
          sock.emit('draw', { boardId: bId, data: ellipse });
        }
      } else if (cs.mode === CanvasMode.None && cs.layerType === LayerType.Text) {
        actionsRef.current.setSelection(undefined);
        const pt = { x: e.clientX, y: e.clientY } as Point;
        setCanvasStateSync({ mode: CanvasMode.Inserting, layerType: LayerType.Text, current: pt });
        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const text: any = generator.textBox(point.x, point.y, 0, 0, currTextRef.current, options);
        ctx.restore();
        setCurrEleSync(text);
        actionsRef.current.addElement(text);
        if (sock && bId) {
          sock.emit('draw', { boardId: bId, data: text });
        }
        setTimeout(() => {
          inputRef.current?.focus();
        }, 0);
      } else if (cs.mode === CanvasMode.None && cs.layerType === LayerType.Brush) {
        actionsRef.current.setSelection(undefined);
        const points = [{ x: point.x, y: point.y }];
        setCanvasStateSync({
          mode: CanvasMode.Inserting,
          layerType: LayerType.Brush,
          current: points,
        });
        const brushOptions = { ...options, lineWidth: brushWidthRef.current };
        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const brush: any = generator.brush(point.x, point.y, 5, 5, points, brushOptions);
        ctx.restore();
        if (brush) {
          const nextMap = new Map(els);
          nextMap.set(brush.id, brush);
          elementsRef.current = nextMap;
          setCurrEleSync(brush);
          actionsRef.current.addElement(brush);
          lastBrushSyncRef.current = Date.now();
          if (sock && bId) {
            sock.emit('draw', { boardId: bId, data: brush });
          }
        }
      } else if (cs.mode === CanvasMode.None && cs.layerType === LayerType.Eraser) {
        actionsRef.current.setSelection(undefined);
        setCurrEleSync(undefined);
        setCanvasStateSync({
          mode: CanvasMode.Inserting,
          layerType: LayerType.Eraser,
          current: point,
        });
        if (eraserModeRef.current === 'partial') {
          partialBatchRef.current = { beforeMap: new Map(), addedIds: new Set() };
          partialEraseAtSegment(point, point);
        } else {
          pendingEraseRef.current = new Set();
          setPendingEraseIds(new Set());
          markEraseAtSegment(point, point);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      e.preventDefault();
      isInteractingRef.current = false;
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      const cs = canvasStateRef.current;
      const activeEl = currEleRef.current;
      const els = elementsRef.current;
      const sock = socketRef.current;
      const bId = boardIdRef.current;

      if (cs.mode === CanvasMode.Panning) {
        setCanvasStateSync({
          mode: CanvasMode.None,
          layerType: panReturnLayerRef.current ?? LayerType.Pan,
        });
        panReturnLayerRef.current = null;
        return;
      }

      if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Eraser) {
        if (eraserModeRef.current === 'partial') {
          const { beforeMap, addedIds } = partialBatchRef.current;
          const removed: DrawingElement[] = [];
          const updated: { before: DrawingElement; after: DrawingElement }[] = [];
          const added: DrawingElement[] = [];

          beforeMap.forEach((beforeEl, id) => {
            const afterEl = els.get(id);
            if (!afterEl) {
              removed.push(beforeEl);
            } else if (afterEl !== beforeEl) {
              updated.push({ before: beforeEl, after: afterEl });
            }
          });
          addedIds.forEach((id) => {
            const el = els.get(id);
            if (el) {
              added.push(el);
            }
          });

          if (removed.length > 0 || updated.length > 0 || added.length > 0) {
            actionsRef.current.recordAction({ type: 'batch', removed, added, updated });
          }
          partialBatchRef.current = { beforeMap: new Map(), addedIds: new Set() };
        } else {
          const idsToDelete = Array.from(pendingEraseRef.current);
          if (idsToDelete.length > 0) {
            const deletedElements: DrawingElement[] = [];
            for (const id of idsToDelete) {
              const el = els.get(id);
              if (el) {
                deletedElements.push(el);
              }
            }
            if (deletedElements.length > 0) {
              actionsRef.current.recordAction({ type: 'delete', elements: deletedElements });
            }
            actionsRef.current.removeElements(idsToDelete);
            const curSel = selectedElementsRef.current[0];
            if (curSel && idsToDelete.includes(curSel.id)) {
              actionsRef.current.setSelection(undefined);
              setCurrEleSync(undefined);
            }
            if (sock && bId) {
              sock.emit('delete-elements', { boardId: bId, data: { ids: idsToDelete } });
            }
          }
          pendingEraseRef.current = new Set();
          setPendingEraseIds(new Set());
        }
        setEraserPreviewEle(null);
        setCurrEleSync(undefined);
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.Eraser });
        return;
      }

      if (cs.mode === CanvasMode.SelectionNet) {
        const endPt = cs.current || cs.origin;
        const rawHits = findElementsInRect(cs.origin, endPt, els);
        const hits = expandWithGroupMembers(rawHits, els);
        const isMultiSelect = e.shiftKey || e.ctrlKey || e.metaKey;
        const prevSel = selectedElementsRef.current;
        if (isMultiSelect && prevSel.length > 0) {
          const merged = expandWithGroupMembers([...prevSel, ...hits], els);
          actionsRef.current.setSelection(merged.length > 0 ? merged : undefined);
        } else {
          actionsRef.current.setSelection(hits.length > 0 ? hits : undefined);
        }
        setCurrEleSync(hits[0]);
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.None });
        return;
      }

      if (
        cs.mode === CanvasMode.Resizing ||
        cs.mode === CanvasMode.Translating ||
        cs.mode === CanvasMode.Rotating
      ) {
        setSnapPort(null);
        if ('elements' in cs && cs.elements && cs.elements.length > 1) {
          const updatedPairs: { before: DrawingElement; after: DrawingElement }[] = [];
          for (const beforeEl of cs.elements) {
            const afterEl = els.get(beforeEl.id) ?? beforeEl;
            updatedPairs.push({ before: beforeEl, after: afterEl });
          }
          actionsRef.current.recordAction({
            type: 'batch',
            removed: [],
            added: [],
            updated: updatedPairs,
          });
        } else if (activeEl) {
          const latest = els.get(activeEl.id) ?? activeEl;
          actionsRef.current.recordAction({
            type: 'update',
            before: cs.element,
            after: latest,
          });
        }
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.None });
        return;
      }

      if (!activeEl) {
        return;
      }

      const finalized = els.get(activeEl.id) ?? activeEl;

      if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Rectangle) {
        actionsRef.current.recordAction({ type: 'add', elements: [finalized] });
        setCurrEleSync(undefined);
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.Rectangle });
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Diamond) {
        actionsRef.current.recordAction({ type: 'add', elements: [finalized] });
        setCurrEleSync(undefined);
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.Diamond });
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Line) {
        setSnapPort(null);
        actionsRef.current.recordAction({ type: 'add', elements: [finalized] });
        setCurrEleSync(undefined);
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.Line });
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Arrow) {
        setSnapPort(null);
        actionsRef.current.recordAction({ type: 'add', elements: [finalized] });
        setCurrEleSync(undefined);
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.Arrow });
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Ellipse) {
        actionsRef.current.recordAction({ type: 'add', elements: [finalized] });
        setCurrEleSync(undefined);
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.Ellipse });
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Brush) {
        const finalized = els.get(activeEl.id) ?? activeEl;
        if (brushRafRef.current !== null) {
          cancelAnimationFrame(brushRafRef.current);
          brushRafRef.current = null;
        }
        actionsRef.current.updateElement(finalized.id, finalized);
        actionsRef.current.recordAction({ type: 'add', elements: [finalized] });
        if (sock && bId) {
          sock.emit('update-board', { data: finalized, boardId: bId });
        }
        setCurrEleSync(undefined);
        setCanvasStateSync({ mode: CanvasMode.None, layerType: LayerType.Brush });
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      e.preventDefault();

      const cs = canvasStateRef.current;
      const cam = cameraRef.current;
      const z = zoomRef.current;
      const d = dprRef.current;
      const els = elementsRef.current;
      const sock = socketRef.current;
      const bId = boardIdRef.current;
      const options = getOptions();
      const generator = new Shape(ctx, options);

      const point = pointerEventToCanvasPoint(
        e as unknown as React.PointerEvent,
        cam,
        z,
        canvas
      );

      if (cs.mode === CanvasMode.Panning) {
        setCamera({
          x: cs.initialCamera.x + (e.clientX - cs.origin.x),
          y: cs.initialCamera.y + (e.clientY - cs.origin.y),
        });
        return;
      }

      if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Eraser) {
        const prevPt = (cs.current as Point) || point;
        if (eraserModeRef.current === 'partial') {
          partialEraseAtSegment(prevPt, point);
        } else {
          markEraseAtSegment(prevPt, point);
        }
        cs.current = point;
        return;
      }

      if (cs.mode === CanvasMode.SelectionNet) {
        setCanvasStateSync({
          mode: CanvasMode.SelectionNet,
          origin: cs.origin,
          current: point,
        });
        return;
      }

      if (cs.mode === CanvasMode.None) {
        if (cs.layerType === LayerType.Eraser) {
          if (eraserModeRef.current === 'element') {
            const hit = elementFinder(point, els);
            setEraserPreviewEle((prev) => (prev?.id === hit?.id ? prev : hit));
          } else {
            setEraserPreviewEle(null);
          }
          return;
        }

        if (cs.layerType === LayerType.None) {
          const liveSelected = selectedElementsRef.current.map(
            (el) => els.get(el.id) ?? el
          );
          if (liveSelected.length === 1 && !liveSelected[0].locked) {
            if (getRotateHandleAtPoint(point, liveSelected[0])) {
              setHoverCursor('grab');
              return;
            }
            const handleHit = getResizeHandleAtPoint(point, liveSelected[0]);
            if (handleHit) {
              setHoverCursor(handleHit.cursor);
              return;
            }
          } else if (liveSelected.length > 1 && !liveSelected.some((el) => el.locked)) {
            const groupBounds = getGroupBounds(liveSelected);
            if (getGroupRotateHandleAtPoint(point, groupBounds)) {
              setHoverCursor('grab');
              return;
            }
            const groupHandle = getGroupResizeHandleAtPoint(point, groupBounds);
            if (groupHandle) {
              setHoverCursor(groupHandle.cursor);
              return;
            }
            if (isPointInBounds(point, groupBounds)) {
              setHoverCursor('move');
              return;
            }
          }
          const hoverEle = elementFinder(point, els);
          setHoverCursor(hoverEle && !hoverEle.locked ? 'move' : 'default');
          return;
        }

        if (cs.layerType === LayerType.Arrow || cs.layerType === LayerType.Line) {
          const near = findNearestPort(point, els);
          setSnapPort((prev) => {
            if (!near && !prev) return prev;
            if (near && prev && prev.x === near.point.x && prev.y === near.point.y) return prev;
            return near ? near.point : null;
          });
        } else if (snapPort) {
          setSnapPort(null);
        }

        return;
      }

      if (cs.mode === CanvasMode.Rotating) {
        const currAngle = Math.atan2(point.y - cs.center.y, point.x - cs.center.x);
        let deltaAngle = currAngle - cs.startAngle;
        if (e.shiftKey) {
          const snap = Math.PI / 12;
          deltaAngle = Math.round(deltaAngle / snap) * snap;
        }

        if ('elements' in cs && cs.elements && cs.elements.length > 1) {
          const rotatedGroup = rotateGroupElements(cs.elements, cs.center, deltaAngle);
          const nextMap = new Map(els);
          const changedIds = new Set<string>();
          for (const r of rotatedGroup) {
            nextMap.set(r.id, r);
            changedIds.add(r.id);
          }
          const boundArrows = updateBoundArrows(changedIds, nextMap);
          elementsRef.current = nextMap;
          actionsRef.current.setElements(nextMap);
          actionsRef.current.setSelection(rotatedGroup);
          setCurrEleSync(rotatedGroup[0]);
          if (sock && bId) {
            for (const r of rotatedGroup) {
              sock.emit('update-board', { data: r, boardId: bId });
            }
            for (const ba of boundArrows) {
              sock.emit('update-board', { data: ba, boardId: bId });
            }
          }
          return;
        }

        const nextRotation = cs.initialRotation + deltaAngle;
        const rotated: DrawingElement = {
          ...cs.element,
          rotation: nextRotation,
        };
        const nextMap = new Map(els);
        nextMap.set(rotated.id, rotated);
        const boundArrows = updateBoundArrows(new Set([rotated.id]), nextMap);
        elementsRef.current = nextMap;
        actionsRef.current.setElements(nextMap);
        setCurrEleSync(rotated);
        actionsRef.current.setSelection([rotated]);
        if (sock && bId) {
          sock.emit('update-board', { data: rotated, boardId: bId });
          for (const ba of boundArrows) {
            sock.emit('update-board', { data: ba, boardId: bId });
          }
        }
        return;
      }

      if (cs.mode === CanvasMode.Resizing) {
        const delta = {
          x: point.x - cs.origin.x,
          y: point.y - cs.origin.y,
        };
        if ('elements' in cs && cs.elements && cs.elements.length > 1) {
          const origBounds = {
            x: cs.initialBounds.x,
            y: cs.initialBounds.y,
            w: cs.initialBounds.width,
            h: cs.initialBounds.height,
          };
          const resizedGroup = resizeGroupElements(
            cs.elements,
            origBounds,
            cs.handle,
            delta,
            e.shiftKey
          );
          const nextMap = new Map(els);
          const changedIds = new Set<string>();
          for (const r of resizedGroup) {
            nextMap.set(r.id, r);
            changedIds.add(r.id);
          }
          const boundArrows = updateBoundArrows(changedIds, nextMap);
          elementsRef.current = nextMap;
          actionsRef.current.setElements(nextMap);
          actionsRef.current.setSelection(resizedGroup);
          setCurrEleSync(resizedGroup[0]);
          if (sock && bId) {
            for (const r of resizedGroup) {
              sock.emit('update-board', { data: r, boardId: bId });
            }
            for (const ba of boundArrows) {
              sock.emit('update-board', { data: ba, boardId: bId });
            }
          }
          return;
        }

        let resized = resizeElement(cs.element, cs.handle, delta, e.shiftKey);
        if (
          (cs.element.type === 'arrow' || cs.element.type === 'line') &&
          (cs.handle === 'line-start' || cs.handle === 'line-end')
        ) {
          const ox = cs.element.dimensions.offsetX || 0;
          const oy = cs.element.dimensions.offsetY || 0;
          const draggedPt =
            cs.handle === 'line-start'
              ? {
                  x: (cs.element.x1 ?? cs.element.dimensions.x) + ox + delta.x,
                  y: (cs.element.y1 ?? cs.element.dimensions.y) + oy + delta.y,
                }
              : {
                  x: (cs.element.x2 ?? cs.element.dimensions.x + cs.element.dimensions.w) + ox + delta.x,
                  y: (cs.element.y2 ?? cs.element.dimensions.y + cs.element.dimensions.h) + oy + delta.y,
                };
          const nearPort = !e.shiftKey ? findNearestPort(draggedPt, els, cs.element.id) : null;
          setSnapPort(nearPort ? nearPort.point : null);

          const x1 = cs.handle === 'line-start' && nearPort ? nearPort.point.x : (resized.x1 ?? resized.dimensions.x);
          const y1 = cs.handle === 'line-start' && nearPort ? nearPort.point.y : (resized.y1 ?? resized.dimensions.y);
          const x2 = cs.handle === 'line-end' && nearPort ? nearPort.point.x : (resized.x2 ?? resized.dimensions.x + resized.dimensions.w);
          const y2 = cs.handle === 'line-end' && nearPort ? nearPort.point.y : (resized.y2 ?? resized.dimensions.y + resized.dimensions.h);

          const nextStartBinding =
            cs.handle === 'line-start'
              ? nearPort
                ? { elementId: nearPort.elementId, port: nearPort.port }
                : undefined
              : cs.element.startBinding;
          const nextEndBinding =
            cs.handle === 'line-end'
              ? nearPort
                ? { elementId: nearPort.elementId, port: nearPort.port }
                : undefined
              : cs.element.endBinding;
          const routedPoints =
            cs.element.type === 'arrow'
              ? computeArrowPath(x1, y1, x2, y2, nextStartBinding, nextEndBinding)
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

          resized = {
            ...resized,
            x1,
            y1,
            x2,
            y2,
            points: routedPoints,
            startBinding: nextStartBinding,
            endBinding: nextEndBinding,
            dimensions: {
              ...resized.dimensions,
              x: minX,
              y: minY,
              w: Math.max(0, maxX - minX),
              h: Math.max(0, maxY - minY),
            },
          };
        }
        const nextMap = new Map(els);
        nextMap.set(resized.id, resized);
        const boundArrows = updateBoundArrows(new Set([resized.id]), nextMap);
        elementsRef.current = nextMap;
        actionsRef.current.setElements(nextMap);
        setCurrEleSync(resized);
        actionsRef.current.setSelection([resized]);

        if (sock && bId) {
          sock.emit('update-board', { data: resized, boardId: bId });
          for (const ba of boundArrows) {
            sock.emit('update-board', { data: ba, boardId: bId });
          }
        }
        return;
      }

      const activeEl = currEleRef.current;
      if (!activeEl) {
        return;
      }

      if (cs.mode === CanvasMode.Translating) {
        const origin = cs.current as Point;
        if ('elements' in cs && cs.elements && cs.elements.length > 1) {
          const dx = point.x - origin.x;
          const dy = point.y - origin.y;
          const nextMap = new Map(els);
          const movedGroup: DrawingElement[] = [];
          const changedIds = new Set<string>();
          for (const orig of cs.elements) {
            const moved: DrawingElement = {
              ...orig,
              dimensions: {
                ...orig.dimensions,
                offsetX: (orig.dimensions.offsetX || 0) + dx,
                offsetY: (orig.dimensions.offsetY || 0) + dy,
              },
            };
            nextMap.set(moved.id, moved);
            movedGroup.push(moved);
            changedIds.add(moved.id);
          }
          const boundArrows = updateBoundArrows(changedIds, nextMap);
          elementsRef.current = nextMap;
          actionsRef.current.setElements(nextMap);
          actionsRef.current.setSelection(movedGroup);
          setCurrEleSync(movedGroup[0]);
          if (sock && bId) {
            for (const m of movedGroup) {
              sock.emit('update-board', { data: m, boardId: bId });
            }
            for (const ba of boundArrows) {
              sock.emit('update-board', { data: ba, boardId: bId });
            }
          }
          return;
        }

        const offsetX = point.x - origin.x;
        const offsetY = point.y - origin.y;

        const updated: DrawingElement = {
          ...activeEl,
          dimensions: {
            ...activeEl.dimensions,
            offsetX,
            offsetY,
          },
        };

        const nextMap = new Map(els);
        nextMap.set(updated.id, updated);
        const boundArrows = updateBoundArrows(new Set([updated.id]), nextMap);
        elementsRef.current = nextMap;
        actionsRef.current.setElements(nextMap);
        setCurrEleSync(updated);
        actionsRef.current.setSelection([updated]);

        if (sock && bId) {
          sock.emit('update-board', { data: updated, boardId: bId });
          for (const ba of boundArrows) {
            sock.emit('update-board', { data: ba, boardId: bId });
          }
        }
        return;
      }

      if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Line) {
        const ox = activeEl.x1 ?? activeEl.dimensions.x;
        const oy = activeEl.y1 ?? activeEl.dimensions.y;
        const nearEnd = !e.shiftKey ? findNearestPort(point, els, activeEl.id) : null;
        let endX = nearEnd ? nearEnd.point.x : point.x;
        let endY = nearEnd ? nearEnd.point.y : point.y;
        setSnapPort(nearEnd ? nearEnd.point : null);

        if (e.shiftKey) {
          const dx = point.x - ox;
          const dy = point.y - oy;
          const angle = Math.atan2(dy, dx);
          const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(dx, dy);
          endX = Math.round(ox + Math.cos(snapped) * len);
          endY = Math.round(oy + Math.sin(snapped) * len);
        }

        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const newLine: any = generator.line(ox, oy, endX, endY, activeEl.options, null, activeEl.id);
        ctx.restore();
        if (newLine) {
          if (activeEl.startBinding) newLine.startBinding = activeEl.startBinding;
          if (nearEnd) {
            newLine.endBinding = { elementId: nearEnd.elementId, port: nearEnd.port };
          }
        }
        actionsRef.current.updateElement(activeEl.id, newLine);
        if (sock && bId) {
          sock.emit('update-board', { data: newLine, boardId: bId });
        }
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Arrow) {
        const ox = activeEl.x1 ?? activeEl.dimensions.x;
        const oy = activeEl.y1 ?? activeEl.dimensions.y;
        const nearEnd = !e.shiftKey ? findNearestPort(point, els, activeEl.id) : null;
        let endX = nearEnd ? nearEnd.point.x : point.x;
        let endY = nearEnd ? nearEnd.point.y : point.y;
        setSnapPort(nearEnd ? nearEnd.point : null);

        if (e.shiftKey) {
          const dx = point.x - ox;
          const dy = point.y - oy;
          const angle = Math.atan2(dy, dx);
          const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(dx, dy);
          endX = Math.round(ox + Math.cos(snapped) * len);
          endY = Math.round(oy + Math.sin(snapped) * len);
        }

        const nextEndBinding = nearEnd
          ? { elementId: nearEnd.elementId, port: nearEnd.port }
          : undefined;
        const routedPoints = computeArrowPath(
          ox,
          oy,
          endX,
          endY,
          activeEl.startBinding,
          nextEndBinding
        );

        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const newArrow: any = generator.arrow(
          ox,
          oy,
          endX,
          endY,
          activeEl.options,
          null,
          activeEl.id,
          routedPoints
        );
        ctx.restore();
        if (newArrow) {
          if (activeEl.startBinding) newArrow.startBinding = activeEl.startBinding;
          if (nextEndBinding) newArrow.endBinding = nextEndBinding;
        }
        actionsRef.current.updateElement(activeEl.id, newArrow);
        if (sock && bId) {
          sock.emit('update-board', { data: newArrow, boardId: bId });
        }
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Diamond) {
        const ox = activeEl.dimensions.x;
        const oy = activeEl.dimensions.y;
        const dx = point.x - ox;
        const dy = point.y - oy;
        let x = Math.min(ox, point.x);
        let y = Math.min(oy, point.y);
        let w = Math.abs(dx);
        let h = Math.abs(dy);

        if (e.shiftKey) {
          const size = Math.max(w, h);
          x = dx < 0 ? ox - size : ox;
          y = dy < 0 ? oy - size : oy;
          w = size;
          h = size;
        }

        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const newDiamond: any = generator.diamond(x, y, w, h, activeEl.options, null, activeEl.id);
        ctx.restore();
        actionsRef.current.updateElement(activeEl.id, newDiamond);
        if (sock && bId) {
          sock.emit('update-board', { data: newDiamond, boardId: bId });
        }
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Rectangle) {
        const ox = activeEl.dimensions.x;
        const oy = activeEl.dimensions.y;
        const dx = point.x - ox;
        const dy = point.y - oy;
        let x = Math.min(ox, point.x);
        let y = Math.min(oy, point.y);
        let w = Math.abs(dx);
        let h = Math.abs(dy);

        if (e.shiftKey) {
          const size = Math.max(w, h);
          x = dx < 0 ? ox - size : ox;
          y = dy < 0 ? oy - size : oy;
          w = size;
          h = size;
        }

        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const newRect: any = generator.rectangle(x, y, w, h, activeEl.options, null, activeEl.id);
        ctx.restore();
        actionsRef.current.updateElement(activeEl.id, newRect);
        if (sock && bId) {
          sock.emit('update-board', { data: newRect, boardId: bId });
        }
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Ellipse) {
        const ox = activeEl.dimensions.x;
        const oy = activeEl.dimensions.y;
        const dx = point.x - ox;
        const dy = point.y - oy;
        let x = Math.min(ox, point.x);
        let y = Math.min(oy, point.y);
        let w = Math.abs(dx);
        let h = Math.abs(dy);

        if (e.shiftKey) {
          const size = Math.max(w, h);
          x = dx < 0 ? ox - size : ox;
          y = dy < 0 ? oy - size : oy;
          w = size;
          h = size;
        }

        ctx.save();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.translate(cam.x, cam.y);
        ctx.scale(z, z);
        const newEllipse: any = generator.ellipse(x, y, w, h, activeEl.options, null, activeEl.id);
        ctx.restore();
        actionsRef.current.updateElement(activeEl.id, newEllipse);
        if (sock && bId) {
          sock.emit('update-board', { data: newEllipse, boardId: bId });
        }
      } else if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Brush) {
        const coalesced =
          typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
        const rawEvents = coalesced.length > 0 ? coalesced : [e];

        const existingPts = (cs.current as Point[]) || [];
        const newPts = [...existingPts];
        for (const ce of rawEvents) {
          const cp = pointerEventToCanvasPoint(
            ce as unknown as React.PointerEvent,
            cam,
            z,
            canvas
          );
          const last = newPts[newPts.length - 1];
          if (!last || last.x !== cp.x || last.y !== cp.y) {
            newPts.push(cp);
          }
        }
        cs.current = newPts;

        let minX = Number.MAX_SAFE_INTEGER;
        let minY = Number.MAX_SAFE_INTEGER;
        let maxX = Number.MIN_SAFE_INTEGER;
        let maxY = Number.MIN_SAFE_INTEGER;

        for (let i = 0; i < newPts.length; i++) {
          minX = Math.min(newPts[i].x, minX);
          maxX = Math.max(newPts[i].x, maxX);
          minY = Math.min(newPts[i].y, minY);
          maxY = Math.max(newPts[i].y, maxY);
        }

        const newSvg = generator.brush(
          minX,
          minY,
          Math.abs(maxX - minX),
          Math.abs(maxY - minY),
          newPts,
          activeEl.options,
          null,
          activeEl.id
        );

        if (newSvg) {
          elementsRef.current.set(activeEl.id, newSvg);
          currEleRef.current = newSvg;
          if (brushRafRef.current === null) {
            brushRafRef.current = requestAnimationFrame(() => {
              brushRafRef.current = null;
              RenderCanvas(
                canvas,
                getOptions(),
                elementsRef.current,
                cameraRef.current,
                selectionRef.current,
                undefined,
                zoomRef.current
              );
            });
          }

          const now = Date.now();
          if (now - lastBrushSyncRef.current >= 32) {
            lastBrushSyncRef.current = now;
            actionsRef.current.updateElement(activeEl.id, newSvg);
            if (sock && bId) {
              sock.emit('update-board', { data: newSvg, boardId: bId });
            }
          }
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const cs = canvasStateRef.current;
      const activeEl = currEleRef.current;
      const els = elementsRef.current;
      const sock = socketRef.current;
      const bId = boardIdRef.current;

      if (cs.mode === CanvasMode.Inserting && cs.layerType === LayerType.Text && activeEl) {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitTextEditRef.current();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          const editingBefore = editingTextBeforeRef.current;
          editingTextBeforeRef.current = null;
          if (!editingBefore) {
            actionsRef.current.removeElement(activeEl.id);
          }
          setCanvasStateSync({
            mode: CanvasMode.None,
            layerType: editingBefore ? LayerType.None : LayerType.Text,
          });
          setCurrText('');
          setCurrEleSync(undefined);
        }
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          actionsRef.current.redo(sock, bId);
        } else {
          actionsRef.current.undo(sock, bId);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        actionsRef.current.redo(sock, bId);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedElementsRef.current.length > 0) {
        e.preventDefault();
        copiedElementsRef.current = selectedElementsRef.current.map((el) => {
          const live = els.get(el.id) ?? el;
          return live.type === 'image' ? { ...live } : structuredClone(live);
        });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        actionsRef.current.applyZoom(zoomRef.current + 0.15);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        actionsRef.current.applyZoom(zoomRef.current - 0.15);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        actionsRef.current.applyZoom(1);
        return;
      }

      if (isReadOnlyRef.current) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g' && selectedElementsRef.current.length > 0) {
        e.preventDefault();
        const liveTargets = selectedElementsRef.current.map((el) => els.get(el.id) ?? el);
        if (liveTargets.some((el) => el.locked)) return;

        if (e.shiftKey) {
          // Ungroup
          if (!liveTargets.some((el) => Boolean(el.groupId))) return;
          const nextMap = new Map(els);
          const updatedPairs: { before: DrawingElement; after: DrawingElement }[] = [];
          for (const el of liveTargets) {
            const { groupId: _removed, ...rest } = el;
            const after = rest as DrawingElement;
            updatedPairs.push({ before: el, after });
            nextMap.set(after.id, after);
          }
          actionsRef.current.setElements(nextMap);
          actionsRef.current.setSelection(updatedPairs.map((p) => p.after));
          actionsRef.current.recordAction({
            type: 'batch',
            removed: [],
            added: [],
            updated: updatedPairs,
          });
          if (sock && bId) {
            for (const pair of updatedPairs) {
              sock.emit('update-board', { boardId: bId, data: pair.after });
            }
          }
        } else if (liveTargets.length > 1) {
          // Group
          const newGroupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const nextMap = new Map(els);
          const updatedPairs: { before: DrawingElement; after: DrawingElement }[] = [];
          for (const el of liveTargets) {
            const after = { ...el, groupId: newGroupId };
            updatedPairs.push({ before: el, after });
            nextMap.set(after.id, after);
          }
          actionsRef.current.setElements(nextMap);
          actionsRef.current.setSelection(updatedPairs.map((p) => p.after));
          actionsRef.current.recordAction({
            type: 'batch',
            removed: [],
            added: [],
            updated: updatedPairs,
          });
          if (sock && bId) {
            for (const pair of updatedPairs) {
              sock.emit('update-board', { boardId: bId, data: pair.after });
            }
          }
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElementsRef.current.length > 0) {
        e.preventDefault();
        const liveTargets = selectedElementsRef.current
          .map((el) => els.get(el.id) ?? el)
          .filter((el) => !el.locked);
        if (liveTargets.length === 0) return;
        const idsToDelete = liveTargets.map((el) => el.id);
        actionsRef.current.recordAction({ type: 'delete', elements: liveTargets });
        actionsRef.current.removeElements(idsToDelete);
        actionsRef.current.setSelection(undefined);
        setCurrEleSync(undefined);
        if (sock && bId) {
          sock.emit('delete-elements', { boardId: bId, data: { ids: idsToDelete } });
        }
      }
    };

    const onPaste = (event: ClipboardEvent) => {
      if (isReadOnlyRef.current) {
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        return;
      }

      const cam = cameraRef.current;
      const z = zoomRef.current;
      const dims = dimensionsRef.current;
      const sock = socketRef.current;
      const bId = boardIdRef.current;
      const generator = new Shape(ctx, getOptions());

      let hasImageInClipboard = false;
      if (event.clipboardData) {
        const items = event.clipboardData.items;
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            hasImageInClipboard = true;
            const file = item.getAsFile();
            if (file) {
              const reader = new FileReader();
              reader.onload = () => {
                const rawDataUrl = reader.result;
                if (typeof rawDataUrl !== 'string') return;

                const image = new Image();
                image.onload = () => {
                  const maxEncodeDim = 1200;
                  let encW = image.width;
                  let encH = image.height;
                  if (encW > maxEncodeDim || encH > maxEncodeDim) {
                    const scale = Math.min(maxEncodeDim / encW, maxEncodeDim / encH);
                    encW = Math.round(encW * scale);
                    encH = Math.round(encH * scale);
                  }

                  let compressedUrl = rawDataUrl;
                  const offscreen = document.createElement('canvas');
                  offscreen.width = encW;
                  offscreen.height = encH;
                  const octx = offscreen.getContext('2d');
                  if (octx) {
                    octx.drawImage(image, 0, 0, encW, encH);
                    const webp = offscreen.toDataURL('image/webp', 0.82);
                    compressedUrl = webp.startsWith('data:image/webp')
                      ? webp
                      : offscreen.toDataURL('image/png');
                  }

                  const maxDisplayDim = 600;
                  let w = encW;
                  let h = encH;
                  if (w > maxDisplayDim) {
                    const ratio = maxDisplayDim / w;
                    w = Math.round(w * ratio);
                    h = Math.round(h * ratio);
                  }
                  const posX = Math.round((dims.width / 2 - cam.x) / z - w / 2);
                  const posY = Math.round((dims.height / 2 - cam.y) / z - h / 2);
                  const newImg = generator.img(posX, posY, w, h, compressedUrl);
                  if (newImg) {
                    actionsRef.current.addElement(newImg);
                    actionsRef.current.recordAction({ type: 'add', elements: [newImg] });
                    if (sock && bId) {
                      sock.emit('draw', { boardId: bId, data: newImg });
                    }
                  }
                };
                image.src = rawDataUrl;
              };
              reader.readAsDataURL(file);
            }
          }
        }
      }

      if (!hasImageInClipboard && copiedElementsRef.current.length > 0) {
        const nextMap = new Map(elementsRef.current);
        const pasted: DrawingElement[] = [];
        const groupIdMap = new Map<string, string>();
        for (let i = 0; i < copiedElementsRef.current.length; i++) {
          const src = copiedElementsRef.current[i];
          const cloned: DrawingElement =
            src.type === 'image' ? { ...src } : structuredClone(src);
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
          pasted.push(cloned);
        }
        copiedElementsRef.current = pasted.map((el) =>
          el.type === 'image' ? { ...el } : structuredClone(el)
        );
        actionsRef.current.setElements(nextMap);
        actionsRef.current.setSelection(pasted);
        actionsRef.current.recordAction({ type: 'add', elements: pasted });
        if (sock && bId) {
          for (const p of pasted) {
            sock.emit('draw', { boardId: bId, data: p });
          }
        }
      }
    };

    // Prevent iPadOS Safari Scribble & native touch gestures from intercepting Apple Pencil
    const preventTouch = (e: TouchEvent) => {
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    const preventMiddleScroll = (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    };

    canvas.addEventListener('touchstart', preventTouch, { passive: false });
    canvas.addEventListener('touchmove', preventTouch, { passive: false });
    canvas.addEventListener('mousedown', preventMiddleScroll);
    canvas.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('paste', onPaste);

    return () => {
      if (brushRafRef.current !== null) {
        cancelAnimationFrame(brushRafRef.current);
        brushRafRef.current = null;
      }
      canvas.removeEventListener('touchstart', preventTouch);
      canvas.removeEventListener('touchmove', preventTouch);
      canvas.removeEventListener('mousedown', preventMiddleScroll);
      canvas.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('paste', onPaste);
    };
  }, [setCanvasStateSync, setCurrEleSync]);

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        applyZoom(zoom * factor, e.clientX, e.clientY);
        return;
      }
      setCamera((camera) => ({
        x: camera.x - e.deltaX,
        y: camera.y - e.deltaY,
      }));
    },
    [zoom, applyZoom]
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const handleResize = () => {
        setDimensions({ width: window.innerWidth, height: window.innerHeight });
        setDpr(Math.min(3, window.devicePixelRatio || 1));
      };

      handleResize();
      window.addEventListener('resize', handleResize);

      return () => {
        window.removeEventListener('resize', handleResize);
      };
    }
  }, []);

  useEffect(() => {
    if (boardId || !hasHydratedLocalRef.current) {
      return;
    }
    if (skipFirstSaveRef.current) {
      skipFirstSaveRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      try {
        localStorage.setItem('elements', serializeMap(elements));
      } catch {
        // Ignore quota errors
      }
    }, 250);

    const saveElementToLocal = () => {
      try {
        localStorage.setItem('elements', serializeMap(elementsRef.current));
      } catch {
        // Ignore quota errors
      }
    };

    window.addEventListener('beforeunload', saveElementToLocal);
    window.addEventListener('pagehide', saveElementToLocal);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('beforeunload', saveElementToLocal);
      window.removeEventListener('pagehide', saveElementToLocal);
    };
  }, [elements, boardId]);

  const getCanvasCursor = () => {
    if (canvasState.mode === CanvasMode.Panning || canvasState.mode === CanvasMode.Rotating) {
      return 'grabbing';
    }
    const layer = 'layerType' in canvasState ? canvasState.layerType : undefined;
    if (layer === LayerType.Pan) {
      return 'grab';
    }
    if (layer === LayerType.Eraser) {
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'%3E%3Ccircle cx='10' cy='10' r='7' fill='rgba(255,255,255,0.65)' stroke='%2352525b' stroke-width='1.5'/%3E%3C/svg%3E") 10 10, crosshair`;
    }
    if (layer === LayerType.Brush) {
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='%2318181b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08' fill='rgba(255,255,255,0.9)'/%3E%3Cpath d='M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z' fill='rgba(255,255,255,0.9)'/%3E%3C/svg%3E") 2 18, crosshair`;
    }
    if (layer === LayerType.Text) {
      return 'text';
    }
    if (
      layer === LayerType.Line ||
      layer === LayerType.Arrow ||
      layer === LayerType.Rectangle ||
      layer === LayerType.Ellipse ||
      layer === LayerType.Diamond
    ) {
      return 'crosshair';
    }
    return hoverCursor;
  };

  return (
    <div
      className="relative w-[100dvw] h-[100dvh] overflow-hidden select-none touch-none"
      style={{
        backgroundColor,
        backgroundImage: showGrid
          ? 'radial-gradient(rgba(24, 24, 27, 0.08) 1px, transparent 1px)'
          : 'none',
        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
        backgroundPosition: `${camera.x}px ${camera.y}px`,
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      {!isReadOnly && (
        <ToolBar
          canvasState={canvasState}
          setCanvasState={setCanvasState}
          socket={socket}
          boardId={boardId}
        />
      )}
      {!isReadOnly && selectedElements.length > 0 && canvasState.mode === CanvasMode.None && (
        <SelectionStyleBar
          selectedElements={selectedElements}
          socket={socket}
          boardId={boardId}
        />
      )}
      {canvasState.mode === CanvasMode.Inserting &&
        canvasState.layerType === LayerType.Text &&
        currEle &&
        (canvasState.current as Point) && (
          <input
            autoComplete="off"
            ref={inputRef}
            id="text-box"
            value={currText}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className={
              currEle.type === 'text'
                ? 'bg-transparent fixed focus:outline-none font-serif leading-none select-text touch-auto cursor-text z-30'
                : 'bg-white/95 border border-indigo-300 rounded-lg px-2 py-1 fixed focus:outline-none font-sans font-medium text-center leading-tight select-text touch-auto cursor-text z-30 shadow-sm -translate-x-1/2 -translate-y-1/2'
            }
            style={
              currEle.type === 'text'
                ? {
                    color: currEle.options?.strokeStyle || color,
                    fontSize: `${(currEle.fontSize || 40) * zoom}px`,
                    height: `${((currEle.fontSize || 40) + 8) * zoom}px`,
                    top: (canvasState.current as Point).y,
                    left: (canvasState.current as Point).x,
                    minWidth: `${120 * zoom}px`,
                    width: `${Math.max(200, currText.length * ((currEle.fontSize || 40) * 0.65)) * zoom}px`,
                    userSelect: 'text',
                    WebkitUserSelect: 'text',
                    touchAction: 'auto',
                  }
                : {
                    color: currEle.options?.strokeStyle || color,
                    fontSize: `${15 * zoom}px`,
                    top: (canvasState.current as Point).y,
                    left: (canvasState.current as Point).x,
                    minWidth: `${110 * zoom}px`,
                    width: `${Math.max(120, Math.min(currEle.dimensions.w - 12, Math.max(120, currText.length * 9 + 24))) * zoom}px`,
                    userSelect: 'text',
                    WebkitUserSelect: 'text',
                    touchAction: 'auto',
                  }
            }
            onChange={(e) => {
              setCurrText(e.target.value);
            }}
            onBlur={() => commitTextEdit()}
          />
        )}

      <canvas
        className="touch-none select-none block"
        style={{
          width: dimensions.width,
          height: dimensions.height,
          cursor: getCanvasCursor(),
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
        height={Math.round(dimensions.height * dpr)}
        width={Math.round(dimensions.width * dpr)}
        ref={canvasRef}
        onContextMenu={(e) => e.preventDefault()}
        onPointerLeave={() => setEraserPreviewEle(null)}
        onWheel={onWheel}
      />

      {/* Bottom-right zoom controls */}
      <div className="fixed bottom-3 right-3 z-20 flex items-center gap-0.5 p-1 bg-white/95 border border-zinc-200/90 rounded-xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.08)] select-none">
        <button
          type="button"
          title="Zoom out (Ctrl+-)"
          onClick={() => applyZoom(zoom - 0.15)}
          className="p-1.5 lg:p-2 rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Reset zoom to 100% (Ctrl+0)"
          onClick={() => applyZoom(1)}
          className="px-2 py-1 rounded-lg text-xs font-medium tabular-nums text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer min-w-[3.25rem] text-center"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          title="Zoom in (Ctrl++)"
          onClick={() => applyZoom(zoom + 0.15)}
          className="p-1.5 lg:p-2 rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
