import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowDownToLine,
  ArrowUpToLine,
  Clipboard,
  Contrast,
  Copy,
  Crop,
  Download,
  FileImage,
  FlipHorizontal2,
  FlipVertical2,
  Frame,
  Grid,
  ImagePlus,
  LayoutGrid,
  LocateFixed,
  Lock,
  Magnet,
  Maximize,
  Palette,
  Pencil,
  RotateCcw,
  Stamp,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import {
  computeBounds,
  computeSnapGuides,
  fitBoundsToViewport,
  rectsIntersect,
  screenToWorld,
  type Rect,
  type SnapGuide,
} from '../utils/geometry';
import { exportBoardToPng } from '../utils/exportCanvas';
import {
  extractDroppedImageUrls,
  extractVirtualImageFiles,
  hasDroppableExternalPayload,
} from '../utils/dropParser';
import { defaultThresholdsForLevels } from '../utils/notan';
import { CanvasNode, type ResizeCorner } from './CanvasNode';
import type { CanvasItem } from '../types';

type InteractionState =
  | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
  | {
      kind: 'drag';
      pointerId: number;
      captured: boolean;
      startScreenX: number;
      startScreenY: number;
      startWorldX: number;
      startWorldY: number;
      dragIds: Set<string>;
      origPositions: Map<string, { x: number; y: number }>;
      historyPushed: boolean;
    }
  | {
      kind: 'resize';
      itemId: string;
      corner: ResizeCorner;
      startWorldX: number;
      startWorldY: number;
      orig: { x: number; y: number; width: number; height: number };
      aspect: number;
      isImage: boolean;
    }
  | {
      kind: 'rotate';
      itemId: string;
      centerX: number;
      centerY: number;
      startAngle: number;
      origRotation: number;
    }
  | {
      kind: 'marquee';
      startWorldX: number;
      startWorldY: number;
      currentWorldX: number;
      currentWorldY: number;
      additive: boolean;
    };

interface CanvasContextMenu {
  x: number;
  y: number;
  item: CanvasItem | null;
}

