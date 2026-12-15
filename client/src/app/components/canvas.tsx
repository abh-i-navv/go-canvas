"use client"

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Shape } from "../../shape";
import { DrawingElement, useDrawingContext } from '../context/drawing-context';
import { CanvasMode, LayerType, Point } from '@/types/canvas';
import { ToolBar } from './toolbar';
import {
  deserializeMap,
  elementFinder,
  findElementsAlongSegment,
  getElementBounds,
  pointerEventToCanvasPoint,
  resizeElement,
  serializeMap,
} from '@/lib/utils';
import { getResizeHandleAtPoint } from './selection-box';
import { SelectionStyleBar } from './selection-style-bar';
import { RenderCanvas } from './render';
import { RealtimeClient } from '@/lib/realtime-client';

export const Canvas = ({ socket, boardId }: { socket?: RealtimeClient; boardId?: string }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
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
    backgroundColor,
    recordAction,
    undo,
    redo,
  } = useDrawingContext();
  const [camera, setCamera] = useState<Point>({ x: 0, y: 0 });
  const [currEle, setCurrEle] = useState<DrawingElement>();
  const [eraserPreviewEle, setEraserPreviewEle] = useState<DrawingElement | null>(null);
  const [pendingEraseIds, setPendingEraseIds] = useState<Set<string>>(() => new Set());
  const [hoverCursor, setHoverCursor] = useState<string>('default');
  const pendingEraseRef = useRef<Set<string>>(new Set());
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const inputRef = useRef<HTMLInputElement>(null);
  const [currText, setCurrText] = useState<string>('');

  const selectedElement = Array.isArray(selection) ? selection[0] : selection;

  const activeLayerType = 'layerType' in canvasState ? canvasState.layerType : undefined;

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
    const localEle = localStorage.getItem('elements');
    if (localEle) {
      const storageEle = deserializeMap(localEle);
      if (storageEle) {
        setElements(storageEle);
      }
    }
  }, [boardId, setElements]);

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
      RenderCanvas(canvas, options, elementsRef.current, camera, selection);
    };
    window.addEventListener('canvas-image-loaded', handleImageLoaded);
    return () => window.removeEventListener('canvas-image-loaded', handleImageLoaded);
  }, [camera, color, strokeWidth, selection]);

  // Dedicated realtime WebSocket event listeners
  useEffect(() => {
    if (!socket) {
      return;
    }

    const handleBoardState = (data: any) => {
      if (!Array.isArray(data)) {
        return;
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

    socket.on('board-state', handleBoardState);
    socket.on('draw-data', handleDrawData);
    socket.on('update-data', handleUpdateData);
    socket.on('delete-elements', handleDeleteElements);
    socket.on('clear-board', handleClearBoard);

    return () => {
      socket.off('board-state', handleBoardState);
      socket.off('draw-data', handleDrawData);
      socket.off('update-data', handleUpdateData);
      socket.off('delete-elements', handleDeleteElements);
      socket.off('clear-board', handleClearBoard);
    };
  }, [socket, boardId, addElement, updateElement, removeElements, setElements, setSelection, recordAction]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const options = {
      lineWidth: strokeWidth,
      strokeStyle: color,
      lineCap: 'round',
      lineJoin: 'round',
    };

    const dimmedIds = new Set<string>(pendingEraseIds);
    if (eraserPreviewEle) {
      dimmedIds.add(eraserPreviewEle.id);
    }

    const generator = new Shape(ctx, options);
    RenderCanvas(
      canvas,
      options,
      elements,
      camera,
      selection,
      dimmedIds.size > 0 ? dimmedIds : undefined
    );

    const markEraseAtSegment = (from: Point, to: Point) => {
      const hits = findElementsAlongSegment(from, to, elements, 10);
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

    const onPointerDown = (e: PointerEvent) => {
      e.preventDefault();
      if (!e || !ctx) {
        return;
      }
      const point = pointerEventToCanvasPoint(e as unknown as React.PointerEvent, camera);

      if (canvasState.mode === CanvasMode.None && canvasState.layerType === LayerType.Pan) {
        setCanvasState({
          mode: CanvasMode.Panning,
          origin: { x: e.clientX, y: e.clientY },
          initialCamera: { ...camera },
        });
        return;
      }

      if (canvasState.mode === CanvasMode.None && canvasState.layerType === LayerType.None) {
        // 1. Check resize handles on the currently selected element first
        const liveSelected = selectedElement
          ? elements.get(selectedElement.id) ?? selectedElement
          : undefined;

        const handleHit = getResizeHandleAtPoint(point, liveSelected);
        if (handleHit && liveSelected) {
          const bounds = getElementBounds(liveSelected);
          const clone =
            liveSelected.type === 'image' ? liveSelected : structuredClone(liveSelected);
          setCurrEle(liveSelected);
          setCanvasState({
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

        // 2. Otherwise check if pointer hit any element
        const hitEle = elementFinder(point, elements);
        if (!hitEle || hitEle.type === 'eraser') {
          setSelection(undefined);
          setCurrEle(undefined);
          setCanvasState({
            mode: CanvasMode.None,
            layerType: LayerType.None,
            current: { x: point.x, y: point.y },
          });
          return;
        }

        const newDimensions = {
          x: point.x - (hitEle.dimensions.offsetX || 0),
          y: point.y - (hitEle.dimensions.offsetY || 0),
        };

        setSelection(hitEle);
        setCurrEle(hitEle);

        const cloneEle = hitEle.type === 'image' ? hitEle : structuredClone(hitEle);
        setCanvasState({
          mode: CanvasMode.Translating,
          current: newDimensions,
          id: hitEle.id,
          element: cloneEle,
        });
      } else if (canvasState.mode === CanvasMode.None && canvasState.layerType === LayerType.Line) {
        setSelection(undefined);
        setCanvasState({ mode: CanvasMode.Inserting, layerType: LayerType.Line });
        ctx.save();
        ctx.translate(camera.x, camera.y);
        const line: any = generator.line(point.x, point.y, point.x, point.y, options);
        ctx.restore();
        if (socket && boardId) {
          socket.emit('draw', { boardId, data: line });
        }
        setCurrEle(line);
        addElement(line);
      } else if (
        canvasState.mode === CanvasMode.None &&
        canvasState.layerType === LayerType.Rectangle
      ) {
        setSelection(undefined);
        setCanvasState({ mode: CanvasMode.Inserting, layerType: LayerType.Rectangle });
        ctx.save();
        ctx.translate(camera.x, camera.y);
        const rect: any = generator.rectangle(point.x, point.y, 0, 0, options);
        ctx.restore();
        setCurrEle(rect);
        addElement(rect);
        if (socket && boardId) {
          socket.emit('draw', { boardId, data: rect });
        }
      } else if (
        canvasState.mode === CanvasMode.None &&
        canvasState.layerType === LayerType.Ellipse
      ) {
        setSelection(undefined);
        setCanvasState({ mode: CanvasMode.Inserting, layerType: LayerType.Ellipse });
        ctx.save();
        ctx.translate(camera.x, camera.y);
        const ellipse: any = generator.ellipse(point.x, point.y, 0, 0, options);
        ctx.restore();
        setCurrEle(ellipse);
        addElement(ellipse);
        if (socket && boardId) {
          socket.emit('draw', { boardId, data: ellipse });
        }
      } else if (canvasState.mode === CanvasMode.None && canvasState.layerType === LayerType.Text) {
        setSelection(undefined);
        const pt = { x: e.clientX, y: e.clientY } as Point;
        setCanvasState({ mode: CanvasMode.Inserting, layerType: LayerType.Text, current: pt });
        ctx.save();
        ctx.translate(camera.x, camera.y);
        const text: any = generator.textBox(point.x, point.y, 0, 0, currText, options);
        ctx.restore();
        setCurrEle(text);
        addElement(text);
        if (socket && boardId) {
          socket.emit('draw', { boardId, data: text });
        }
        setTimeout(() => {
          inputRef.current?.focus();
        }, 0);
      } else if (canvasState.mode === CanvasMode.None && canvasState.layerType === LayerType.Brush) {
        setSelection(undefined);
        const points = [{ x: point.x, y: point.y }];
        setCanvasState({ mode: CanvasMode.Inserting, layerType: LayerType.Brush, current: points });
        ctx.save();
        ctx.translate(camera.x, camera.y);
        const brush: any = generator.brush(point.x, point.y, 5, 5, points, options);
        ctx.restore();
        setCurrEle(brush);
        addElement(brush);
        if (socket && boardId) {
          socket.emit('draw', { boardId, data: brush });
        }
      } else if (canvasState.mode === CanvasMode.None && canvasState.layerType === LayerType.Eraser) {
        setSelection(undefined);
        setCurrEle(undefined);
        pendingEraseRef.current = new Set();
        setPendingEraseIds(new Set());
        setCanvasState({ mode: CanvasMode.Inserting, layerType: LayerType.Eraser, current: point });
        markEraseAtSegment(point, point);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      e.preventDefault();

      if (canvasState.mode === CanvasMode.Panning) {
        setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Pan });
        return;
      }

      if (canvasState.mode === CanvasMode.Inserting && canvasState.layerType === LayerType.Eraser) {
        const idsToDelete = Array.from(pendingEraseRef.current);
        if (idsToDelete.length > 0) {
          const deletedElements: DrawingElement[] = [];
          for (const id of idsToDelete) {
            const el = elements.get(id);
            if (el) {
              deletedElements.push(el);
            }
          }
          if (deletedElements.length > 0) {
            recordAction({ type: 'delete', elements: deletedElements });
          }
          removeElements(idsToDelete);
          if (selectedElement && idsToDelete.includes(selectedElement.id)) {
            setSelection(undefined);
            setCurrEle(undefined);
          }
          if (socket && boardId) {
            socket.emit('delete-elements', { boardId, data: { ids: idsToDelete } });
          }
        }
        pendingEraseRef.current = new Set();
        setPendingEraseIds(new Set());
        setEraserPreviewEle(null);
        setCurrEle(undefined);
        setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Eraser });
        return;
      }

      if (canvasState.mode === CanvasMode.Resizing || canvasState.mode === CanvasMode.Translating) {
        if (currEle) {
          const latest = elements.get(currEle.id) ?? currEle;
          recordAction({ type: 'update', before: canvasState.element, after: latest });
        }
        setCanvasState({ mode: CanvasMode.None, layerType: LayerType.None });
        return;
      }

      if (!currEle) {
        return;
      }

      const finalized = elements.get(currEle.id) ?? currEle;

      if (canvasState.mode === CanvasMode.Inserting && canvasState.layerType === LayerType.Rectangle) {
        recordAction({ type: 'add', elements: [finalized] });
        setCurrEle(undefined);
        setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Rectangle });
      } else if (
        canvasState.mode === CanvasMode.Inserting &&
        canvasState.layerType === LayerType.Line
      ) {
        recordAction({ type: 'add', elements: [finalized] });
        setCurrEle(undefined);
        setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Line });
      } else if (
        canvasState.mode === CanvasMode.Inserting &&
        canvasState.layerType === LayerType.Ellipse
      ) {
        recordAction({ type: 'add', elements: [finalized] });
        setCurrEle(undefined);
        setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Ellipse });
      } else if (
        canvasState.mode === CanvasMode.Inserting &&
        canvasState.layerType === LayerType.Brush
      ) {
        recordAction({ type: 'add', elements: [finalized] });
        setCurrEle(undefined);
        setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Brush });
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      e.preventDefault();
      if (!ctx) {
        return;
      }

      const point = pointerEventToCanvasPoint(e as unknown as React.PointerEvent, camera);

      // Panning drag
      if (canvasState.mode === CanvasMode.Panning) {
        setCamera({
          x: canvasState.initialCamera.x + (e.clientX - canvasState.origin.x),
          y: canvasState.initialCamera.y + (e.clientY - canvasState.origin.y),
        });
        return;
      }

      // Eraser drag
      if (canvasState.mode === CanvasMode.Inserting && canvasState.layerType === LayerType.Eraser) {
        const prevPt = (canvasState.current as Point) || point;
        markEraseAtSegment(prevPt, point);
        canvasState.current = point;
        return;
      }

      // Hover cursor & eraser preview feedback
      if (canvasState.mode === CanvasMode.None) {
        if (canvasState.layerType === LayerType.Eraser) {
          const hit = elementFinder(point, elements);
          setEraserPreviewEle((prev) => (prev?.id === hit?.id ? prev : hit));
          return;
        }

        if (canvasState.layerType === LayerType.None) {
          const liveSelected = selectedElement
            ? elements.get(selectedElement.id) ?? selectedElement
            : undefined;
          const handleHit = getResizeHandleAtPoint(point, liveSelected);
          if (handleHit) {
            setHoverCursor(handleHit.cursor);
            return;
          }
          const hoverEle = elementFinder(point, elements);
          setHoverCursor(hoverEle ? 'move' : 'default');
          return;
        }

        return;
      }

      // Resizing mode
      if (canvasState.mode === CanvasMode.Resizing) {
        const delta = {
          x: point.x - canvasState.origin.x,
          y: point.y - canvasState.origin.y,
        };
        const resized = resizeElement(canvasState.element, canvasState.handle, delta, e.shiftKey);
        setCurrEle(resized);
        setSelection(resized);
        updateElement(resized.id, resized);

        if (socket && boardId) {
          socket.emit('update-board', { data: resized, boardId });
        }
        return;
      }

      if (!currEle) {
        return;
      }

      // Translating (moving) mode
      if (canvasState.mode === CanvasMode.Translating) {
        const origin = canvasState.current as Point;
        const offsetX = point.x - origin.x;
        const offsetY = point.y - origin.y;

        const updated: DrawingElement = {
          ...currEle,
          dimensions: {
            ...currEle.dimensions,
            offsetX,
            offsetY,
          },
        };

        setCurrEle(updated);
        setSelection(updated);
        updateElement(updated.id, updated);

        if (socket && boardId) {
          socket.emit('update-board', { data: updated, boardId });
        }
        return;
      }

      // Inserting shapes
      if (canvasState.mode === CanvasMode.Inserting && canvasState.layerType === LayerType.Line) {
        const ox = currEle.dimensions.x;
        const oy = currEle.dimensions.y;
        let endX = point.x;
        let endY = point.y;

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
        ctx.translate(camera.x, camera.y);
        const newLine: any = generator.line(
          ox,
          oy,
          endX,
          endY,
          currEle.options,
          null,
          currEle.id
        );
        ctx.restore();
        updateElement(currEle.id, newLine);
        if (socket && boardId) {
          socket.emit('update-board', { data: newLine, boardId });
        }
      } else if (
        canvasState.mode === CanvasMode.Inserting &&
        canvasState.layerType === LayerType.Rectangle
      ) {
        const ox = currEle.dimensions.x;
        const oy = currEle.dimensions.y;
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
        ctx.translate(camera.x, camera.y);
        const newRect: any = generator.rectangle(
          x,
          y,
          w,
          h,
          currEle.options,
          null,
          currEle.id
        );
        ctx.restore();
        updateElement(currEle.id, newRect);
        if (socket && boardId) {
          socket.emit('update-board', { data: newRect, boardId });
        }
      } else if (
        canvasState.mode === CanvasMode.Inserting &&
        canvasState.layerType === LayerType.Ellipse
      ) {
        const ox = currEle.dimensions.x;
        const oy = currEle.dimensions.y;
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
        ctx.translate(camera.x, camera.y);
        const newEllipse: any = generator.ellipse(
          x,
          y,
          w,
          h,
          currEle.options,
          null,
          currEle.id
        );
        ctx.restore();
        updateElement(currEle.id, newEllipse);
        if (socket && boardId) {
          socket.emit('update-board', { data: newEllipse, boardId });
        }
      } else if (
        canvasState.mode === CanvasMode.Inserting &&
        canvasState.layerType === LayerType.Brush
      ) {
        let newPts = canvasState.current as Point[];
        const currPt = { x: point.x, y: point.y };

        newPts = [...newPts, currPt];
        canvasState.current = newPts;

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

        ctx.save();
        ctx.translate(camera.x, camera.y);
        const newSvg = generator.brush(
          minX,
          minY,
          Math.abs(maxX - minX),
          Math.abs(maxY - minY),
          newPts,
          currEle.options,
          null,
          currEle.id
        );
        ctx.restore();
        updateElement(currEle.id, newSvg);
        if (socket && boardId) {
          socket.emit('update-board', { data: newSvg, boardId });
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (canvasState.mode === CanvasMode.Inserting && canvasState.layerType === LayerType.Text && currEle) {
        if (e.key === 'Enter') {
          const trimmed = currText.trim();
          if (!trimmed) {
            removeElement(currEle.id);
            setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Text });
            setCurrText('');
            setCurrEle(undefined);
            return;
          }

          const defaultFontSize = 40;
          let measuredW = Math.max(20, trimmed.length * defaultFontSize * 0.6);
          if (ctx) {
            ctx.save();
            ctx.font = `${defaultFontSize}px serif`;
            const metrics = ctx.measureText(trimmed);
            ctx.restore();
            if (metrics.width > 0) {
              measuredW = Math.ceil(metrics.width);
            }
          }

          const finalizedText: DrawingElement = {
            ...currEle,
            text: trimmed,
            fontSize: defaultFontSize,
            dimensions: {
              ...currEle.dimensions,
              w: measuredW,
              h: defaultFontSize,
            },
          };

          updateElement(finalizedText.id, finalizedText);
          recordAction({ type: 'add', elements: [finalizedText] });
          if (socket && boardId) {
            socket.emit('update-board', { data: finalizedText, boardId });
          }
          setCanvasState({ mode: CanvasMode.None, layerType: LayerType.Text });
          setCurrText('');
          setCurrEle(undefined);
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
          redo(socket, boardId);
        } else {
          undo(socket, boardId);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo(socket, boardId);
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElement) {
        e.preventDefault();
        const liveTarget = elements.get(selectedElement.id) ?? selectedElement;
        recordAction({ type: 'delete', elements: [liveTarget] });
        removeElement(liveTarget.id);
        setSelection(undefined);
        setCurrEle(undefined);
        if (socket && boardId) {
          socket.emit('delete-elements', { boardId, data: { ids: [liveTarget.id] } });
        }
      }
    };

    const onPaste = (event: ClipboardEvent) => {
      if (!ctx) {
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        return;
      }
      if (event.clipboardData) {
        const items = event.clipboardData.items;
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = reader.result;
                if (typeof dataUrl !== 'string') return;

                const image = new Image();
                image.onload = () => {
                  const maxDim = 600;
                  let w = image.width;
                  let h = image.height;
                  if (w > maxDim) {
                    const ratio = maxDim / w;
                    w = Math.round(w * ratio);
                    h = Math.round(h * ratio);
                  }
                  const posX = Math.round((dimensions.width / 2 - w / 2) - camera.x);
                  const posY = Math.round((dimensions.height / 2 - h / 2) - camera.y);
                  const newImg = generator.img(posX, posY, w, h, dataUrl);
                  if (newImg) {
                    addElement(newImg);
                    recordAction({ type: 'add', elements: [newImg] });
                    if (socket && boardId) {
                      socket.emit('draw', { boardId, data: newImg });
                    }
                  }
                };
                image.src = dataUrl;
              };
              reader.readAsDataURL(file);
            }
          }
        }
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('paste', onPaste);

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('paste', onPaste);
    };
  }, [
    elements,
    dimensions,
    canvasState,
    camera,
    currText,
    currEle,
    eraserPreviewEle,
    pendingEraseIds,
    color,
    strokeWidth,
    selection,
    selectedElement,
    backgroundColor,
    socket,
    boardId,
    addElement,
    removeElement,
    removeElements,
    updateElement,
    setCanvasState,
    setSelection,
    recordAction,
    undo,
    redo,
  ]);

  const onWheel = useCallback((e: React.WheelEvent) => {
    setCamera((camera) => ({
      x: camera.x - e.deltaX,
      y: camera.y - e.deltaY,
    }));
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const handleResize = () => {
        setDimensions({ width: window.innerWidth, height: window.innerHeight });
      };

      handleResize();
      window.addEventListener('resize', handleResize);

      return () => {
        window.removeEventListener('resize', handleResize);
      };
    }
  }, []);

  useEffect(() => {
    if (boardId) {
      return;
    }
    const saveElementToLocal = () => {
      localStorage.setItem('elements', serializeMap(elements));
    };

    window.addEventListener('beforeunload', saveElementToLocal);

    return () => {
      window.removeEventListener('beforeunload', saveElementToLocal);
    };
  }, [elements, boardId]);

  const getCanvasCursor = () => {
    if (canvasState.mode === CanvasMode.Panning) {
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
      layer === LayerType.Rectangle ||
      layer === LayerType.Ellipse
    ) {
      return 'crosshair';
    }
    return hoverCursor;
  };

  return (
    <div
      className="relative w-[100dvw] h-[100dvh] overflow-hidden"
      style={{
        backgroundColor,
        backgroundImage: 'radial-gradient(rgba(24, 24, 27, 0.08) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
        backgroundPosition: `${camera.x}px ${camera.y}px`,
      }}
    >
      <ToolBar
        canvasState={canvasState}
        setCanvasState={setCanvasState}
        socket={socket}
        boardId={boardId}
      />
      {selectedElement && canvasState.mode === CanvasMode.None && (
        <SelectionStyleBar
          element={selectedElement}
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
            className="bg-transparent w-auto fixed focus:outline-none font-serif leading-none"
            style={{
              color: color,
              fontSize: '40px',
              height: '44px',
              top: (canvasState.current as Point).y,
              left: (canvasState.current as Point).x,
              width: currText.length > 16 ? `${currText.length * 24}px` : '394px',
            }}
            onChange={(e) => {
              setCurrText(e.target.value);
            }}
          />
        )}

      <canvas
        className="touch-none block"
        style={{ cursor: getCanvasCursor() }}
        height={dimensions.height}
        width={dimensions.width}
        ref={canvasRef}
        onPointerLeave={() => setEraserPreviewEle(null)}
        onWheel={onWheel}
      />
    </div>
  );
};
