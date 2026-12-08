import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Box,
  Camera,
  Check,
  Compass,
  Copy,
  Download,
  Eraser,
  FolderOpen,
  Hand,
  Hexagon,
  Layers,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Triangle,
  Type,
  Undo2,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {DocCamPanel} from './components/DocCamPanel';
import {GeometryInstrumentsOverlay} from './components/GeometryInstrumentsOverlay';
import {KDrawLogo} from './components/KDrawLogo';
import {ActiveStyleSettings, PropertiesPanel} from './components/PropertiesPanel';
import {PWAInstallButton} from './components/PWAInstallButton';
import {CoordinateTriad, ViewpointBar} from './components/ViewpointBar';
import type {
  BackgroundType,
  CameraAngles,
  CanvasElement,
  FreehandElement,
  InstrumentState,
  KDrawProjectFile,
  Point2D,
  Shape2DElement,
  Shape2DKind,
  SlidePage,
  SnapResult,
  Solid3DElement,
  Solid3DKind,
  TextElement,
  ToolType,
  ViewPreset,
  ViewportTransform,
} from './types/kdraw';
import {
  drawBackground,
  drawElement,
  drawSelectionOverlay,
  exportPageToPNG,
  getSelectionHandleAt,
} from './utils/canvasRenderer';
import {
  dist2D,
  findInstrumentSnap,
  getElementBounds,
  hitTestElement,
  isFreehandClosedContour,
  pxToCm,
  radToDeg,
  recognizeSmartShape,
} from './utils/geometry';
import {
  VIEW_PRESET_ANGLES,
  convert2DTo3DSolid,
  lerpAngle,
} from './utils/projection3d';

const STORAGE_KEY = 'kdraw_workspace_v1';

const BACKGROUNDS: Array<{id: BackgroundType; label: string}> = [
  {id: 'plain-white', label: 'Plain White'},
  {id: 'graph-paper', label: 'Graph Paper (1cm/2mm)'},
  {id: 'small-grid', label: 'Small Square Grid'},
  {id: 'large-grid', label: 'Large Square Grid'},
  {id: 'isometric-dots', label: 'Isometric Dots'},
  {id: 'chalkboard', label: 'Dark Chalkboard'},
];

function createDefaultPage(index: number): SlidePage {
  return {
    id: crypto.randomUUID(),
    title: `Slide ${index}`,
    background: 'graph-paper',
    elements: [],
  };
}

function createInitialInstruments(): InstrumentState {
  return {
    ruler: {visible: false, x: 140, y: 180, angleDeg: 0, lengthCm: 15},
    setSquare: {visible: false, x: 240, y: 420, angleDeg: 0, mode: '30-60-90', hypotenuseCm: 14},
    protractor: {visible: false, x: 460, y: 320, angleDeg: 0, mode: '180', armADeg: 0, armBDeg: 45, radiusCm: 4.5},
    geoTriangle: {visible: false, x: 480, y: 380, angleDeg: 0, widthCm: 14},
    compass: {
      visible: false,
      x: 420,
      y: 280,
      radiusCm: 3.5,
      pencilAngleDeg: 25,
      color: '#2563EB',
      style: 'solid',
    },
  };
}

function loadInitialWorkspace(): {pages: SlidePage[]; activePageId: string} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {pages?: SlidePage[]; activePageId?: string};
      if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
        return {
          pages: parsed.pages,
          activePageId:
            parsed.activePageId && parsed.pages.some((p) => p.id === parsed.activePageId)
              ? parsed.activePageId
              : parsed.pages[0].id,
        };
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  const first = createDefaultPage(1);
  return {pages: [first], activePageId: first.id};
}