export function CanvasView() {
  const activeBoard = useAppStore((s) => s.activeBoard);
  const assets = useAppStore((s) => s.assets);
  const selectedItemIds = useAppStore((s) => s.selectedItemIds);
  const editingNodeId = useAppStore((s) => s.editingNodeId);
  const croppingNodeId = useAppStore((s) => s.croppingNodeId);
  const setCroppingNodeId = useAppStore((s) => s.setCroppingNodeId);
  const addPaletteToCanvas = useAppStore((s) => s.addPaletteToCanvas);
  const importPurFile = useAppStore((s) => s.importPurFile);
  const globalGrayscale = useAppStore((s) => s.globalGrayscale);
  const showGrid = useAppStore((s) => s.showGrid);
  const snapEnabled = useAppStore((s) => s.snapEnabled);

  const setViewport = useAppStore((s) => s.setViewport);
  const setSelectedItemIds = useAppStore((s) => s.setSelectedItemIds);
  const setEditingNodeId = useAppStore((s) => s.setEditingNodeId);
  const pushHistory = useAppStore((s) => s.pushHistory);
  const updateCanvasItems = useAppStore((s) => s.updateCanvasItems);
  const addAssetsToCanvas = useAppStore((s) => s.addAssetsToCanvas);
  const addNoteToCanvas = useAppStore((s) => s.addNoteToCanvas);
  const addFrameToCanvas = useAppStore((s) => s.addFrameToCanvas);
  const importFiles = useAppStore((s) => s.importFiles);
  const importPaths = useAppStore((s) => s.importPaths);
  const importUrls = useAppStore((s) => s.importUrls);
  const importBuffers = useAppStore((s) => s.importBuffers);
  const setDraggingLibraryAssetIds = useAppStore((s) => s.setDraggingLibraryAssetIds);
  const duplicateNodeAsNotan = useAppStore((s) => s.duplicateNodeAsNotan);
  const pasteClipboardImage = useAppStore((s) => s.pasteClipboardImage);
  const autoPackCanvasItems = useAppStore((s) => s.autoPackCanvasItems);
  const toggleGrid = useAppStore((s) => s.toggleGrid);
  const toggleSnap = useAppStore((s) => s.toggleSnap);
  const alignSelectedItems = useAppStore((s) => s.alignSelectedItems);
  const distributeSelectedItems = useAppStore((s) => s.distributeSelectedItems);
  const bringToFront = useAppStore((s) => s.bringToFront);
  const sendToBack = useAppStore((s) => s.sendToBack);
  const flipSelectedItems = useAppStore((s) => s.flipSelectedItems);
  const toggleGrayscaleSelectedItems = useAppStore((s) => s.toggleGrayscaleSelectedItems);
  const toggleLockSelectedItems = useAppStore((s) => s.toggleLockSelectedItems);
  const resetSelectedTransform = useAppStore((s) => s.resetSelectedTransform);
  const deleteSelectedCanvasItems = useAppStore((s) => s.deleteSelectedCanvasItems);
  const openLightbox = useAppStore((s) => s.openLightbox);
  const locateAssetInLibrary = useAppStore((s) => s.locateAssetInLibrary);
  const copyOriginalFile = useAppStore((s) => s.copyOriginalFile);
  const copyWatermarkedImage = useAppStore((s) => s.copyWatermarkedImage);
  const copyWatermarkedFile = useAppStore((s) => s.copyWatermarkedFile);
  const pushToast = useAppStore((s) => s.pushToast);

  const containerRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<InteractionState | null>(null);
  const spaceDownRef = useRef(false);

  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isSpacePanning, setIsSpacePanning] = useState(false);
  const [contextMenu, setContextMenu] = useState<CanvasContextMenu | null>(null);

  const viewport = activeBoard?.viewport ?? { x: 0, y: 0, zoom: 1 };
  const items = activeBoard?.items ?? [];
  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);

  const getContainerCenterWorld = useCallback(() => {
    const el = containerRef.current;
    if (!el) return screenToWorld(400, 300, viewport);
    const rect = el.getBoundingClientRect();
    return screenToWorld(rect.width / 2, rect.height / 2, viewport);
  }, [viewport]);

  const fitView = useCallback(() => {
    const el = containerRef.current;
    if (!el || !activeBoard || activeBoard.items.length === 0) {
      setViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const bounds = computeBounds(activeBoard.items);
    if (!bounds) return;
    const rect = el.getBoundingClientRect();
    setViewport(fitBoundsToViewport(bounds, rect.width, rect.height, 72));
  }, [activeBoard, setViewport]);

  // Listen to custom fit-view / reset-zoom events from App keyboard handler
  useEffect(() => {
    const onFit = () => fitView();
    const onResetZoom = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const centerWorld = screenToWorld(rect.width / 2, rect.height / 2, viewport);
      setViewport({
        zoom: 1,
        x: rect.width / 2 - centerWorld.x,
        y: rect.height / 2 - centerWorld.y,
      });
    };
    window.addEventListener('meowbox:fit-view', onFit);
    window.addEventListener('meowbox:reset-zoom', onResetZoom);
    return () => {
      window.removeEventListener('meowbox:fit-view', onFit);
      window.removeEventListener('meowbox:reset-zoom', onResetZoom);
    };
  }, [fitView, viewport, setViewport]);

  // Track Space key for panning
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        spaceDownRef.current = true;
        setIsSpacePanning(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDownRef.current = false;
        setIsSpacePanning(false);
      }
    };
    const onBlur = () => {
      spaceDownRef.current = false;
      setIsSpacePanning(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  // Cursor-anchored smooth wheel zoom
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(0.05, Math.min(8, viewport.zoom * factor));
    const worldX = (cursorX - viewport.x) / viewport.zoom;
    const worldY = (cursorY - viewport.y) / viewport.zoom;

    setViewport({
      zoom: nextZoom,
      x: cursorX - worldX * nextZoom,
      y: cursorY - worldY * nextZoom,
    });
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    setContextMenu(null);
    setEditingNodeId(null);

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Middle button, Space+Left, or Right button pan
    if (e.button === 1 || (e.button === 0 && spaceDownRef.current) || e.button === 2) {
      e.preventDefault();
      interactionRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origX: viewport.x,
        origY: viewport.y,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 0) {
      const w = screenToWorld(sx, sy, viewport);
      if (!e.shiftKey) setSelectedItemIds([]);
      interactionRef.current = {
        kind: 'marquee',
        startWorldX: w.x,
        startWorldY: w.y,
        currentWorldX: w.x,
        currentWorldY: w.y,
        additive: e.shiftKey,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handleNodePointerDown = (e: React.PointerEvent, item: CanvasItem) => {
    if (editingNodeId === item.id) return;
    setContextMenu(null);

    // Allow panning over nodes when holding Space or middle mouse
    if (e.button === 1 || (e.button === 0 && spaceDownRef.current)) {
      e.stopPropagation();
      interactionRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origX: viewport.x,
        origY: viewport.y,
      };
      containerRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;
    e.stopPropagation();

    // Handle double-click immediately BEFORE any drag/pointer-capture logic
    if (e.detail >= 2) {
      setSelectedItemIds([item.id]);
      if (item.type === 'image') {
        openLightbox(item.assetId, true);
      } else {
        setEditingNodeId(item.id);
      }
      return;
    }

    let nextSelected: string[];
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      if (selectedSet.has(item.id)) {
        nextSelected = selectedItemIds.filter((id) => id !== item.id);
      } else {
        nextSelected = [...selectedItemIds, item.id];
      }
    } else if (selectedSet.has(item.id)) {
      nextSelected = selectedItemIds;
    } else {
      nextSelected = [item.id];
    }
    setSelectedItemIds(nextSelected);

    if (item.locked) return;

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, viewport);

    const dragIds = new Set(
      items.filter((it) => nextSelected.includes(it.id) && !it.locked).map((it) => it.id)
    );

    // If dragging a frame, also carry unlocked items whose center is inside that frame!
    for (const dragId of Array.from(dragIds)) {
      const target = items.find((it) => it.id === dragId);
      if (target && target.type === 'frame') {
        for (const other of items) {
          if (other.id === target.id || other.locked || other.type === 'frame') continue;
          const cx = other.x + other.width / 2;
          const cy = other.y + other.height / 2;
          if (
            cx >= target.x &&
            cx <= target.x + target.width &&
            cy >= target.y &&
            cy <= target.y + target.height
          ) {
            dragIds.add(other.id);
          }
        }
      }
    }

    const origPositions = new Map<string, { x: number; y: number }>();
    for (const it of items) {
      if (dragIds.has(it.id)) {
        origPositions.set(it.id, { x: it.x, y: it.y });
      }
    }

    interactionRef.current = {
      kind: 'drag',
      pointerId: e.pointerId,
      captured: false,
      startScreenX: e.clientX,
      startScreenY: e.clientY,
      startWorldX: w.x,
      startWorldY: w.y,
      dragIds,
      origPositions,
      historyPushed: false,
    };
  };

  const handleStartResize = (e: React.PointerEvent, item: CanvasItem, corner: ResizeCorner) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, viewport);
    pushHistory();
    interactionRef.current = {
      kind: 'resize',
      itemId: item.id,
      corner,
      startWorldX: w.x,
      startWorldY: w.y,
      orig: { x: item.x, y: item.y, width: item.width, height: item.height },
      aspect: item.width / Math.max(1, item.height),
      isImage: item.type === 'image',
    };
    el.setPointerCapture(e.pointerId);
  };

  const handleStartRotate = (e: React.PointerEvent, item: CanvasItem) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, viewport);
    const centerX = item.x + item.width / 2;
    const centerY = item.y + item.height / 2;
    const startAngle = Math.atan2(w.y - centerY, w.x - centerX);
    pushHistory();
    interactionRef.current = {
      kind: 'rotate',
      itemId: item.id,
      centerX,
      centerY,
      startAngle,
      origRotation: item.rotation || 0,
    };
    el.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const inter = interactionRef.current;
    if (!inter) return;
    const el = containerRef.current;
    if (!el) return;

    if (inter.kind === 'pan') {
      const dx = e.clientX - inter.startX;
      const dy = e.clientY - inter.startY;
      setViewport({
        ...viewport,
        x: inter.origX + dx,
        y: inter.origY + dy,
      });
      return;
    }

    const rect = el.getBoundingClientRect();
    const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, viewport);

    if (inter.kind === 'marquee') {
      inter.currentWorldX = w.x;
      inter.currentWorldY = w.y;
      setMarqueeRect({
        x: Math.min(inter.startWorldX, w.x),
        y: Math.min(inter.startWorldY, w.y),
        width: Math.abs(w.x - inter.startWorldX),
        height: Math.abs(w.y - inter.startWorldY),
      });
      return;
    }

    if (inter.kind === 'drag') {
      const movedPx = Math.hypot(e.clientX - inter.startScreenX, e.clientY - inter.startScreenY);
      if (!inter.captured && movedPx < 3) {
        return;
      }
      if (!inter.captured) {
        inter.captured = true;
        try {
          el.setPointerCapture(inter.pointerId);
        } catch {
          // ignore if pointer already released
        }
      }

      let dx = w.x - inter.startWorldX;
      let dy = w.y - inter.startWorldY;
      if (!inter.historyPushed && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
        pushHistory();
        inter.historyPushed = true;
      }

      // Compute smart snap guides unless Alt is held
      if (snapEnabled && !e.altKey) {
        const movingItems: CanvasItem[] = [];
        const otherItems: CanvasItem[] = [];
        for (const it of items) {
          const orig = inter.origPositions.get(it.id);
          if (orig) {
            movingItems.push({ ...it, x: orig.x + dx, y: orig.y + dy });
          } else {
            otherItems.push(it);
          }
        }
        const mBounds = computeBounds(movingItems);
        if (mBounds && otherItems.length > 0) {
          const snap = computeSnapGuides(mBounds, otherItems, viewport.zoom, 7);
          dx += snap.dx;
          dy += snap.dy;
          setSnapGuides(snap.guides);
        } else {
          setSnapGuides([]);
        }
      } else {
        setSnapGuides([]);
      }

      updateCanvasItems((cur) =>
        cur.map((it) => {
          const orig = inter.origPositions.get(it.id);
          if (!orig) return it;
          return { ...it, x: orig.x + dx, y: orig.y + dy };
        })
      );
      return;
    }

    if (inter.kind === 'resize') {
      const dx = w.x - inter.startWorldX;
      const dy = w.y - inter.startWorldY;
      const lockAspect = inter.isImage ? !e.shiftKey : e.shiftKey;
      const minSize = 48;

      let { x, y, width, height } = inter.orig;
      if (inter.corner === 'se') {
        width = Math.max(minSize, inter.orig.width + dx);
        height = lockAspect ? width / inter.aspect : Math.max(minSize, inter.orig.height + dy);
      } else if (inter.corner === 'sw') {
        width = Math.max(minSize, inter.orig.width - dx);
        height = lockAspect ? width / inter.aspect : Math.max(minSize, inter.orig.height + dy);
        x = inter.orig.x + (inter.orig.width - width);
      } else if (inter.corner === 'ne') {
        width = Math.max(minSize, inter.orig.width + dx);
        height = lockAspect ? width / inter.aspect : Math.max(minSize, inter.orig.height - dy);
        y = inter.orig.y + (inter.orig.height - height);
      } else if (inter.corner === 'nw') {
        width = Math.max(minSize, inter.orig.width - dx);
        height = lockAspect ? width / inter.aspect : Math.max(minSize, inter.orig.height - dy);
        x = inter.orig.x + (inter.orig.width - width);
        y = inter.orig.y + (inter.orig.height - height);
      }

      updateCanvasItems((cur) =>
        cur.map((it) => (it.id === inter.itemId ? { ...it, x, y, width, height } : it))
      );
      return;
    }

    if (inter.kind === 'rotate') {
      const angle = Math.atan2(w.y - inter.centerY, w.x - inter.centerX);
      let deg = inter.origRotation + ((angle - inter.startAngle) * 180) / Math.PI;
      if (e.shiftKey) {
        deg = Math.round(deg / 15) * 15;
      }
      // Normalize -180..180
      while (deg > 180) deg -= 360;
      while (deg < -180) deg += 360;
      updateCanvasItems((cur) =>
        cur.map((it) => (it.id === inter.itemId && it.type !== 'frame' ? { ...it, rotation: deg } : it))
      );
    }
  };

  const handlePointerUp = () => {
    const inter = interactionRef.current;
    if (!inter) return;

    if (inter.kind === 'marquee' && marqueeRect && (marqueeRect.width > 4 || marqueeRect.height > 4)) {
      const hitIds = items
        .filter((it) => rectsIntersect(marqueeRect, it))
        .map((it) => it.id);
      if (inter.additive) {
        setSelectedItemIds(Array.from(new Set([...selectedItemIds, ...hitIds])));
      } else {
        setSelectedItemIds(hitIds);
      }
    }

    setMarqueeRect(null);
    setSnapGuides([]);
    interactionRef.current = null;
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dropWorld = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, viewport);

    // 1. Native drag from LibraryView (tracked via store so native drag-out to QQ/WeChat also works)
    const draggingIds = useAppStore.getState().draggingLibraryAssetIds;
    if (draggingIds.length > 0) {
      setDraggingLibraryAssetIds([]);
      const found = assets.filter((a) => draggingIds.includes(a.id));
      if (found.length > 0) {
        addAssetsToCanvas(found, dropWorld);
        pushToast(`已放置 ${found.length} 张参考图到画布`, 'success');
      }
      return;
    }

    // 2. Internal drag fallback
    const assetIdsRaw = e.dataTransfer.getData('application/x-meowbox-assets');
    if (assetIdsRaw) {
      try {
        const ids = JSON.parse(assetIdsRaw) as string[];
        const found = assets.filter((a) => ids.includes(a.id));
        if (found.length > 0) {
          addAssetsToCanvas(found, dropWorld);
          pushToast(`已放置 ${found.length} 张参考图到画布`, 'success');
        }
      } catch {
        // ignore
      }
      return;
    }

    // 3. External files from Windows Explorer
    const files = Array.from(e.dataTransfer.files);
    const diskPaths = files.map((f) => window.meowbox.getPathForFile(f)).filter(Boolean);
    if (diskPaths.length > 0) {
      const purPaths = diskPaths.filter((p) => p.toLowerCase().endsWith('.pur'));
      const normalPaths = diskPaths.filter((p) => !p.toLowerCase().endsWith('.pur'));

      for (const pp of purPaths) {
        await importPurFile(pp);
      }
      if (normalPaths.length > 0) {
        const existingMap = new Map(
          assets.map((a) => [a.filePath.toLowerCase().replace(/\//g, '\\'), a])
        );
        const alreadyInLib: typeof assets = [];
        const newPaths: string[] = [];
        for (const p of normalPaths) {
          const hit = existingMap.get(p.toLowerCase().replace(/\//g, '\\'));
          if (hit) alreadyInLib.push(hit);
          else newPaths.push(p);
        }
        const added = newPaths.length > 0 ? await importPaths(newPaths) : [];
        const toPlace = [...alreadyInLib, ...added];
        if (toPlace.length > 0) {
          addAssetsToCanvas(toPlace, dropWorld);
        }
      }
      return;
    }

    // 4. Dragged image URL / HTML / virtual in-memory File from browsers
    const { urls, referer } = extractDroppedImageUrls(e.dataTransfer);
    const virtualFiles = files.length > 0 ? await extractVirtualImageFiles(files) : [];

    if (urls.length > 0) {
      const added = await importUrls(urls, null, referer, virtualFiles.length > 0);
      if (added.length > 0) {
        addAssetsToCanvas(added, dropWorld);
        return;
      }
    }
    if (virtualFiles.length > 0) {
      const added = await importBuffers(virtualFiles, null);
      if (added.length > 0) {
        addAssetsToCanvas(added, dropWorld);
      }
    }
  };

  const handleExportPng = async () => {
    if (!activeBoard || activeBoard.items.length === 0) {
      pushToast('当前画布为空，无法导出');
      return;
    }
    pushToast('正在渲染导出高清画布…');
    const dataUrl = await exportBoardToPng(activeBoard, globalGrayscale);
    if (!dataUrl) {
      pushToast('导出失败', 'error');
      return;
    }
    const savedPath = await window.meowbox.exportBoardPng(dataUrl, `${activeBoard.name}.png`);
    if (savedPath) {
      pushToast('画布已成功导出为 PNG', 'success');
    }
  };

  const gridSize = Math.max(12, 28 * viewport.zoom);
  const gridOffsetX = ((viewport.x % gridSize) + gridSize) % gridSize;
  const gridOffsetY = ((viewport.y % gridSize) + gridSize) % gridSize;

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => a.zIndex - b.zIndex),
    [items]
  );

  return (
    <div
      ref={containerRef}
      className={`flex-1 min-w-0 h-full relative overflow-hidden bg-[#101012] select-none ${
        isSpacePanning ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      } ${showGrid ? 'canvas-grid-dots' : ''}`}
      style={
        showGrid
          ? {
              backgroundSize: `${gridSize}px ${gridSize}px`,
              backgroundPosition: `${gridOffsetX}px ${gridOffsetY}px`,
            }
          : undefined
      }
      onWheel={handleWheel}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      onDragOver={(e) => {
        if (
          useAppStore.getState().draggingLibraryAssetIds.length > 0 ||
          hasDroppableExternalPayload(e.dataTransfer)
        ) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={handleDrop}
    >
      {/* Transformed Infinite World */}
      <div
        style={{
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0 pointer-events-auto"
      >
        {/* Snap Guides */}
        {snapGuides.map((g, i) =>
          g.orientation === 'v' ? (
            <div
              key={`v-${i}`}
              style={{
                left: `${g.pos}px`,
                top: `${-10000}px`,
                width: `${1.2 / viewport.zoom}px`,
                height: `${20000}px`,
              }}
              className="absolute bg-[#6e7bf2] pointer-events-none z-50"
            />
          ) : (
            <div
              key={`h-${i}`}
              style={{
                top: `${g.pos}px`,
                left: `${-10000}px`,
                height: `${1.2 / viewport.zoom}px`,
                width: `${20000}px`,
              }}
              className="absolute bg-[#6e7bf2] pointer-events-none z-50"
            />
          )
        )}

        {/* Nodes */}
        {sortedItems.map((item) => (
          <CanvasNode
            key={item.id}
            item={item}
            selected={selectedSet.has(item.id)}
            editing={editingNodeId === item.id}
            cropping={croppingNodeId === item.id}
            globalGrayscale={globalGrayscale}
            zoom={viewport.zoom}
            onPointerDownNode={handleNodePointerDown}
            onDoubleClickNode={(e, target) => {
              e.stopPropagation();
              if (target.type === 'image') {
                openLightbox(target.assetId, true);
              } else if (target.type === 'note' || target.type === 'frame') {
                setEditingNodeId(target.id);
              }
            }}
            onContextMenuNode={(e, target) => {
              e.preventDefault();
              e.stopPropagation();
              if (!selectedSet.has(target.id)) {
                setSelectedItemIds([target.id]);
              }
              setContextMenu({ x: e.clientX, y: e.clientY, item: target });
            }}
            onStartResize={handleStartResize}
            onStartRotate={handleStartRotate}
            onChangeNoteText={(id, text) => {
              updateCanvasItems((cur) =>
                cur.map((it) => (it.id === id && it.type === 'note' ? { ...it, text } : it))
              );
            }}
            onChangeFrameTitle={(id, title) => {
              updateCanvasItems((cur) =>
                cur.map((it) => (it.id === id && it.type === 'frame' ? { ...it, title } : it))
              );
            }}
            onApplyCrop={(id, crop) => {
              updateCanvasItems(
                (cur) =>
                  cur.map((it) => {
                    if (it.id !== id || it.type !== 'image') return it;
                    if (!crop) {
                      const ratio =
                        it.naturalWidth > 0 && it.naturalHeight > 0
                          ? it.naturalHeight / it.naturalWidth
                          : 0.75;
                      return {
                        ...it,
                        crop: undefined,
                        height: Math.max(40, Math.round(it.width * ratio)),
                      };
                    }
                    const natRatio =
                      it.naturalWidth > 0 && it.naturalHeight > 0
                        ? (it.naturalHeight * crop.height) / (it.naturalWidth * crop.width)
                        : crop.height / crop.width;
                    return {
                      ...it,
                      crop,
                      height: Math.max(40, Math.round(it.width * natRatio)),
                    };
                  }),
                true
              );
              setCroppingNodeId(null);
            }}
            onCancelCrop={() => setCroppingNodeId(null)}
            onUpdateNotanSplit={(id, split) => {
              updateCanvasItems((cur) =>
                cur.map((it) =>
                  it.id === id && it.type === 'image' && it.notan
                    ? { ...it, notan: { ...it.notan, compareSplit: split } }
                    : it
                )
              );
            }}
            onCopyHex={(hex) => {
              navigator.clipboard.writeText(hex);
              pushToast(`已复制色值 ${hex}`, 'success');
            }}
            onStopEditing={() => setEditingNodeId(null)}
          />
        ))}

        {/* Marquee Selection Box */}
        {marqueeRect && (
          <div
            style={{
              left: `${marqueeRect.x}px`,
              top: `${marqueeRect.y}px`,
              width: `${marqueeRect.width}px`,
              height: `${marqueeRect.height}px`,
              borderWidth: `${1 / viewport.zoom}px`,
            }}
            className="absolute border-[#6e7bf2] bg-[#6e7bf2]/15 pointer-events-none z-50"
          />
        )}
      </div>

      {/* Empty Canvas Hint */}
      {items.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-6">
          <div className="text-[14px] font-medium text-[#70707c] mb-1">
            从左侧图库或资源管理器拖拽图片到此画布
          </div>
          <div className="text-[11px] text-[#52525c]">
            中键/右键/空格拖动平移 · 滚轮缩放 · Ctrl+V 粘贴截图 · N 便签 · F 分组框
          </div>
        </div>
      )}

      {/* Multi-select Alignment Bar */}
      {selectedItemIds.length >= 2 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-3 left-1/2 -translate-x-1/2 bg-[#1a1a20]/95 backdrop-blur-md border border-[#2d2d37] rounded-xl shadow-2xl px-1.5 py-1 flex items-center gap-0.5 z-30"
        >
          <span className="text-[11px] text-[#888894] px-2 tabular-nums">
            已选 {selectedItemIds.length}
          </span>
          <div className="w-px h-4 bg-[#2e2e38] mx-0.5" />
          {[
            { mode: 'left' as const, icon: <AlignStartVertical className="w-3.5 h-3.5" />, title: '左对齐' },
            { mode: 'centerX' as const, icon: <AlignCenterVertical className="w-3.5 h-3.5" />, title: '水平居中' },
            { mode: 'right' as const, icon: <AlignEndVertical className="w-3.5 h-3.5" />, title: '右对齐' },
            { mode: 'top' as const, icon: <AlignStartHorizontal className="w-3.5 h-3.5" />, title: '顶对齐' },
            { mode: 'centerY' as const, icon: <AlignCenterHorizontal className="w-3.5 h-3.5" />, title: '垂直居中' },
            { mode: 'bottom' as const, icon: <AlignEndHorizontal className="w-3.5 h-3.5" />, title: '底对齐' },
          ].map((b) => (
            <button
              key={b.mode}
              title={b.title}
              onClick={() => alignSelectedItems(b.mode)}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#b8b8c4] hover:text-white hover:bg-[#2a2a33]"
            >
              {b.icon}
            </button>
          ))}
          {selectedItemIds.length >= 3 && (
            <>
              <div className="w-px h-4 bg-[#2e2e38] mx-0.5" />
              <button
                title="水平等距分布"
                onClick={() => distributeSelectedItems('horizontal')}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#b8b8c4] hover:text-white hover:bg-[#2a2a33]"
              >
                <AlignHorizontalSpaceAround className="w-3.5 h-3.5" />
              </button>
              <button
                title="垂直等距分布"
                onClick={() => distributeSelectedItems('vertical')}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#b8b8c4] hover:text-white hover:bg-[#2a2a33]"
              >
                <AlignVerticalSpaceAround className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <div className="w-px h-4 bg-[#2e2e38] mx-0.5" />
          <button
            title="自动排列选中项"
            onClick={() => autoPackCanvasItems(true)}
            className="px-2 h-7 rounded-md flex items-center gap-1 text-[11px] text-[#c8c8d4] hover:text-white hover:bg-[#2a2a33]"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>排列</span>
          </button>
        </div>
      )}

      {/* Floating Bottom Toolbar */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#1a1a20]/95 backdrop-blur-md border border-[#2d2d37] rounded-xl shadow-2xl px-1.5 py-1 flex items-center gap-0.5 z-30"
      >
        <button
          onClick={() => addNoteToCanvas(getContainerCenterWorld())}
          title="添加便签 (N)"
          className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] text-[#d4d4dc] hover:text-white hover:bg-[#2a2a34] transition-colors"
        >
          <StickyNote className="w-3.5 h-3.5 text-amber-300" />
          <span className="hidden md:inline">便签</span>
        </button>
        <button
          onClick={() => addFrameToCanvas(getContainerCenterWorld())}
          title="添加分组框 (F)"
          className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] text-[#d4d4dc] hover:text-white hover:bg-[#2a2a34] transition-colors"
        >
          <Frame className="w-3.5 h-3.5 text-[#828ef5]" />
          <span className="hidden md:inline">分组</span>
        </button>
        <button
          onClick={() => addPaletteToCanvas(undefined, undefined, getContainerCenterWorld())}
          title="添加色卡（默认提取当前选中图的主色调）"
          className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] text-[#d4d4dc] hover:text-white hover:bg-[#2a2a34] transition-colors"
        >
          <Palette className="w-3.5 h-3.5 text-emerald-400" />
          <span className="hidden md:inline">色卡</span>
        </button>
        <button
          onClick={() => pasteClipboardImage(undefined, getContainerCenterWorld())}
          title="粘贴剪贴板图片 (Ctrl+V)"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#c0c0cc] hover:text-white hover:bg-[#2a2a34]"
        >
          <Clipboard className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={async () => {
            const added = await importFiles();
            if (added.length > 0) addAssetsToCanvas(added, getContainerCenterWorld());
          }}
          title="导入图片并放入画布"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#c0c0cc] hover:text-white hover:bg-[#2a2a34]"
        >
          <ImagePlus className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-[#2e2e38] mx-1" />

        <button
          onClick={() => autoPackCanvasItems(false)}
          title="自动整齐排列全部参考图"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#c0c0cc] hover:text-white hover:bg-[#2a2a34]"
        >
          <LayoutGrid className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={toggleGrid}
          title="显示/隐藏点阵网格"
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
            showGrid ? 'text-[#9ba5ff] bg-[#6e7bf2]/20' : 'text-[#8e8e98] hover:text-white hover:bg-[#2a2a34]'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={toggleSnap}
          title="开启/关闭智能对齐吸附（拖拽时按住 Alt 可临时关闭）"
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
            snapEnabled ? 'text-[#9ba5ff] bg-[#6e7bf2]/20' : 'text-[#8e8e98] hover:text-white hover:bg-[#2a2a34]'
          }`}
        >
          <Magnet className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={fitView}
          title="适应视图 (Ctrl+0)"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#c0c0cc] hover:text-white hover:bg-[#2a2a34]"
        >
          <Maximize className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-[#2e2e38] mx-1" />

        <span className="text-[11px] text-[#9898a3] px-1.5 tabular-nums min-w-[44px] text-center">
          {Math.round(viewport.zoom * 100)}%
        </span>

        <button
          onClick={handleExportPng}
          title="导出画布为 PNG"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#c0c0cc] hover:text-white hover:bg-[#2a2a34]"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Drop Highlight */}
      {isDragOver && (
        <div className="absolute inset-0 bg-[#6e7bf2]/10 border-2 border-dashed border-[#6e7bf2] m-2 rounded-xl pointer-events-none z-40 flex items-center justify-center">
          <div className="px-4 py-2 rounded-lg bg-[#18181d]/95 border border-[#6e7bf2]/60 text-[13px] text-white shadow-xl">
            松开以放置在画布此处
          </div>
        </div>
      )}

      {/* Node Context Menu */}
      {contextMenu && contextMenu.item && (
        <div
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 200),
            top: Math.min(contextMenu.y, window.innerHeight - 310),
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="fixed w-48 bg-[#1d1d22] border border-[#2f2f38] rounded-lg shadow-2xl py-1 z-50 text-[12px]"
        >
          {contextMenu.item.type === 'note' && (
            <>
              <button
                onClick={() => {
                  setEditingNodeId(contextMenu.item!.id);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#e4e4ec] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <Pencil className="w-3.5 h-3.5 text-[#828ef5]" /> 编辑内容
              </button>
              <div className="h-px bg-[#2b2b34] my-1" />
            </>
          )}
          {contextMenu.item.type === 'frame' && (
            <>
              <button
                onClick={() => {
                  setEditingNodeId(contextMenu.item!.id);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#e4e4ec] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <Pencil className="w-3.5 h-3.5 text-[#828ef5]" /> 重命名分组
              </button>
              <div className="h-px bg-[#2b2b34] my-1" />
            </>
          )}
          <button
            onClick={() => {
              bringToFront(selectedItemIds);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <ArrowUpToLine className="w-3.5 h-3.5 opacity-75" /> 置于顶层
          </button>
          <button
            onClick={() => {
              sendToBack(selectedItemIds);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <ArrowDownToLine className="w-3.5 h-3.5 opacity-75" /> 置于底层
          </button>
          {contextMenu.item.type === 'image' && (
            <>
              <div className="h-px bg-[#2b2b34] my-1" />
              <button
                onClick={() => {
                  flipSelectedItems('x');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5 opacity-75" /> 水平翻转 <span className="ml-auto text-[10px] text-[#6f6f7b]">H</span>
              </button>
              <button
                onClick={() => {
                  flipSelectedItems('y');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <FlipVertical2 className="w-3.5 h-3.5 opacity-75" /> 垂直翻转 <span className="ml-auto text-[10px] text-[#6f6f7b]">V</span>
              </button>
              <button
                onClick={() => {
                  toggleGrayscaleSelectedItems();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <Contrast className="w-3.5 h-3.5 opacity-75" /> 单图灰度 <span className="ml-auto text-[10px] text-[#6f6f7b]">G</span>
              </button>
              {contextMenu.item.mediaType !== 'video' && (
                <>
                  <button
                    onClick={() => {
                      setCroppingNodeId(contextMenu.item!.id);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
                  >
                    <Crop className="w-3.5 h-3.5 text-[#828ef5]" /> 局部裁剪
                  </button>
                  <button
                    onClick={() => {
                      const imgItem = contextMenu.item;
                      if (imgItem && imgItem.type === 'image') {
                        const asset = assets.find((a) => a.id === imgItem.assetId);
                        addPaletteToCanvas(
                          asset?.colors,
                          asset ? `${asset.name.slice(0, 12)} 主色` : '色卡',
                          { x: imgItem.x + imgItem.width / 2, y: imgItem.y + imgItem.height + 64 }
                        );
                      }
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
                  >
                    <Palette className="w-3.5 h-3.5 text-emerald-400" /> 提取主色调色卡
                  </button>
                  <button
                    onClick={() => {
                      const target = contextMenu.item;
                      if (target && target.type === 'image') {
                        updateCanvasItems(
                          (cur) =>
                            cur.map((it) => {
                              if (it.id !== target.id || it.type !== 'image') return it;
                              const nextEnabled = !it.notan?.enabled;
                              return {
                                ...it,
                                notan: {
                                  enabled: nextEnabled,
                                  levels: it.notan?.levels ?? 2,
                                  thresholds:
                                    it.notan?.thresholds ?? defaultThresholdsForLevels(2),
                                  blur: it.notan?.blur ?? 1.5,
                                  invert: it.notan?.invert ?? false,
                                  compareSplit: it.notan?.compareSplit,
                                },
                              };
                            }),
                          true
                        );
                      }
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
                  >
                    <Contrast className="w-3.5 h-3.5 text-[#a5b0ff]" />
                    <span>
                      {contextMenu.item.notan?.enabled ? '关闭黑白二分' : '开启黑白二分'}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (contextMenu.item) {
                        duplicateNodeAsNotan(contextMenu.item.id);
                      }
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#a5b0ff]" /> 生成并排二分对比图
                  </button>
                </>
              )}
              <button
                onClick={() => {
                  const target = contextMenu.item;
                  if (target && target.type === 'image') {
                    const order: ('none' | 'thirds' | 'diagonals' | 'crosshair' | 'square')[] = [
                      'none',
                      'thirds',
                      'diagonals',
                      'crosshair',
                      'square',
                    ];
                    const cur = target.gridOverlay?.type || 'none';
                    const next = order[(order.indexOf(cur) + 1) % order.length];
                    updateCanvasItems((curItems) =>
                      curItems.map((it) =>
                        it.id === target.id && it.type === 'image'
                          ? { ...it, gridOverlay: { type: next, divisions: 6 } }
                          : it
                      )
                    );
                  }
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <Grid className="w-3.5 h-3.5 opacity-75" /> 切换构图辅助网格
              </button>
              <button
                onClick={() => {
                  resetSelectedTransform();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <RotateCcw className="w-3.5 h-3.5 opacity-75" /> 重置比例与旋转
              </button>
              <button
                onClick={async () => {
                  if (contextMenu.item?.type === 'image') {
                    const ok = await window.meowbox.copyImageToClipboard(contextMenu.item.filePath);
                    pushToast(ok ? '已复制原图（位图）到剪贴板' : '复制失败', ok ? 'success' : 'error');
                  }
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5 opacity-75" /> 复制原图（位图）
              </button>
              <button
                onClick={async () => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  if (target?.type === 'image') await copyOriginalFile(target.filePath);
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <FileImage className="w-3.5 h-3.5 opacity-75" /> 复制原图为文件
              </button>
              <button
                onClick={async () => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  if (target?.type === 'image') {
                    await copyWatermarkedImage(target.filePath);
                  }
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <Stamp className="w-3.5 h-3.5 text-[#828ef5]" /> 复制带水印图（位图）
              </button>
              <button
                onClick={async () => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  if (target?.type === 'image') {
                    await copyWatermarkedFile(target.filePath, target.name);
                  }
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <FileImage className="w-3.5 h-3.5 text-[#828ef5]" /> 复制带水印图为文件
              </button>
              <button
                onClick={() => {
                  if (contextMenu.item?.type === 'image') {
                    locateAssetInLibrary(contextMenu.item.assetId);
                  }
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
              >
                <LocateFixed className="w-3.5 h-3.5 opacity-75" /> 在图库中定位
              </button>
            </>
          )}
          <div className="h-px bg-[#2b2b34] my-1" />
          <button
            onClick={() => {
              toggleLockSelectedItems();
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d8d8e0] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <Lock className="w-3.5 h-3.5 opacity-75" />
            {contextMenu.item.locked ? '解锁' : '锁定'}
            <span className="ml-auto text-[10px] text-[#6f6f7b]">L</span>
          </button>
          <button
            onClick={() => {
              deleteSelectedCanvasItems();
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-red-400 hover:bg-red-500/15 flex items-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" /> 删除 <span className="ml-auto text-[10px] opacity-70">Del</span>
          </button>
        </div>
      )}
    </div>
  );
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || target.isContentEditable;
}