export function App() {
  const initial = useMemo(() => loadInitialWorkspace(), []);

  // Multi-page lesson slides & per-page undo/redo stacks
  const [pages, setPages] = useState<SlidePage[]>(initial.pages);
  const [activePageId, setActivePageId] = useState<string>(initial.activePageId);
  const [historyMap, setHistoryMap] = useState<
    Record<string, {undo: CanvasElement[][]; redo: CanvasElement[][]}>
  >({});

  // Tool & Style state
  const [activeTool, setActiveTool] = useState<ToolType>('pen');
  const [selected2DKind, setSelected2DKind] = useState<Shape2DKind>('triangle');
  const [selected3DKind, setSelected3DKind] = useState<Solid3DKind>('cube');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [docCamOpen, setDocCamOpen] = useState<boolean>(false);
  const [clearModalOpen, setClearModalOpen] = useState<boolean>(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [styleSettings, setStyleSettings] = useState<ActiveStyleSettings>({
    strokeColor: '#0F172A',
    strokeWidth: 2.5,
    strokeOpacity: 1,
    strokeStyle: 'solid',
    fillColor: '#2563EB',
    fillOpacity: 0.14,
    fontSize: 20,
    showLabels: true,
  });

  // Canvas Viewport (pan + zoom)
  const [viewport, setViewport] = useState<ViewportTransform>({x: 80, y: 60, zoom: 1});
  const [canvasSize, setCanvasSize] = useState<{width: number; height: number}>({
    width: 1280,
    height: 760,
  });

  // 3D Viewpoint Camera (animated smoothly between orthographic & 3D isometric)
  const [activeView, setActiveView] = useState<ViewPreset>('isometric');
  const [camera, setCamera] = useState<CameraAngles>(VIEW_PRESET_ANGLES.isometric);
  const cameraRef = useRef<CameraAngles>(VIEW_PRESET_ANGLES.isometric);
  const targetCameraRef = useRef<CameraAngles>(VIEW_PRESET_ANGLES.isometric);

  // Geometry Instruments & Snap Telemetry
  const [instruments, setInstruments] = useState<InstrumentState>(createInitialInstruments);
  const [activeSnap, setActiveSnap] = useState<SnapResult | null>(null);
  const [snappedStrokeLengthCm, setSnappedStrokeLengthCm] = useState<number | null>(null);

  // Live in-progress drawing / drag / inline text state
  const [draftFreehand, setDraftFreehand] = useState<FreehandElement | null>(null);
  const [draftShape, setDraftShape] = useState<Shape2DElement | Solid3DElement | null>(null);
  const [editingText, setEditingText] = useState<{
    id: string | null;
    worldX: number;
    worldY: number;
    value: string;
    fontSize: number;
    color: string;
  } | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragInteractionRef = useRef<{
    mode:
      | 'none'
      | 'draw-pen'
      | 'draw-shape'
      | 'erase'
      | 'pan'
      | 'move-el'
      | 'rotate-el'
      | 'scale-el';
    startWorld: Point2D;
    startScreen: Point2D;
    startViewport: ViewportTransform;
    snapOrigin?: Point2D | null;
    origElement?: CanvasElement;
    scaleCorner?: string;
    hasMutated?: boolean;
  }>({
    mode: 'none',
    startWorld: {x: 0, y: 0},
    startScreen: {x: 0, y: 0},
    startViewport: {x: 0, y: 0, zoom: 1},
  });

  const touchPointersRef = useRef<Map<number, Point2D>>(new Map());
  const pinchStateRef = useRef<{
    dist: number;
    mid: Point2D;
    startViewport: ViewportTransform;
  } | null>(null);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0],
    [pages, activePageId]
  );

  const selectedElement = useMemo(
    () => activePage.elements.find((e) => e.id === selectedId) ?? null,
    [activePage, selectedId]
  );

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
  }, []);

  useEffect(() => {
    if (!statusToast) return;
    const t = setTimeout(() => setStatusToast(null), 2600);
    return () => clearTimeout(t);
  }, [statusToast]);

  // Online / Offline listener
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Persist workspace to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({pages, activePageId}));
    } catch {
      // ignore storage quota errors
    }
  }, [pages, activePageId]);

  // Smooth camera transition loop
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const cur = cameraRef.current;
      const tgt = targetCameraRef.current;
      const dy = Math.abs(tgt.yaw - cur.yaw);
      const dp = Math.abs(tgt.pitch - cur.pitch);
      const dr = Math.abs(tgt.roll - cur.roll);
      if (dy > 0.08 || dp > 0.08 || dr > 0.08) {
        const next: CameraAngles = {
          yaw: lerpAngle(cur.yaw, tgt.yaw, 0.2),
          pitch: lerpAngle(cur.pitch, tgt.pitch, 0.2),
          roll: lerpAngle(cur.roll, tgt.roll, 0.2),
        };
        cameraRef.current = next;
        setCamera(next);
        raf = requestAnimationFrame(tick);
      } else if (dy > 0 || dp > 0 || dr > 0) {
        cameraRef.current = {...tgt};
        setCamera({...tgt});
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [activeView]);

  const selectViewPreset = useCallback(
    (preset: ViewPreset) => {
      setActiveView(preset);
      targetCameraRef.current = {...VIEW_PRESET_ANGLES[preset]};
    },
    []
  );

  const toggleSideView = useCallback(() => {
    const next: ViewPreset = activeView === 'right' ? 'left' : 'right';
    selectViewPreset(next);
  }, [activeView, selectViewPreset]);

  const handleResetView = useCallback(() => {
    setViewport({x: 80, y: 60, zoom: 1});
    selectViewPreset('isometric');
  }, [selectViewPreset]);

  // History helpers
  const pushUndoSnapshot = useCallback(
    (pageId: string, snapshotElements: CanvasElement[]) => {
      setHistoryMap((prev) => {
        const cur = prev[pageId] ?? {undo: [], redo: []};
        return {
          ...prev,
          [pageId]: {
            undo: [...cur.undo.slice(-39), snapshotElements],
            redo: [],
          },
        };
      });
    },
    []
  );

  const commitPageElements = useCallback(
    (pageId: string, newElements: CanvasElement[], recordHistory = true) => {
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== pageId) return p;
          if (recordHistory) {
            pushUndoSnapshot(pageId, p.elements);
          }
          return {...p, elements: newElements};
        })
      );
    },
    [pushUndoSnapshot]
  );

  const handleUndo = useCallback(() => {
    const hist = historyMap[activePage.id];
    if (!hist || hist.undo.length === 0) return;
    const prevElements = hist.undo[hist.undo.length - 1];
    setHistoryMap((prev) => ({
      ...prev,
      [activePage.id]: {
        undo: hist.undo.slice(0, -1),
        redo: [...hist.redo, activePage.elements],
      },
    }));
    setPages((prev) =>
      prev.map((p) => (p.id === activePage.id ? {...p, elements: prevElements} : p))
    );
    setSelectedId(null);
  }, [activePage, historyMap]);

  const handleRedo = useCallback(() => {
    const hist = historyMap[activePage.id];
    if (!hist || hist.redo.length === 0) return;
    const nextElements = hist.redo[hist.redo.length - 1];
    setHistoryMap((prev) => ({
      ...prev,
      [activePage.id]: {
        undo: [...hist.undo, activePage.elements],
        redo: hist.redo.slice(0, -1),
      },
    }));
    setPages((prev) =>
      prev.map((p) => (p.id === activePage.id ? {...p, elements: nextElements} : p))
    );
    setSelectedId(null);
  }, [activePage, historyMap]);

  // Element CRUD
  const updateElementById = useCallback(
    (id: string, updater: (el: CanvasElement) => CanvasElement, recordHistory = true) => {
      const next = activePage.elements.map((el) => (el.id === id ? updater(el) : el));
      commitPageElements(activePage.id, next, recordHistory);
    },
    [activePage, commitPageElements]
  );

  const deleteElementById = useCallback(
    (id: string) => {
      commitPageElements(
        activePage.id,
        activePage.elements.filter((e) => e.id !== id)
      );
      if (selectedId === id) setSelectedId(null);
    },
    [activePage, commitPageElements, selectedId]
  );

  const duplicateElementById = useCallback(
    (id: string) => {
      const target = activePage.elements.find((e) => e.id === id);
      if (!target) return;
      let copy: CanvasElement;
      if (target.type === 'freehand') {
        copy = {
          ...target,
          id: crypto.randomUUID(),
          points: target.points.map((p) => ({x: p.x + 28, y: p.y + 28})),
        };
      } else {
        copy = {
          ...target,
          id: crypto.randomUUID(),
          x: target.x + 28,
          y: target.y + 28,
        };
      }
      commitPageElements(activePage.id, [...activePage.elements, copy]);
      setSelectedId(copy.id);
    },
    [activePage, commitPageElements]
  );

  const handleConvertTo3D = useCallback(
    (id: string) => {
      const target = activePage.elements.find((e) => e.id === id);
      if (!target) return;
      if (
        target.type === 'shape-2d' ||
        (target.type === 'freehand' && isFreehandClosedContour(target))
      ) {
        const solid = convert2DTo3DSolid(target, 3.0);
        const next = activePage.elements.map((e) => (e.id === id ? solid : e));
        commitPageElements(activePage.id, next);
        setSelectedId(solid.id);
        setInspectorOpen(true);
        if (activeView === 'front') {
          selectViewPreset('isometric');
        }
        showToast('Extruded into 3D solid');
      }
    },
    [activePage, commitPageElements, activeView, selectViewPreset, showToast]
  );

  // Canvas ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const {width, height} = entry.contentRect;
        if (width > 0 && height > 0) {
          setCanvasSize({width, height});
        }
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Main Canvas Render Loop
  const [imageTick, setImageTick] = useState(0);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasSize.width * dpr);
    canvas.height = Math.round(canvasSize.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    drawBackground(ctx, activePage.background, viewport, canvasSize.width, canvasSize.height);

    ctx.save();
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.zoom, viewport.zoom);

    const isDarkBg = activePage.background === 'chalkboard';
    for (const el of activePage.elements) {
      drawElement(ctx, el, camera, isDarkBg, () => setImageTick((n) => n + 1));
    }

    if (draftFreehand) {
      drawElement(ctx, draftFreehand, camera, isDarkBg);
    }
    if (draftShape) {
      drawElement(ctx, draftShape, camera, isDarkBg);
    }

    if (selectedElement && activeTool === 'select') {
      drawSelectionOverlay(ctx, selectedElement, viewport.zoom);
    }

    ctx.restore();
    ctx.restore();
  }, [
    activePage,
    viewport,
    canvasSize,
    camera,
    draftFreehand,
    draftShape,
    selectedElement,
    activeTool,
    imageTick,
  ]);

  // Non-passive wheel zoom/pan handler
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      // Trackpad two-finger horizontal pan or Shift+Wheel pan vs smooth zoom
      if (!e.ctrlKey && (Math.abs(e.deltaX) > 2 || e.shiftKey)) {
        setViewport((vp) => ({
          ...vp,
          x: vp.x - e.deltaX,
          y: vp.y - e.deltaY,
        }));
        return;
      }

      const zoomFactor = Math.exp(-e.deltaY * 0.0014);
      setViewport((vp) => {
        const nextZoom = Math.max(0.25, Math.min(4.0, vp.zoom * zoomFactor));
        const wx = (sx - vp.x) / vp.zoom;
        const wy = (sy - vp.y) / vp.zoom;
        return {
          zoom: nextZoom,
          x: sx - wx * nextZoom,
          y: sy - wy * nextZoom,
        };
      });
    };
    el.addEventListener('wheel', onWheel, {passive: false});
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        setSpacePressed(true);
      }

      // Viewpoint shortcuts
      if (e.key === '1' || (e.shiftKey && e.key.toUpperCase() === 'F')) {
        e.preventDefault();
        selectViewPreset('front');
        return;
      }
      if (e.key === '2' || (e.shiftKey && e.key.toUpperCase() === 'T')) {
        e.preventDefault();
        selectViewPreset('top');
        return;
      }
      if (e.key === '3' || (e.shiftKey && e.key.toUpperCase() === 'S')) {
        e.preventDefault();
        toggleSideView();
        return;
      }
      if (e.key === '4' || (e.shiftKey && e.key.toUpperCase() === 'I')) {
        e.preventDefault();
        selectViewPreset('isometric');
        return;
      }
      if (e.key === '0' || (e.shiftKey && e.key.toUpperCase() === 'R')) {
        e.preventDefault();
        handleResetView();
        return;
      }

      // Undo / Redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      // Delete selected
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        deleteElementById(selectedId);
        return;
      }

      // Quick tool keys (no modifiers)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        const k = e.key.toLowerCase();
        if (k === 'v') setActiveTool('select');
        else if (k === 'p') setActiveTool('pen');
        else if (k === 'm') setActiveTool('smart-pen');
        else if (k === 'e') setActiveTool('eraser');
        else if (k === 't') setActiveTool('text');
        else if (k === 'h') setActiveTool('pan');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    selectViewPreset,
    toggleSideView,
    handleResetView,
    handleUndo,
    handleRedo,
    selectedId,
    deleteElementById,
  ]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): Point2D => {
      const rect = containerRef.current?.getBoundingClientRect();
      const sx = clientX - (rect?.left ?? 0);
      const sy = clientY - (rect?.top ?? 0);
      return {
        x: (sx - viewport.x) / viewport.zoom,
        y: (sy - viewport.y) / viewport.zoom,
      };
    },
    [viewport]
  );

  // Commit inline text
  const commitEditingText = useCallback(() => {
    if (!editingText) return;
    const trimmed = editingText.value.trim();
    if (editingText.id) {
      if (trimmed) {
        updateElementById(editingText.id, (el) =>
          el.type === 'text' ? {...el, text: trimmed, fontSize: editingText.fontSize} : el
        );
      } else {
        deleteElementById(editingText.id);
      }
    } else if (trimmed) {
      const newText: TextElement = {
        id: crypto.randomUUID(),
        type: 'text',
        x: editingText.worldX,
        y: editingText.worldY,
        text: trimmed,
        fontSize: editingText.fontSize,
        color: editingText.color,
        rotation: 0,
      };
      commitPageElements(activePage.id, [...activePage.elements, newText]);
      setSelectedId(newText.id);
    }
    setEditingText(null);
  }, [editingText, updateElementById, deleteElementById, commitPageElements, activePage]);

  // Pointer Down on Canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editingText) {
      commitEditingText();
    }

    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    // Track multi-touch pinch zoom/pan
    if (e.pointerType === 'touch') {
      touchPointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
      if (touchPointersRef.current.size === 2) {
        const pts = Array.from(touchPointersRef.current.values());
        pinchStateRef.current = {
          dist: dist2D(pts[0], pts[1]),
          mid: {x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2},
          startViewport: {...viewport},
        };
        setDraftFreehand(null);
        setDraftShape(null);
        dragInteractionRef.current.mode = 'none';
        return;
      }
    }

    const worldPt = screenToWorld(e.clientX, e.clientY);
    const isMiddlePan = e.button === 1 || spacePressed || activeTool === 'pan';

    if (isMiddlePan) {
      dragInteractionRef.current = {
        mode: 'pan',
        startWorld: worldPt,
        startScreen: {x: e.clientX, y: e.clientY},
        startViewport: {...viewport},
      };
      return;
    }

    if (activeTool === 'text') {
      const textColor =
        activePage.background === 'chalkboard' && styleSettings.strokeColor === '#0F172A'
          ? '#FFFFFF'
          : styleSettings.strokeColor;
      setEditingText({
        id: null,
        worldX: worldPt.x,
        worldY: worldPt.y,
        value: '',
        fontSize: styleSettings.fontSize,
        color: textColor,
      });
      return;
    }

    if (activeTool === 'eraser') {
      dragInteractionRef.current = {
        mode: 'erase',
        startWorld: worldPt,
        startScreen: {x: e.clientX, y: e.clientY},
        startViewport: {...viewport},
        hasMutated: false,
      };
      const hit = [...activePage.elements]
        .reverse()
        .find((el) => hitTestElement(el, worldPt, 14 / viewport.zoom));
      if (hit) {
        commitPageElements(
          activePage.id,
          activePage.elements.filter((el) => el.id !== hit.id)
        );
        if (selectedId === hit.id) setSelectedId(null);
        dragInteractionRef.current.hasMutated = true;
      }
      return;
    }

    if (activeTool === 'select') {
      // Check selection handles first
      if (selectedElement) {
        const handle = getSelectionHandleAt(selectedElement, worldPt, viewport.zoom);
        if (handle === 'rotate') {
          dragInteractionRef.current = {
            mode: 'rotate-el',
            startWorld: worldPt,
            startScreen: {x: e.clientX, y: e.clientY},
            startViewport: {...viewport},
            origElement: structuredClone(selectedElement),
            hasMutated: false,
          };
          return;
        }
        if (handle?.startsWith('scale-')) {
          dragInteractionRef.current = {
            mode: 'scale-el',
            startWorld: worldPt,
            startScreen: {x: e.clientX, y: e.clientY},
            startViewport: {...viewport},
            origElement: structuredClone(selectedElement),
            scaleCorner: handle,
            hasMutated: false,
          };
          return;
        }
      }

      const hit = [...activePage.elements]
        .reverse()
        .find((el) => hitTestElement(el, worldPt, 12 / viewport.zoom));
      if (hit) {
        setSelectedId(hit.id);
        dragInteractionRef.current = {
          mode: 'move-el',
          startWorld: worldPt,
          startScreen: {x: e.clientX, y: e.clientY},
          startViewport: {...viewport},
          origElement: structuredClone(hit),
          hasMutated: false,
        };
      } else {
        setSelectedId(null);
        dragInteractionRef.current.mode = 'none';
      }
      return;
    }

    if (activeTool === 'pen' || activeTool === 'smart-pen') {
      const snap = findInstrumentSnap(worldPt, instruments, viewport.zoom);
      setActiveSnap(snap);
      const startPt = snap ? snap.snappedPoint : worldPt;
      setSnappedStrokeLengthCm(snap ? 0 : null);

      dragInteractionRef.current = {
        mode: 'draw-pen',
        startWorld: startPt,
        startScreen: {x: e.clientX, y: e.clientY},
        startViewport: {...viewport},
        snapOrigin: snap ? startPt : null,
      };
      setDraftFreehand({
        id: crypto.randomUUID(),
        type: 'freehand',
        points: [startPt],
        closed: false,
        rotation: 0,
        strokeColor: styleSettings.strokeColor,
        strokeWidth: styleSettings.strokeWidth,
        strokeOpacity: styleSettings.strokeOpacity,
        strokeStyle: styleSettings.strokeStyle,
        fillColor: styleSettings.fillColor,
        fillOpacity: 0,
      });
      return;
    }

    if (activeTool === 'shape-2d') {
      dragInteractionRef.current = {
        mode: 'draw-shape',
        startWorld: worldPt,
        startScreen: {x: e.clientX, y: e.clientY},
        startViewport: {...viewport},
      };
      setDraftShape({
        id: crypto.randomUUID(),
        type: 'shape-2d',
        kind: selected2DKind,
        x: worldPt.x,
        y: worldPt.y,
        width: 10,
        height: 10,
        rotation: 0,
        angleDeg: 45,
        strokeColor: styleSettings.strokeColor,
        strokeWidth: styleSettings.strokeWidth,
        strokeOpacity: styleSettings.strokeOpacity,
        strokeStyle: styleSettings.strokeStyle,
        fillColor: styleSettings.fillColor,
        fillOpacity: styleSettings.fillOpacity,
        showLabels: styleSettings.showLabels,
      });
      return;
    }

    if (activeTool === 'solid-3d') {
      dragInteractionRef.current = {
        mode: 'draw-shape',
        startWorld: worldPt,
        startScreen: {x: e.clientX, y: e.clientY},
        startViewport: {...viewport},
      };
      setDraftShape({
        id: crypto.randomUUID(),
        type: 'solid-3d',
        kind: selected3DKind,
        x: worldPt.x,
        y: worldPt.y,
        width: 10,
        height: 10,
        depthCm: 3.0,
        localYaw: 0,
        localPitch: 0,
        localRoll: 0,
        rotation: 0,
        sides: selected3DKind === 'polygon-prism' ? 6 : undefined,
        strokeColor: styleSettings.strokeColor,
        strokeWidth: styleSettings.strokeWidth,
        strokeOpacity: styleSettings.strokeOpacity,
        fillColor: styleSettings.fillColor,
        fillOpacity: Math.max(0.18, styleSettings.fillOpacity),
        showLabels: styleSettings.showLabels,
      });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
      touchPointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
      if (touchPointersRef.current.size === 2 && pinchStateRef.current) {
        const pts = Array.from(touchPointersRef.current.values());
        const curDist = dist2D(pts[0], pts[1]);
        const curMid = {x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2};
        const scale = curDist / Math.max(10, pinchStateRef.current.dist);
        const startVp = pinchStateRef.current.startViewport;
        const rect = containerRef.current?.getBoundingClientRect();
        const midScreenX = curMid.x - (rect?.left ?? 0);
        const midScreenY = curMid.y - (rect?.top ?? 0);
        const startMidScreenX = pinchStateRef.current.mid.x - (rect?.left ?? 0);
        const startMidScreenY = pinchStateRef.current.mid.y - (rect?.top ?? 0);

        const nextZoom = Math.max(0.25, Math.min(4.0, startVp.zoom * scale));
        const wx = (startMidScreenX - startVp.x) / startVp.zoom;
        const wy = (startMidScreenY - startVp.y) / startVp.zoom;
        setViewport({
          zoom: nextZoom,
          x: midScreenX - wx * nextZoom,
          y: midScreenY - wy * nextZoom,
        });
        return;
      }
    }

    const drag = dragInteractionRef.current;
    const worldPt = screenToWorld(e.clientX, e.clientY);

    // Passive snap preview when hovering pen near instruments
    if (drag.mode === 'none' && (activeTool === 'pen' || activeTool === 'smart-pen')) {
      const snap = findInstrumentSnap(worldPt, instruments, viewport.zoom);
      setActiveSnap(snap);
      return;
    }

    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.startScreen.x;
      const dy = e.clientY - drag.startScreen.y;
      setViewport({
        ...drag.startViewport,
        x: drag.startViewport.x + dx,
        y: drag.startViewport.y + dy,
      });
      return;
    }

    if (drag.mode === 'erase') {
      const hit = [...activePage.elements]
        .reverse()
        .find((el) => hitTestElement(el, worldPt, 14 / viewport.zoom));
      if (hit) {
        if (!drag.hasMutated) {
          pushUndoSnapshot(activePage.id, activePage.elements);
          drag.hasMutated = true;
        }
        setPages((prev) =>
          prev.map((p) =>
            p.id === activePage.id
              ? {...p, elements: p.elements.filter((el) => el.id !== hit.id)}
              : p
          )
        );
        if (selectedId === hit.id) setSelectedId(null);
      }
      return;
    }

    if (drag.mode === 'move-el' && drag.origElement) {
      const dx = worldPt.x - drag.startWorld.x;
      const dy = worldPt.y - drag.startWorld.y;
      if (!drag.hasMutated && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
        pushUndoSnapshot(activePage.id, activePage.elements);
        drag.hasMutated = true;
      }
      const orig = drag.origElement;
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== activePage.id) return p;
          return {
            ...p,
            elements: p.elements.map((el) => {
              if (el.id !== orig.id) return el;
              if (orig.type === 'freehand') {
                return {
                  ...orig,
                  points: orig.points.map((pt) => ({x: pt.x + dx, y: pt.y + dy})),
                };
              }
              return {...orig, x: orig.x + dx, y: orig.y + dy};
            }),
          };
        })
      );
      return;
    }

    if (drag.mode === 'rotate-el' && drag.origElement) {
      const orig = drag.origElement;
      const b = getElementBounds(orig);
      const startAng = radToDeg(Math.atan2(drag.startWorld.y - b.cy, drag.startWorld.x - b.cx));
      const curAng = radToDeg(Math.atan2(worldPt.y - b.cy, worldPt.x - b.cx));
      const delta = curAng - startAng;
      if (!drag.hasMutated) {
        pushUndoSnapshot(activePage.id, activePage.elements);
        drag.hasMutated = true;
      }
      setPages((prev) =>
        prev.map((p) =>
          p.id === activePage.id
            ? {
                ...p,
                elements: p.elements.map((el) =>
                  el.id === orig.id ? {...orig, rotation: Math.round(orig.rotation + delta)} : el
                ),
              }
            : p
        )
      );
      return;
    }

    if (drag.mode === 'scale-el' && drag.origElement) {
      const orig = drag.origElement;
      const b = getElementBounds(orig);
      const startDist = Math.max(12, dist2D(drag.startWorld, {x: b.cx, y: b.cy}));
      const curDist = Math.max(12, dist2D(worldPt, {x: b.cx, y: b.cy}));
      const scale = Math.max(0.2, Math.min(5, curDist / startDist));
      if (!drag.hasMutated) {
        pushUndoSnapshot(activePage.id, activePage.elements);
        drag.hasMutated = true;
      }
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== activePage.id) return p;
          return {
            ...p,
            elements: p.elements.map((el) => {
              if (el.id !== orig.id) return el;
              if (orig.type === 'freehand') {
                return {
                  ...orig,
                  points: orig.points.map((pt) => ({
                    x: b.cx + (pt.x - b.cx) * scale,
                    y: b.cy + (pt.y - b.cy) * scale,
                  })),
                };
              }
              if (orig.type === 'text') {
                return {
                  ...orig,
                  fontSize: Math.max(10, Math.min(96, Math.round(orig.fontSize * scale))),
                };
              }
              if (orig.type === 'shape-2d') {
                return {
                  ...orig,
                  width: Math.max(16, orig.width * scale),
                  height: Math.max(16, orig.height * scale),
                  points: orig.points?.map((pt) => ({x: pt.x * scale, y: pt.y * scale})),
                };
              }
              if (orig.type === 'solid-3d') {
                return {
                  ...orig,
                  width: Math.max(24, orig.width * scale),
                  height: Math.max(24, orig.height * scale),
                  basePoints: orig.basePoints?.map((pt) => ({x: pt.x * scale, y: pt.y * scale})),
                };
              }
              return {
                ...orig,
                width: Math.max(24, orig.width * scale),
                height: Math.max(24, orig.height * scale),
              };
            }),
          };
        })
      );
      return;
    }

    if (drag.mode === 'draw-pen' && draftFreehand) {
      const snap = findInstrumentSnap(worldPt, instruments, viewport.zoom);
      setActiveSnap(snap);
      const nextPt = snap ? snap.snappedPoint : worldPt;
      if (snap) {
        if (!drag.snapOrigin) drag.snapOrigin = nextPt;
        setSnappedStrokeLengthCm(pxToCm(dist2D(drag.snapOrigin, nextPt)));
      } else {
        setSnappedStrokeLengthCm(null);
      }

      setDraftFreehand((prev) => {
        if (!prev) return null;
        const last = prev.points[prev.points.length - 1];
        if (last && dist2D(last, nextPt) < 2 / viewport.zoom) return prev;
        return {...prev, points: [...prev.points, nextPt]};
      });
      return;
    }

    if (drag.mode === 'draw-shape' && draftShape) {
      const sx = drag.startWorld.x;
      const sy = drag.startWorld.y;
      const dx = worldPt.x - sx;
      const dy = worldPt.y - sy;

      if (draftShape.type === 'shape-2d' && draftShape.kind === 'segment') {
        const len = Math.max(16, Math.hypot(dx, dy));
        setDraftShape({
          ...draftShape,
          x: (sx + worldPt.x) / 2,
          y: (sy + worldPt.y) / 2,
          width: len,
          height: 4,
          rotation: radToDeg(Math.atan2(dy, dx)),
          points: [
            {x: -len / 2, y: 0},
            {x: len / 2, y: 0},
          ],
        });
      } else {
        const w = Math.max(20, Math.abs(dx));
        const h =
          draftShape.type === 'solid-3d' && draftShape.kind === 'cube'
            ? Math.max(20, Math.max(Math.abs(dx), Math.abs(dy)))
            : Math.max(20, Math.abs(dy));
        setDraftShape({
          ...draftShape,
          x: (sx + worldPt.x) / 2,
          y: (sy + worldPt.y) / 2,
          width: w,
          height: h,
        });
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      touchPointersRef.current.delete(e.pointerId);
      if (touchPointersRef.current.size < 2) {
        pinchStateRef.current = null;
      }
    }

    const drag = dragInteractionRef.current;
    dragInteractionRef.current = {
      mode: 'none',
      startWorld: {x: 0, y: 0},
      startScreen: {x: 0, y: 0},
      startViewport: viewport,
    };
    setSnappedStrokeLengthCm(null);

    if (drag.mode === 'draw-pen' && draftFreehand) {
      if (draftFreehand.points.length >= 2) {
        if (activeTool === 'smart-pen') {
          const recognized = recognizeSmartShape(draftFreehand.points, {
            strokeColor: styleSettings.strokeColor,
            strokeWidth: styleSettings.strokeWidth,
            strokeOpacity: styleSettings.strokeOpacity,
            strokeStyle: styleSettings.strokeStyle,
            fillColor: styleSettings.fillColor,
            fillOpacity: styleSettings.fillOpacity,
          });
          if (recognized?.shape) {
            commitPageElements(activePage.id, [...activePage.elements, recognized.shape]);
            setSelectedId(recognized.shape.id);
            showToast(
              recognized.closedContour
                ? 'Closed contour recognized (ready for 3D extrusion)'
                : `Smart Shape: ${recognized.shape.kind}`
            );
            setDraftFreehand(null);
            return;
          }
        }
        const closed = isFreehandClosedContour(draftFreehand);
        const finalized: FreehandElement = {...draftFreehand, closed};
        commitPageElements(activePage.id, [...activePage.elements, finalized]);
      }
      setDraftFreehand(null);
      return;
    }

    if (drag.mode === 'draw-shape' && draftShape) {
      let finalShape = draftShape;
      // If user clicked without dragging, insert a nice default sized figure
      if (finalShape.width < 28 && finalShape.height < 28) {
        if (finalShape.type === 'shape-2d') {
          finalShape = {
            ...finalShape,
            width: 140,
            height: finalShape.kind === 'segment' ? 4 : 140,
            points:
              finalShape.kind === 'segment'
                ? [
                    {x: -70, y: 0},
                    {x: 70, y: 0},
                  ]
                : undefined,
          };
        } else {
          finalShape = {
            ...finalShape,
            width: 120,
            height: 120,
          };
        }
      }
      commitPageElements(activePage.id, [...activePage.elements, finalShape]);
      setSelectedId(finalShape.id);
      setActiveTool('select');
      setDraftShape(null);
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const worldPt = screenToWorld(e.clientX, e.clientY);
    const hit = [...activePage.elements]
      .reverse()
      .find((el) => el.type === 'text' && hitTestElement(el, worldPt, 14 / viewport.zoom));
    if (hit && hit.type === 'text') {
      setEditingText({
        id: hit.id,
        worldX: hit.x,
        worldY: hit.y,
        value: hit.text,
        fontSize: hit.fontSize,
        color: hit.color,
      });
    }
  };

  // Quick-insert 2D Shape / 3D Solid at viewport center
  const insertShape2DAtCenter = (kind: Shape2DKind) => {
    const cx = (canvasSize.width * 0.48 - viewport.x) / viewport.zoom;
    const cy = (canvasSize.height * 0.5 - viewport.y) / viewport.zoom;
    const el: Shape2DElement = {
      id: crypto.randomUUID(),
      type: 'shape-2d',
      kind,
      x: cx,
      y: cy,
      width: 140,
      height: kind === 'segment' ? 4 : 140,
      rotation: 0,
      angleDeg: 45,
      points:
        kind === 'segment'
          ? [
              {x: -70, y: 0},
              {x: 70, y: 0},
            ]
          : undefined,
      strokeColor: styleSettings.strokeColor,
      strokeWidth: styleSettings.strokeWidth,
      strokeOpacity: styleSettings.strokeOpacity,
      strokeStyle: styleSettings.strokeStyle,
      fillColor: styleSettings.fillColor,
      fillOpacity: kind === 'segment' || kind === 'angle' ? 0 : styleSettings.fillOpacity,
      showLabels: styleSettings.showLabels,
    };
    commitPageElements(activePage.id, [...activePage.elements, el]);
    setSelectedId(el.id);
    setActiveTool('select');
  };

  const insertSolid3DAtCenter = (kind: Solid3DKind) => {
    const cx = (canvasSize.width * 0.48 - viewport.x) / viewport.zoom;
    const cy = (canvasSize.height * 0.5 - viewport.y) / viewport.zoom;
    const el: Solid3DElement = {
      id: crypto.randomUUID(),
      type: 'solid-3d',
      kind,
      x: cx,
      y: cy,
      width: kind === 'rectangular-prism' ? 160 : 120,
      height: 120,
      depthCm: 3.0,
      localYaw: 0,
      localPitch: 0,
      localRoll: 0,
      rotation: 0,
      sides: kind === 'polygon-prism' ? 6 : undefined,
      strokeColor: styleSettings.strokeColor,
      strokeWidth: styleSettings.strokeWidth,
      strokeOpacity: styleSettings.strokeOpacity,
      fillColor: styleSettings.fillColor,
      fillOpacity: Math.max(0.18, styleSettings.fillOpacity),
      showLabels: styleSettings.showLabels,
    };
    commitPageElements(activePage.id, [...activePage.elements, el]);
    setSelectedId(el.id);
    setActiveTool('select');
  };

  // Multi-page operations
  const handleAddPage = () => {
    const next = createDefaultPage(pages.length + 1);
    setPages((prev) => [...prev, next]);
    setActivePageId(next.id);
    setSelectedId(null);
  };

  const handleDeletePage = (pageId: string) => {
    if (pages.length <= 1) return;
    const idx = pages.findIndex((p) => p.id === pageId);
    const remaining = pages.filter((p) => p.id !== pageId);
    setPages(remaining);
    if (activePageId === pageId) {
      const nextIdx = Math.max(0, idx - 1);
      setActivePageId(remaining[nextIdx].id);
      setSelectedId(null);
    }
  };

  const handleBackgroundChange = (bg: BackgroundType) => {
    setPages((prev) =>
      prev.map((p) => (p.id === activePage.id ? {...p, background: bg} : p))
    );
    // Smart adaptive ink contrast when switching to/from chalkboard
    if (bg === 'chalkboard' && styleSettings.strokeColor.toLowerCase() === '#0f172a') {
      setStyleSettings((s) => ({...s, strokeColor: '#FFFFFF'}));
    } else if (bg !== 'chalkboard' && styleSettings.strokeColor.toLowerCase() === '#ffffff') {
      setStyleSettings((s) => ({...s, strokeColor: '#0F172A'}));
    }
  };

  // Save / Load Project JSON
  const handleSaveJSON = () => {
    const payload: KDrawProjectFile = {
      version: 1,
      app: 'KDraw',
      savedAt: new Date().toISOString(),
      activePageId,
      pages,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KDraw-lesson-${new Date().toISOString().slice(0, 10)}.kdraw.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Saved lesson project (.kdraw.json)');
  };

  const handleLoadJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as KDrawProjectFile;
        if (!Array.isArray(parsed.pages) || parsed.pages.length === 0) {
          showToast('Invalid KDraw project file');
          return;
        }
        setPages(parsed.pages);
        setActivePageId(
          parsed.pages.some((p) => p.id === parsed.activePageId)
            ? parsed.activePageId
            : parsed.pages[0].id
        );
        setHistoryMap({});
        setSelectedId(null);
        showToast(`Loaded ${parsed.pages.length} slide(s)`);
      } catch {
        showToast('Could not parse JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const toggleInstrument = (key: keyof InstrumentState) => {
    const cx = (canvasSize.width * 0.45 - viewport.x) / viewport.zoom;
    const cy = (canvasSize.height * 0.45 - viewport.y) / viewport.zoom;
    setInstruments((prev) => {
      const cur = prev[key];
      const nextVisible = !cur.visible;
      return {
        ...prev,
        [key]: {
          ...cur,
          visible: nextVisible,
          x: nextVisible ? cx - (key === 'ruler' ? 180 : 0) : cur.x,
          y: nextVisible ? cy : cur.y,
        },
      };
    });
  };

  // Floating contextual toolbar position for selected element
  const selectedScreenPos = useMemo(() => {
    if (!selectedElement || activeTool !== 'select') return null;
    const b = getElementBounds(selectedElement);
    return {
      x: b.cx * viewport.zoom + viewport.x,
      y: b.minY * viewport.zoom + viewport.y - 48,
    };
  }, [selectedElement, activeTool, viewport]);

  const canConvertSelectedTo3D =
    selectedElement &&
    ((selectedElement.type === 'shape-2d' &&
      selectedElement.kind !== 'segment' &&
      selectedElement.kind !== 'angle') ||
      (selectedElement.type === 'freehand' && isFreehandClosedContour(selectedElement)));

  const currentHist = historyMap[activePage.id];
  const canUndo = !!currentHist && currentHist.undo.length > 0;
  const canRedo = !!currentHist && currentHist.redo.length > 0;

  return (
    <div className="flex flex-col h-screen w-screen bg-[#0F1115] text-slate-100 select-none overflow-hidden">
      {/* Hidden JSON file loader */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.kdraw.json"
        onChange={handleLoadJSON}
        className="hidden"
      />

      {/* ================= TOP STUDIO BAR ================= */}
      <header className="z-30 flex items-center justify-between gap-3 px-3 py-2 bg-[#0F1115] border-b border-slate-800/90 shrink-0">
        {/* Brand Identity */}
        <div className="flex items-center gap-2.5 shrink-0">
          <KDrawLogo size={32} />
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            KDraw
          </span>
        </div>

        {/* Multi-Page Slide Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto kdraw-scroll px-1 min-w-0 flex-1 max-w-xl">
          {pages.map((page, index) => {
            const isActive = page.id === activePage.id;
            return (
              <div
                key={page.id}
                className={`group flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#181C24] text-[#F5D061] border border-[#D4AF37]/45'
                    : 'text-slate-400 hover:bg-[#181C24] hover:text-slate-200 border border-transparent'
                }`}
                onClick={() => {
                  setActivePageId(page.id);
                  setSelectedId(null);
                }}
              >
                <Layers className="w-3 h-3 opacity-70" />
                <span>{page.title || `Slide ${index + 1}`}</span>
                {pages.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeletePage(page.id);
                    }}
                    className="ml-0.5 rounded p-0.5 text-slate-500 hover:bg-slate-700 hover:text-white cursor-pointer"
                    aria-label={`Delete ${page.title}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            onClick={handleAddPage}
            className="flex items-center gap-1 rounded-lg border border-dashed border-slate-700 px-2 py-1 text-xs font-medium text-slate-300 hover:border-[#D4AF37]/60 hover:text-[#F5D061] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Add New Slide Page"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Page</span>
          </button>
        </div>

        {/* Background, History & File Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Switchable Classroom Backgrounds */}
          <select
            value={activePage.background}
            onChange={(e) => handleBackgroundChange(e.target.value as BackgroundType)}
            className="rounded-lg border border-slate-700 bg-[#181C24] px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-[#D4AF37] cursor-pointer max-w-[155px]"
            aria-label="Classroom Background"
            title="Switch Classroom Background"
          >
            {BACKGROUNDS.map((bg) => (
              <option key={bg.id} value={bg.id}>
                {bg.label}
              </option>
            ))}
          </select>

          <div className="hidden md:flex items-center gap-1 pl-1 border-l border-slate-800">
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-[#181C24] disabled:opacity-35 transition-colors cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={!canRedo}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-[#181C24] disabled:opacity-35 transition-colors cursor-pointer"
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setClearModalOpen(true)}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-red-950/60 hover:text-red-300 transition-colors cursor-pointer"
              title="Clear Active Slide"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 pl-1 border-l border-slate-800">
            <button
              onClick={handleSaveJSON}
              className="flex items-center gap-1 rounded-lg bg-[#181C24] border border-slate-700/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#D4AF37]/50 transition-colors cursor-pointer"
              title="Save Lesson Project (JSON)"
            >
              <Save className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span className="hidden lg:inline">Save</span>
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 rounded-lg bg-[#181C24] border border-slate-700/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#D4AF37]/50 transition-colors cursor-pointer"
              title="Load Lesson Project (JSON)"
            >
              <FolderOpen className="w-3.5 h-3.5 text-slate-300" />
              <span className="hidden lg:inline">Load</span>
            </button>
            <button
              onClick={() =>
                exportPageToPNG(
                  activePage,
                  camera,
                  viewport,
                  canvasSize.width,
                  canvasSize.height
                )
              }
              className="flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-2.5 py-1.5 text-xs font-semibold text-[#0F1115] hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
              title="Export Active Board to PNG"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export PNG</span>
            </button>
            <PWAInstallButton />
          </div>
        </div>
      </header>

      {/* ================= MAIN WORKSPACE STAGE ================= */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* Left Drawing & Geometry Instruments Dock */}
        <aside className="z-30 flex flex-col items-center gap-1 p-1.5 bg-[#12151C] border-r border-slate-800/90 overflow-y-auto kdraw-scroll shrink-0">
          {/* Primary Tools */}
          {[
            {id: 'select' as ToolType, icon: MousePointer2, label: 'Select / Move / Scale (V)'},
            {id: 'pen' as ToolType, icon: PenTool, label: 'Freehand Pen (P)'},
            {id: 'smart-pen' as ToolType, icon: Sparkles, label: 'Smart Shape Pen (M)'},
            {id: 'eraser' as ToolType, icon: Eraser, label: 'Eraser (E)'},
            {id: 'text' as ToolType, icon: Type, label: 'Inline Text (T)'},
            {id: 'shape-2d' as ToolType, icon: Shapes, label: '2D Shapes'},
            {id: 'solid-3d' as ToolType, icon: Box, label: '3D Solids'},
            {id: 'pan' as ToolType, icon: Hand, label: 'Pan Canvas (H / Space)'},
          ].map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                onClick={() => {
                  setActiveTool(tool.id);
                  if (tool.id === 'shape-2d' || tool.id === 'solid-3d') {
                    setInspectorOpen(true);
                  }
                }}
                className={`flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D4AF37] text-[#0F1115] shadow-md'
                    : 'text-slate-300 hover:bg-[#1E232D] hover:text-white'
                }`}
                title={tool.label}
                aria-label={tool.label}
              >
                <Icon className="w-4.5 h-4.5" />
              </button>
            );
          })}

          <div className="w-6 h-px bg-slate-800 my-1" />

          {/* Acrylic Geometry Instruments */}
          <button
            onClick={() => toggleInstrument('ruler')}
            className={`flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer ${
              instruments.ruler.visible
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                : 'text-slate-300 hover:bg-[#1E232D] hover:text-amber-200'
            }`}
            title="Toggle Acrylic Ruler (7–30 cm)"
          >
            <Ruler className="w-4.5 h-4.5" />
          </button>

          <button
            onClick={() => toggleInstrument('setSquare')}
            className={`flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer ${
              instruments.setSquare.visible
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                : 'text-slate-300 hover:bg-[#1E232D] hover:text-amber-200'
            }`}
            title="Toggle Set Square (30-60-90 / 45-45-90)"
          >
            <Triangle className="w-4.5 h-4.5" />
          </button>

          <button
            onClick={() => toggleInstrument('protractor')}
            className={`flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer ${
              instruments.protractor.visible
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                : 'text-slate-300 hover:bg-[#1E232D] hover:text-amber-200'
            }`}
            title="Toggle 180° / 360° Protractor"
          >
            <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M3 17a9 9 0 0 1 18 0Z" />
              <path d="M12 17v-3" />
              <path d="M8.5 14.5l1.5 1.5" />
              <path d="M15.5 14.5l-1.5 1.5" />
            </svg>
          </button>

          <button
            onClick={() => toggleInstrument('geoTriangle')}
            className={`flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer ${
              instruments.geoTriangle.visible
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                : 'text-slate-300 hover:bg-[#1E232D] hover:text-amber-200'
            }`}
            title="Toggle 180° Geo-Triangle"
          >
            <Hexagon className="w-4.5 h-4.5" />
          </button>

          <button
            onClick={() => toggleInstrument('compass')}
            className={`flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer ${
              instruments.compass.visible
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                : 'text-slate-300 hover:bg-[#1E232D] hover:text-amber-200'
            }`}
            title="Toggle Two-Leg Compass"
          >
            <Compass className="w-4.5 h-4.5" />
          </button>

          <div className="w-6 h-px bg-slate-800 my-1" />

          {/* Doc Cam & Style Inspector */}
          <button
            onClick={() => setDocCamOpen((v) => !v)}
            className={`flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer ${
              docCamOpen
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-300 hover:bg-[#1E232D] hover:text-white'
            }`}
            title="Floating Document Camera"
          >
            <Camera className="w-4.5 h-4.5" />
          </button>

          <button
            onClick={() => setInspectorOpen((v) => !v)}
            className={`flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer ${
              inspectorOpen
                ? 'bg-[#181C24] text-[#D4AF37] border border-[#D4AF37]/50'
                : 'text-slate-300 hover:bg-[#1E232D] hover:text-white'
            }`}
            title="Properties & Shapes Inspector"
          >
            <SlidersHorizontal className="w-4.5 h-4.5" />
          </button>
        </aside>

        {/* Interactive Canvas Area */}
        <main ref={containerRef} className="relative flex-1 overflow-hidden">
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onDoubleClick={handleCanvasDoubleClick}
            className={`block w-full h-full ${
              spacePressed || activeTool === 'pan'
                ? 'cursor-grab active:cursor-grabbing'
                : activeTool === 'select'
                  ? 'cursor-default'
                  : activeTool === 'text'
                    ? 'cursor-text'
                    : 'cursor-crosshair'
            }`}
          />

          {/* Interactive Acrylic Geometry Instruments Layer */}
          <GeometryInstrumentsOverlay
            instruments={instruments}
            setInstruments={setInstruments}
            viewport={viewport}
            activeSnap={activeSnap}
            snappedStrokeLengthCm={snappedStrokeLengthCm}
            onStampAngle={(shape) => {
              commitPageElements(activePage.id, [...activePage.elements, shape]);
              showToast(`Stamped ${shape.angleDeg}° angle onto board`);
            }}
            onCommitCompassArc={(el) => {
              commitPageElements(activePage.id, [...activePage.elements, el]);
            }}
            onCloseInstrument={(key) =>
              setInstruments((prev) => ({
                ...prev,
                [key]: {...prev[key], visible: false},
              }))
            }
          />

          {/* Viewpoint Bar (Top Center) */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30">
            <ViewpointBar
              activeView={activeView}
              camera={camera}
              onSelectView={selectViewPreset}
              onToggleSideView={toggleSideView}
              onResetView={handleResetView}
            />
          </div>

          {/* Floating Selection Action Bar (Convert 2D to 3D, Duplicate, Delete) */}
          {selectedElement && selectedScreenPos && (
            <div
              style={{
                left: Math.max(120, Math.min(canvasSize.width - 140, selectedScreenPos.x)),
                top: Math.max(58, Math.min(canvasSize.height - 64, selectedScreenPos.y)),
              }}
              className="absolute -translate-x-1/2 z-30 flex items-center gap-1 rounded-xl border border-slate-700 bg-[#0F1115]/95 p-1 shadow-2xl backdrop-blur-md"
            >
              {canConvertSelectedTo3D && (
                <button
                  onClick={() => handleConvertTo3D(selectedElement.id)}
                  className="flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#0F1115] hover:bg-[#E5C158] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Box className="w-3.5 h-3.5" />
                  <span>Convert 2D to 3D</span>
                </button>
              )}
              <button
                onClick={() => setInspectorOpen(true)}
                className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                title="Open Properties Inspector"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Style</span>
              </button>
              <button
                onClick={() => duplicateElementById(selectedElement.id)}
                className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                title="Duplicate"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => deleteElementById(selectedElement.id)}
                className="rounded-lg p-1.5 text-red-400 hover:bg-red-950/60 transition-colors cursor-pointer"
                title="Delete (Del)"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Inline Text Editor Overlay */}
          {editingText && (
            <div
              style={{
                left: editingText.worldX * viewport.zoom + viewport.x,
                top: editingText.worldY * viewport.zoom + viewport.y,
              }}
              className="absolute z-40 flex items-start gap-1.5"
            >
              <textarea
                autoFocus
                rows={2}
                value={editingText.value}
                onChange={(e) =>
                  setEditingText((prev) => (prev ? {...prev, value: e.target.value} : null))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    commitEditingText();
                  } else if (e.key === 'Escape') {
                    setEditingText(null);
                  }
                }}
                placeholder="Type note..."
                style={{
                  fontSize: `${Math.max(13, editingText.fontSize * viewport.zoom)}px`,
                  color: editingText.color,
                }}
                className="min-w-[180px] rounded-lg border-2 border-[#2563EB] bg-white/90 px-2.5 py-1.5 font-sans font-medium shadow-xl focus:outline-none backdrop-blur-xs"
              />
              <button
                onClick={commitEditingText}
                className="rounded-lg bg-[#2563EB] p-2 text-white shadow-lg hover:bg-blue-700 cursor-pointer"
                title="Confirm Text"
              >
                <Check className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Right Properties & Shapes Inspector Drawer */}
          <div className="absolute top-16 right-3 z-30">
            <PropertiesPanel
              isOpen={inspectorOpen}
              onClose={() => setInspectorOpen(false)}
              selectedElement={selectedElement}
              styleSettings={styleSettings}
              onUpdateStyle={(patch) => setStyleSettings((s) => ({...s, ...patch}))}
              onUpdateElement={(id, updater) => updateElementById(id, updater)}
              onConvertTo3D={handleConvertTo3D}
              onDuplicateElement={duplicateElementById}
              onDeleteElement={deleteElementById}
              activeTool={activeTool}
              selected2DKind={selected2DKind}
              onSelect2DKind={(k) => {
                setSelected2DKind(k);
                setActiveTool('shape-2d');
              }}
              selected3DKind={selected3DKind}
              onSelect3DKind={(k) => {
                setSelected3DKind(k);
                setActiveTool('solid-3d');
              }}
              onInsertShape2D={insertShape2DAtCenter}
              onInsertSolid3D={insertSolid3DAtCenter}
            />
          </div>

          {/* Bottom-Left Zoom & Mobile Undo Controls */}
          <div className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5">
            <div className="flex items-center gap-1 rounded-xl border border-slate-700/80 bg-[#0F1115]/92 px-2 py-1 shadow-xl backdrop-blur-md">
              <button
                onClick={() =>
                  setViewport((vp) => ({...vp, zoom: Math.max(0.25, vp.zoom - 0.15)}))
                }
                className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="min-w-[46px] text-center font-mono text-xs font-medium text-slate-200 tabular-nums">
                {Math.round(viewport.zoom * 100)}%
              </span>
              <button
                onClick={() =>
                  setViewport((vp) => ({...vp, zoom: Math.min(4.0, vp.zoom + 0.15)}))
                }
                className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleResetView}
                className="rounded-md p-1.5 text-[#D4AF37] hover:bg-slate-800 cursor-pointer"
                title="Reset Zoom & View (0)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Mobile Undo/Redo quick pills */}
            <div className="flex md:hidden items-center gap-1 rounded-xl border border-slate-700/80 bg-[#0F1115]/92 px-1.5 py-1 shadow-xl backdrop-blur-md">
              <button
                onClick={handleUndo}
                disabled={!canUndo}
                className="rounded-md p-1.5 text-slate-300 disabled:opacity-35 cursor-pointer"
                aria-label="Undo"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleRedo}
                disabled={!canRedo}
                className="rounded-md p-1.5 text-slate-300 disabled:opacity-35 cursor-pointer"
                aria-label="Redo"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Bottom-Right Live X/Y/Z Coordinate Triad */}
          <div className="absolute bottom-3 right-3 z-30">
            <CoordinateTriad camera={camera} />
          </div>

          {/* Status Toast */}
          {statusToast && (
            <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-40 rounded-lg border border-[#D4AF37]/50 bg-[#0F1115]/95 px-3.5 py-1.5 text-xs font-medium text-amber-200 shadow-xl backdrop-blur-md">
              {statusToast}
            </div>
          )}

          {/* Offline Mode Indicator */}
          {!isOnline && (
            <div className="absolute bottom-14 left-3 z-40 flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline Mode</span>
            </div>
          )}
        </main>
      </div>

      {/* Floating Document Camera Panel */}
      <DocCamPanel
        isOpen={docCamOpen}
        onClose={() => setDocCamOpen(false)}
        onPlaceOnBoard={(dataUrl, width, height, label) => {
          const cx = (canvasSize.width * 0.5 - viewport.x) / viewport.zoom;
          const cy = (canvasSize.height * 0.5 - viewport.y) / viewport.zoom;
          commitPageElements(activePage.id, [
            ...activePage.elements,
            {
              id: crypto.randomUUID(),
              type: 'image',
              x: cx,
              y: cy,
              width,
              height,
              dataUrl,
              label,
              rotation: 0,
            },
          ]);
          setActiveTool('select');
          showToast(`Placed "${label}" on board`);
        }}
      />

      {/* Clear Page Confirmation Modal */}
      {clearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-[#141820] p-5 shadow-2xl">
            <h2 className="font-display text-base font-semibold text-white">
              Clear {activePage.title}?
            </h2>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              This removes all strokes, shapes, 3D solids, and notes from the current slide. You can
              still undo immediately afterward.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                onClick={() => setClearModalOpen(false)}
                className="rounded-lg border border-slate-700 bg-[#1E232D] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  commitPageElements(activePage.id, []);
                  setSelectedId(null);
                  setClearModalOpen(false);
                  showToast(`Cleared ${activePage.title}`);
                }}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                Clear Slide
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
