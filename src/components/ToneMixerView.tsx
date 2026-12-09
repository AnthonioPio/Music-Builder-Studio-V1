import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import { getEffectDefinition, getInstrumentDefinition } from '../constants/audioCatalog';
import type {
  InstrumentId,
  Layer,
  MixerTool,
  ProjectData,
  SelectSubMode,
  ToneGraph,
  ToneGraphEdge,
  ToneGraphNode,
} from '../types/music';
import { makeId } from '../utils/projectStorage';
import { getProjectViewMemory, setProjectViewMemory } from '../utils/viewMemory';
import {
  buildDefaultToneGraph,
  customEffectToToneGraph,
  distanceToCubicBezier,
  getDefaultEffectParams,
  syncToneGraphWithLayers,
  wouldCreateCycle,
} from '../utils/toneGraph';
import {
  SvgEffects,
  SvgInspector,
  SvgInstrument,
  SvgMixerView,
  SvgVolume,
} from './Icons';
import { ToneMixerInspector } from './ToneMixerInspector';
import { type PaletteSpawnPayload, ToneMixerPalette } from './ToneMixerPalette';
import { ToneMixerToolbar } from './ToneMixerToolbar';

const NODE_WIDTH = 196;
const NODE_HEIGHT = 96;
const GRID_SIZE = 24;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;

interface ToneMixerViewProps {
  project: ProjectData;
  onChangeToneGraph: (
    updater: (prev: ToneGraph) => ToneGraph,
    options?: { recordHistory?: boolean; coalesceKey?: string },
  ) => void;
  onRecordHistory: (snapshotGraph: ToneGraph, coalesceKey?: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onAuditionLayer: (layerId: string) => void;
  onDeleteCustomEffect: (id: string) => void;
  onApplyCustomEffectToLayer: (customEffectId: string, layerId: string) => void;
  onTogglePlayStop: () => void;
}

interface PendingWireState {
  fromNodeId: string;
  startX: number;
  startY: number;
  currX: number;
  currY: number;
  moved: boolean;
}

interface DragNodesState {
  startWorldX: number;
  startWorldY: number;
  initialPositions: Map<string, { x: number; y: number }>;
}

interface MarqueeState {
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}

function buildCablePoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { cx1: number; cy1: number; cx2: number; cy2: number } {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.5);
  return { cx1: x1 + dx, cy1: y1, cx2: x2 - dx, cy2: y2 };
}

function buildCablePath(x1: number, y1: number, x2: number, y2: number): string {
  const { cx1, cy1, cx2, cy2 } = buildCablePoints(x1, y1, x2, y2);
  return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
}

export const ToneMixerView: React.FC<ToneMixerViewProps> = ({
  project,
  onChangeToneGraph,
  onRecordHistory,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onUpdateLayer,
  onAuditionLayer,
  onDeleteCustomEffect,
  onApplyCustomEffectToLayer,
  onTogglePlayStop,
}) => {
  const graph = useMemo(
    () => syncToneGraphWithLayers(project.toneGraph, project.layers),
    [project.toneGraph, project.layers],
  );

  const customEffects = project.customEffects ?? [];

  const layerMap = useMemo(
    () => new Map(project.layers.map((l) => [l.id, l])),
    [project.layers],
  );
  const customEffectMap = useMemo(
    () => new Map(customEffects.map((c) => [c.id, c])),
    [customEffects],
  );

  const savedMemory = useMemo(() => getProjectViewMemory(project.id).mixer, [project.id]);

  const [paletteOpen, setPaletteOpen] = useState<boolean>(() =>
    savedMemory
      ? savedMemory.paletteOpen
      : typeof window !== 'undefined'
        ? window.innerWidth >= 1024
        : true,
  );
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() =>
    savedMemory
      ? savedMemory.inspectorOpen
      : typeof window !== 'undefined'
        ? window.innerWidth >= 1024
        : true,
  );

  const [activeTool, setActiveTool] = useState<MixerTool>(
    () => savedMemory?.activeTool ?? 'select',
  );
  const [selectSubMode, setSelectSubMode] = useState<SelectSubMode>(
    () => savedMemory?.selectSubMode ?? 'replace',
  );
  const [snapToGrid, setSnapToGrid] = useState<boolean>(
    () => savedMemory?.snapToGrid ?? false,
  );
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(() => new Set());
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<{
    nodes: ToneGraphNode[];
    edges: ToneGraphEdge[];
  } | null>(null);

  const [pan, setPan] = useState<{ x: number; y: number }>(
    () => savedMemory?.pan ?? { x: 32, y: 24 },
  );
  const [zoom, setZoom] = useState<number>(() => savedMemory?.zoom ?? 1);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  panRef.current = pan;
  zoomRef.current = zoom;

  useEffect(() => {
    setProjectViewMemory(project.id, 'mixer', {
      pan,
      zoom,
      snapToGrid,
      activeTool,
      selectSubMode,
      paletteOpen,
      inspectorOpen,
    });
  }, [activeTool, inspectorOpen, paletteOpen, pan, project.id, selectSubMode, snapToGrid, zoom]);

  const snapCoordinate = useCallback(
    (value: number) =>
      snapToGrid ? Math.round(value / GRID_SIZE) * GRID_SIZE : Math.round(value),
    [snapToGrid],
  );

  const [wiringSourceNodeId, setWiringSourceNodeId] = useState<string | null>(null);
  const [pendingWire, setPendingWire] = useState<PendingWireState | null>(null);
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragNodesRef = useRef<DragNodesState | null>(null);
  const preDragGraphRef = useRef<ToneGraph | null>(null);
  const didDragNodeMutateRef = useRef(false);
  const panDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    initialDist: number;
    initialZoom: number;
    midWorldX: number;
    midWorldY: number;
  } | null>(null);
  const spawnCounterRef = useRef(0);

  // Clean stale selection when graph changes
  useEffect(() => {
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    setSelectedNodeIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (nodeIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
    if (selectedEdgeId && !graph.edges.some((e) => e.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
    if (wiringSourceNodeId && !nodeIds.has(wiringSourceNodeId)) {
      setWiringSourceNodeId(null);
    }
  }, [graph.nodes, graph.edges, selectedEdgeId, wiringSourceNodeId]);

  const clientToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const localX = clientX - (rect?.left ?? 0);
    const localY = clientY - (rect?.top ?? 0);
    return {
      x: (localX - panRef.current.x) / zoomRef.current,
      y: (localY - panRef.current.y) / zoomRef.current,
    };
  }, []);

  const zoomAtPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const currentZoom = zoomRef.current;
      const currentPan = panRef.current;
      const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoomRaw));
      const rect = canvasRef.current?.getBoundingClientRect();
      const pivotLocalX =
        clientX !== undefined && rect
          ? clientX - rect.left
          : (rect?.width ?? 800) / 2;
      const pivotLocalY =
        clientY !== undefined && rect
          ? clientY - rect.top
          : (rect?.height ?? 500) / 2;

      const worldX = (pivotLocalX - currentPan.x) / currentZoom;
      const worldY = (pivotLocalY - currentPan.y) / currentZoom;
      const nextPan = {
        x: pivotLocalX - worldX * clampedZoom,
        y: pivotLocalY - worldY * clampedZoom,
      };
      zoomRef.current = clampedZoom;
      panRef.current = nextPan;
      setZoom(clampedZoom);
      setPan(nextPan);
    },
    [],
  );

  const handleZoomIn = useCallback(() => {
    zoomAtPoint(zoomRef.current * 1.18);
  }, [zoomAtPoint]);

  const handleZoomOut = useCallback(() => {
    zoomAtPoint(zoomRef.current / 1.18);
  }, [zoomAtPoint]);

  const handleAddEdge = useCallback(
    (fromNodeId: string, toNodeId: string) => {
      onChangeToneGraph((prev) => {
        const fromNode = prev.nodes.find((n) => n.id === fromNodeId);
        const toNode = prev.nodes.find((n) => n.id === toNodeId);
        if (!fromNode || !toNode) return prev;
        if (fromNode.type === 'master') return prev;
        if (toNode.type === 'layerSource' || toNode.type === 'oscillator') return prev;
        if (
          prev.edges.some(
            (e) => e.fromNodeId === fromNodeId && e.toNodeId === toNodeId,
          )
        ) {
          return prev;
        }
        if (wouldCreateCycle(prev.edges, fromNodeId, toNodeId)) {
          return prev;
        }
        return {
          ...prev,
          edges: [...prev.edges, { id: makeId('edge'), fromNodeId, toNodeId }],
        };
      });
    },
    [onChangeToneGraph],
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      onChangeToneGraph((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== edgeId),
      }));
      setSelectedEdgeId((prev) => (prev === edgeId ? null : prev));
    },
    [onChangeToneGraph],
  );

  const handleUpdateNode = useCallback(
    (
      id: string,
      patch: Partial<ToneGraphNode>,
      options?: { recordHistory?: boolean; coalesceKey?: string },
    ) => {
      onChangeToneGraph(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
        }),
        options,
      );
    },
    [onChangeToneGraph],
  );

  const handleDeleteNode = useCallback(
    (id: string) => {
      onChangeToneGraph((prev) => {
        const target = prev.nodes.find((n) => n.id === id);
        if (!target || target.type === 'master') return prev;
        return {
          nodes: prev.nodes.filter((n) => n.id !== id),
          edges: prev.edges.filter((e) => e.fromNodeId !== id && e.toNodeId !== id),
        };
      });
      setSelectedNodeIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    },
    [onChangeToneGraph],
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedNodeIds.size > 0) {
      const deletableIds = new Set(
        graph.nodes
          .filter((n) => selectedNodeIds.has(n.id) && n.type !== 'master')
          .map((n) => n.id),
      );
      if (deletableIds.size > 0) {
        onChangeToneGraph((prev) => ({
          nodes: prev.nodes.filter((n) => !deletableIds.has(n.id)),
          edges: prev.edges.filter(
            (e) => !deletableIds.has(e.fromNodeId) && !deletableIds.has(e.toNodeId),
          ),
        }));
      }
      setSelectedNodeIds(new Set());
      return;
    }
    if (selectedEdgeId) {
      handleDeleteEdge(selectedEdgeId);
    }
  }, [graph.nodes, handleDeleteEdge, onChangeToneGraph, selectedEdgeId, selectedNodeIds]);

  const handleCopy = useCallback(() => {
    const selected = graph.nodes.filter(
      (n) => selectedNodeIds.has(n.id) && n.type !== 'master',
    );
    if (selected.length === 0) return;
    const copiedIds = new Set(selected.map((n) => n.id));
    const internalEdges = graph.edges.filter(
      (e) => copiedIds.has(e.fromNodeId) && copiedIds.has(e.toNodeId),
    );
    setClipboard({
      nodes: JSON.parse(JSON.stringify(selected)) as ToneGraphNode[],
      edges: JSON.parse(JSON.stringify(internalEdges)) as ToneGraphEdge[],
    });
  }, [graph.edges, graph.nodes, selectedNodeIds]);

  const handlePaste = useCallback(() => {
    if (!clipboard || clipboard.nodes.length === 0) return;
    const pasteOffset = snapToGrid ? GRID_SIZE * 2 : 40;
    const idMap = new Map<string, string>();
    const pastedNodes: ToneGraphNode[] = clipboard.nodes.map((node) => {
      const nextId = makeId('node');
      idMap.set(node.id, nextId);
      return {
        ...JSON.parse(JSON.stringify(node)),
        id: nextId,
        x: snapCoordinate(node.x + pasteOffset),
        y: snapCoordinate(node.y + pasteOffset),
      };
    });
    const pastedEdges: ToneGraphEdge[] = clipboard.edges
      .map((edge) => {
        const from = idMap.get(edge.fromNodeId);
        const to = idMap.get(edge.toNodeId);
        if (!from || !to) return null;
        return {
          id: makeId('edge'),
          fromNodeId: from,
          toNodeId: to,
        };
      })
      .filter((e): e is ToneGraphEdge => e !== null);

    onChangeToneGraph((prev) => ({
      nodes: [...prev.nodes, ...pastedNodes],
      edges: [...prev.edges, ...pastedEdges],
    }));

    setClipboard({
      nodes: pastedNodes.map((n) => JSON.parse(JSON.stringify(n)) as ToneGraphNode),
      edges: pastedEdges.map((e) => JSON.parse(JSON.stringify(e)) as ToneGraphEdge),
    });
    setSelectedNodeIds(new Set(pastedNodes.map((n) => n.id)));
    setSelectedEdgeId(null);
  }, [clipboard, onChangeToneGraph, snapCoordinate, snapToGrid]);

  const handleSelectAll = useCallback(() => {
    setSelectedNodeIds(new Set(graph.nodes.map((n) => n.id)));
    setSelectedEdgeId(null);
  }, [graph.nodes]);

  const handleResetGraph = useCallback(() => {
    onChangeToneGraph(() => buildDefaultToneGraph(project.layers));
    setSelectedNodeIds(new Set());
    setSelectedEdgeId(null);
    setWiringSourceNodeId(null);
    setPan({ x: 32, y: 24 });
    setZoom(1);
  }, [onChangeToneGraph, project.layers]);

  const handleClearEffectCanvas = useCallback(() => {
    const firstLayer = project.layers[0];
    const nodes: ToneGraphNode[] = [];
    const edges: ToneGraphEdge[] = [];
    if (firstLayer) {
      nodes.push({
        id: `node_src_${firstLayer.id}`,
        type: 'layerSource',
        label: firstLayer.name,
        x: 70,
        y: 160,
        enabled: true,
        layerId: firstLayer.id,
      });
    }
    nodes.push({
      id: 'node_master',
      type: 'master',
      label: 'Master Output',
      x: 680,
      y: 160,
      enabled: true,
    });
    onChangeToneGraph(() => ({ nodes, edges }));
    setSelectedNodeIds(new Set());
    setSelectedEdgeId(null);
    setWiringSourceNodeId(null);
  }, [onChangeToneGraph, project.layers]);

  const handlePreviewMix = useCallback(
    (instrumentId: InstrumentId) => {
      void audioEngine.auditionToneGraph(60, instrumentId, project, undefined, 0.7);
    },
    [project],
  );

  const handleLoadCustomEffectToGraph = useCallback(
    (customEffectId: string) => {
      const cfx = customEffects.find((c) => c.id === customEffectId);
      if (!cfx) return;
      onChangeToneGraph(() => customEffectToToneGraph(cfx, project.layers));
      setSelectedNodeIds(new Set());
      setSelectedEdgeId(null);
      setWiringSourceNodeId(null);
      setPan({ x: 32, y: 24 });
      setZoom(1);
    },
    [customEffects, onChangeToneGraph, project.layers],
  );

  const spawnNodeAt = useCallback(
    (payload: PaletteSpawnPayload, worldX: number, worldY: number) => {
      const id = makeId('node');
      const newNode: ToneGraphNode = {
        id,
        type: payload.type,
        label: payload.label,
        x: snapCoordinate(worldX),
        y: snapCoordinate(worldY),
        enabled: true,
        ...(payload.type === 'layerSource'
          ? { layerId: payload.layerId ?? project.layers[0]?.id }
          : {}),
        ...(payload.type === 'effect'
          ? {
              effectId: payload.effectId ?? 'eq',
              effectParams: getDefaultEffectParams(payload.effectId ?? 'eq'),
            }
          : {}),
        ...(payload.type === 'customEffect'
          ? { customEffectId: payload.customEffectId }
          : {}),
        ...(payload.type === 'gain' ? { gain: 1, pan: 0 } : {}),
        ...(payload.type === 'oscillator'
          ? { waveform: 'sine', frequency: 220, gain: 0.12 }
          : {}),
      };

      onChangeToneGraph((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
      }));
      setSelectedNodeIds(new Set([id]));
      setSelectedEdgeId(null);
    },
    [onChangeToneGraph, project.layers, snapCoordinate],
  );

  const handleSpawnFromPalette = useCallback(
    (payload: PaletteSpawnPayload) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const centerX =
        ((rect?.width ?? 680) / 2 - panRef.current.x) / zoomRef.current - NODE_WIDTH / 2;
      const centerY =
        ((rect?.height ?? 440) / 2 - panRef.current.y) / zoomRef.current - NODE_HEIGHT / 2;
      const stagger = (spawnCounterRef.current % 6) * 28;
      spawnCounterRef.current += 1;
      spawnNodeAt(payload, centerX + stagger, centerY + stagger);
    },
    [spawnNodeAt],
  );

  // Keyboard bindings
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

      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          onRedo();
        } else {
          onUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        onRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'c') {
        e.preventDefault();
        handleCopy();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'v') {
        e.preventDefault();
        handlePaste();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'a') {
        e.preventDefault();
        handleSelectAll();
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        onTogglePlayStop();
        return;
      }

      if (key === 's') {
        setActiveTool('select');
      } else if (key === 'e') {
        setActiveTool('erase');
        setWiringSourceNodeId(null);
      } else if (key === 'h') {
        setActiveTool('pan');
        setWiringSourceNodeId(null);
      } else if (key === 'g') {
        setSnapToGrid((v) => !v);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key === 'Escape') {
        setWiringSourceNodeId(null);
        setPendingWire(null);
        setSelectedNodeIds(new Set());
        setSelectedEdgeId(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleCopy,
    handleDeleteSelected,
    handlePaste,
    handleSelectAll,
    handleZoomIn,
    handleZoomOut,
    onRedo,
    onTogglePlayStop,
    onUndo,
  ]);

  const handleCanvasWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (e.altKey || e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        zoomAtPoint(zoomRef.current * factor, e.clientX, e.clientY);
        return;
      }
      if (e.shiftKey) {
        setPan((prev) => ({
          x: prev.x - (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY),
          y: prev.y,
        }));
        return;
      }
      setPan((prev) => ({
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    },
    [zoomAtPoint],
  );

  const handleCanvasDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData('application/x-tone-node');
      if (!raw) return;
      try {
        const payload = JSON.parse(raw) as PaletteSpawnPayload;
        const world = clientToWorld(e.clientX, e.clientY);
        spawnNodeAt(payload, world.x - NODE_WIDTH / 2, world.y - NODE_HEIGHT / 2);
      } catch {
        // ignore invalid payload
      }
    },
    [clientToWorld, spawnNodeAt],
  );

  const nodeMap = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  const findEdgeNearWorldPoint = useCallback(
    (wx: number, wy: number): ToneGraphEdge | null => {
      const hitThreshold = 20 / Math.max(0.5, zoomRef.current);
      let closest: ToneGraphEdge | null = null;
      let closestDist = hitThreshold;

      for (const edge of graph.edges) {
        const fromNode = nodeMap.get(edge.fromNodeId);
        const toNode = nodeMap.get(edge.toNodeId);
        if (!fromNode || !toNode) continue;
        const x1 = fromNode.x + NODE_WIDTH;
        const y1 = fromNode.y + NODE_HEIGHT / 2;
        const x2 = toNode.x;
        const y2 = toNode.y + NODE_HEIGHT / 2;
        const { cx1, cy1, cx2, cy2 } = buildCablePoints(x1, y1, x2, y2);
        const dist = distanceToCubicBezier(wx, wy, x1, y1, cx1, cy1, cx2, cy2, x2, y2);
        if (dist <= closestDist) {
          closestDist = dist;
          closest = edge;
        }
      }
      return closest;
    },
    [graph.edges, nodeMap],
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore if synthetic or uncapturable pointer
    }

    // 2-finger pinch / pan gesture
    if (pointersRef.current.size === 2) {
      dragNodesRef.current = null;
      preDragGraphRef.current = null;
      didDragNodeMutateRef.current = false;
      panDragRef.current = null;
      setPendingWire(null);
      setMarquee(null);
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = canvasRef.current?.getBoundingClientRect();
      pinchRef.current = {
        initialDist: Math.max(10, dist),
        initialZoom: zoomRef.current,
        midWorldX: (midX - (rect?.left ?? 0) - panRef.current.x) / zoomRef.current,
        midWorldY: (midY - (rect?.top ?? 0) - panRef.current.y) / zoomRef.current,
      };
      return;
    }

    if (e.button === 1 || activeTool === 'pan') {
      panDragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
      };
      return;
    }

    // In erase mode, check if user tapped/clicked near any connector cable
    if (activeTool === 'erase') {
      const world = clientToWorld(e.clientX, e.clientY);
      const hitEdge = findEdgeNearWorldPoint(world.x, world.y);
      if (hitEdge) {
        handleDeleteEdge(hitEdge.id);
      }
      return;
    }

    if (wiringSourceNodeId) {
      setWiringSourceNodeId(null);
      return;
    }

    if (activeTool === 'select') {
      const world = clientToWorld(e.clientX, e.clientY);
      // Allow clicking near a cable in Select mode too
      const hitEdge = findEdgeNearWorldPoint(world.x, world.y);
      if (hitEdge) {
        setSelectedEdgeId(hitEdge.id);
        setSelectedNodeIds(new Set());
        return;
      }

      if (!e.shiftKey && !e.altKey && selectSubMode === 'replace') {
        setSelectedNodeIds(new Set());
        setSelectedEdgeId(null);
      }
      setMarquee({
        startX: world.x,
        startY: world.y,
        currX: world.x,
        currY: world.y,
      });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = canvasRef.current?.getBoundingClientRect();
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, pinchRef.current.initialZoom * (dist / pinchRef.current.initialDist)),
      );
      setZoom(nextZoom);
      setPan({
        x: midX - (rect?.left ?? 0) - pinchRef.current.midWorldX * nextZoom,
        y: midY - (rect?.top ?? 0) - pinchRef.current.midWorldY * nextZoom,
      });
      return;
    }

    if (panDragRef.current) {
      const dx = e.clientX - panDragRef.current.startClientX;
      const dy = e.clientY - panDragRef.current.startClientY;
      setPan({
        x: panDragRef.current.startPanX + dx,
        y: panDragRef.current.startPanY + dy,
      });
      return;
    }

    if (pendingWire) {
      const world = clientToWorld(e.clientX, e.clientY);
      const moved =
        pendingWire.moved ||
        Math.hypot(world.x - pendingWire.startX, world.y - pendingWire.startY) > 6;
      setPendingWire({
        ...pendingWire,
        currX: world.x,
        currY: world.y,
        moved,
      });
      return;
    }

    if (dragNodesRef.current) {
      const world = clientToWorld(e.clientX, e.clientY);
      const dx = world.x - dragNodesRef.current.startWorldX;
      const dy = world.y - dragNodesRef.current.startWorldY;
      const initPos = dragNodesRef.current.initialPositions;
      onChangeToneGraph(
        (prev) => {
          let moved = false;
          const nextNodes = prev.nodes.map((n) => {
            const orig = initPos.get(n.id);
            if (!orig) return n;
            const nx = snapCoordinate(orig.x + dx);
            const ny = snapCoordinate(orig.y + dy);
            if (nx !== n.x || ny !== n.y) {
              moved = true;
              return { ...n, x: nx, y: ny };
            }
            return n;
          });
          if (moved) {
            didDragNodeMutateRef.current = true;
            return { ...prev, nodes: nextNodes };
          }
          return prev;
        },
        { recordHistory: false },
      );
      return;
    }

    if (marquee) {
      const world = clientToWorld(e.clientX, e.clientY);
      setMarquee({
        ...marquee,
        currX: world.x,
        currY: world.y,
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (panDragRef.current) {
      panDragRef.current = null;
    }

    if (dragNodesRef.current) {
      if (preDragGraphRef.current && didDragNodeMutateRef.current) {
        onRecordHistory(preDragGraphRef.current);
      }
      dragNodesRef.current = null;
      preDragGraphRef.current = null;
      didDragNodeMutateRef.current = false;
    }

    if (pendingWire) {
      const world = clientToWorld(e.clientX, e.clientY);
      if (!pendingWire.moved) {
        setWiringSourceNodeId((prev) =>
          prev === pendingWire.fromNodeId ? null : pendingWire.fromNodeId,
        );
      } else {
        const targetNode = graph.nodes.find((n) => {
          if (n.id === pendingWire.fromNodeId) return false;
          if (n.type === 'layerSource' || n.type === 'oscillator') return false;
          const portX = n.x;
          const portY = n.y + NODE_HEIGHT / 2;
          return Math.hypot(world.x - portX, world.y - portY) <= 28;
        });
        if (targetNode) {
          handleAddEdge(pendingWire.fromNodeId, targetNode.id);
          setWiringSourceNodeId(null);
        }
      }
      setPendingWire(null);
    }

    if (marquee) {
      const minX = Math.min(marquee.startX, marquee.currX);
      const maxX = Math.max(marquee.startX, marquee.currX);
      const minY = Math.min(marquee.startY, marquee.currY);
      const maxY = Math.max(marquee.startY, marquee.currY);

      if (maxX - minX > 4 || maxY - minY > 4) {
        const hitIds = graph.nodes
          .filter(
            (n) =>
              n.x + NODE_WIDTH >= minX &&
              n.x <= maxX &&
              n.y + NODE_HEIGHT >= minY &&
              n.y <= maxY,
          )
          .map((n) => n.id);

        const effectiveMode: SelectSubMode = e.shiftKey
          ? 'add'
          : e.altKey
            ? 'subtract'
            : selectSubMode;

        setSelectedNodeIds((prev) => {
          if (effectiveMode === 'add') {
            const next = new Set(prev);
            hitIds.forEach((id) => next.add(id));
            return next;
          }
          if (effectiveMode === 'subtract') {
            const next = new Set(prev);
            hitIds.forEach((id) => next.delete(id));
            return next;
          }
          return new Set(hitIds);
        });
        setSelectedEdgeId(null);
      }
      setMarquee(null);
    }
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    node: ToneGraphNode,
  ) => {
    if (e.button === 1 || activeTool === 'pan') return;
    e.stopPropagation();

    if (activeTool === 'erase') {
      if (node.type !== 'master') {
        handleDeleteNode(node.id);
      }
      return;
    }

    if (
      wiringSourceNodeId &&
      wiringSourceNodeId !== node.id &&
      node.type !== 'layerSource' &&
      node.type !== 'oscillator'
    ) {
      handleAddEdge(wiringSourceNodeId, node.id);
      setWiringSourceNodeId(null);
      return;
    }

    const effectiveMode: SelectSubMode = e.shiftKey
      ? 'add'
      : e.altKey
        ? 'subtract'
        : selectSubMode;

    let nextSelected = new Set(selectedNodeIds);
    if (effectiveMode === 'add') {
      nextSelected.add(node.id);
    } else if (effectiveMode === 'subtract') {
      nextSelected.delete(node.id);
    } else if (!nextSelected.has(node.id)) {
      nextSelected = new Set([node.id]);
    }
    setSelectedNodeIds(nextSelected);
    setSelectedEdgeId(null);

    if (nextSelected.has(node.id)) {
      const world = clientToWorld(e.clientX, e.clientY);
      const initialPositions = new Map<string, { x: number; y: number }>();
      for (const n of graph.nodes) {
        if (nextSelected.has(n.id)) {
          initialPositions.set(n.id, { x: n.x, y: n.y });
        }
      }
      preDragGraphRef.current = graph;
      didDragNodeMutateRef.current = false;
      dragNodesRef.current = {
        startWorldX: world.x,
        startWorldY: world.y,
        initialPositions,
      };
    }
  };

  const handleOutputPortPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    node: ToneGraphNode,
  ) => {
    if (activeTool === 'pan' || activeTool === 'erase') return;
    e.stopPropagation();

    const portX = node.x + NODE_WIDTH;
    const portY = node.y + NODE_HEIGHT / 2;
    setPendingWire({
      fromNodeId: node.id,
      startX: portX,
      startY: portY,
      currX: portX,
      currY: portY,
      moved: false,
    });
  };

  const handleInputPortPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    node: ToneGraphNode,
  ) => {
    if (activeTool === 'pan' || activeTool === 'erase') return;
    e.stopPropagation();
    if (wiringSourceNodeId && wiringSourceNodeId !== node.id) {
      handleAddEdge(wiringSourceNodeId, node.id);
      setWiringSourceNodeId(null);
    }
  };

  const handleEdgePointerDown = (
    e: React.PointerEvent<SVGPathElement>,
    edge: ToneGraphEdge,
  ) => {
    if (activeTool === 'pan') return;
    e.stopPropagation();
    if (activeTool === 'erase') {
      handleDeleteEdge(edge.id);
      return;
    }
    setSelectedEdgeId(edge.id);
    setSelectedNodeIds(new Set());
  };

  const activeWireSourceId = pendingWire?.fromNodeId ?? wiringSourceNodeId;

  const getNodeAccent = (node: ToneGraphNode): string => {
    if (node.type === 'layerSource') {
      return layerMap.get(node.layerId ?? '')?.color ?? '#F59E0B';
    }
    if (node.type === 'effect') return '#38BDF8';
    if (node.type === 'customEffect') return '#F59E0B';
    if (node.type === 'gain') return '#10B981';
    if (node.type === 'oscillator') return '#A78BFA';
    return '#F59E0B';
  };

  const getNodeSubtitle = (node: ToneGraphNode): string => {
    if (node.type === 'layerSource') {
      const layer = layerMap.get(node.layerId ?? '');
      if (!layer) return 'Unassigned layer';
      const inst = getInstrumentDefinition(layer.instrumentId).name;
      return `${inst} · ${layer.muted ? 'Muted' : `${Math.round(layer.volume * 100)}%`}`;
    }
    if (node.type === 'effect') {
      const effName = getEffectDefinition(node.effectId ?? 'none').name;
      return node.enabled ? `${effName} · Active` : `${effName} · Bypassed`;
    }
    if (node.type === 'customEffect') {
      const cfx = customEffectMap.get(node.customEffectId ?? '');
      return cfx
        ? `${cfx.nodes.length} mixed nodes · ${node.enabled ? 'Active' : 'Bypass'}`
        : 'Custom Effect';
    }
    if (node.type === 'gain') {
      const pct = Math.round((node.gain ?? 1) * 100);
      const panVal = node.pan ?? 0;
      const panLabel =
        Math.abs(panVal) < 0.03
          ? 'Center'
          : panVal < 0
            ? `L ${Math.round(Math.abs(panVal) * 100)}`
            : `R ${Math.round(panVal * 100)}`;
      return `Gain ${pct}% · ${panLabel}`;
    }
    if (node.type === 'oscillator') {
      return `${node.waveform ?? 'sine'} · ${Math.round(node.frequency ?? 220)} Hz`;
    }
    return `Out ${Math.round(project.masterVolume * 100)}%`;
  };

  const renderNodeTypeIcon = (node: ToneGraphNode, color: string) => {
    if (node.type === 'layerSource') {
      return <SvgInstrument className="w-3.5 h-3.5 shrink-0" />;
    }
    if (node.type === 'effect' || node.type === 'customEffect') {
      return <SvgEffects className="w-3.5 h-3.5 shrink-0" />;
    }
    if (node.type === 'master') {
      return <SvgVolume className="w-3.5 h-3.5 shrink-0" />;
    }
    return (
      <span
        className="w-2.5 h-2.5 rounded-full shrink-0"
        style={{ backgroundColor: color }}
      />
    );
  };

  const cursorClass =
    activeTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'erase'
        ? 'cursor-crosshair'
        : 'cursor-default';

  return (
    <div className="flex-1 min-h-0 flex relative bg-[#0B0E14] overflow-hidden">
      {/* Left Node Palette Sidebar */}
      <ToneMixerPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        layers={project.layers}
        customEffects={customEffects}
        onSpawnNode={handleSpawnFromPalette}
      />

      {/* Center Workspace Container (Canvas + Sibling Overlays/Toolbar) */}
      <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
        {/* Interactive Node Graph Canvas */}
        <div
          ref={canvasRef}
          onWheel={handleCanvasWheel}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={handleCanvasDrop}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className={`absolute inset-0 touch-canvas ${cursorClass}`}
          style={{
            backgroundImage: snapToGrid
              ? 'radial-gradient(circle, rgba(56, 189, 248, 0.34) 1.25px, transparent 1.25px)'
              : 'radial-gradient(circle, rgba(148, 163, 184, 0.16) 1px, transparent 1px)',
            backgroundSize: `${GRID_SIZE * zoom}px ${GRID_SIZE * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
        >
          {/* World Transform Layer */}
          <div
            className="absolute inset-0 origin-top-left pointer-events-none"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            {/* SVG Patch Cables Layer */}
            <svg
              className="overflow-visible absolute top-0 left-0 w-px h-px pointer-events-none"
              aria-label="Audio routing cables"
            >
              {graph.edges.map((edge) => {
                const fromNode = nodeMap.get(edge.fromNodeId);
                const toNode = nodeMap.get(edge.toNodeId);
                if (!fromNode || !toNode) return null;

                const x1 = fromNode.x + NODE_WIDTH;
                const y1 = fromNode.y + NODE_HEIGHT / 2;
                const x2 = toNode.x;
                const y2 = toNode.y + NODE_HEIGHT / 2;
                const d = buildCablePath(x1, y1, x2, y2);
                const isSelected = selectedEdgeId === edge.id;
                const isActive = fromNode.enabled && toNode.enabled;
                const strokeColor = isSelected
                  ? '#F59E0B'
                  : activeTool === 'erase'
                    ? '#FB7185'
                    : isActive
                      ? '#38BDF8'
                      : '#475569';

                return (
                  <g key={edge.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={28}
                      style={{ pointerEvents: activeTool === 'pan' ? 'none' : 'stroke' }}
                      className={activeTool === 'erase' ? 'cursor-crosshair' : 'cursor-pointer'}
                      onPointerDown={(e) => handleEdgePointerDown(e, edge)}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 3.5 : 2.5}
                      strokeDasharray={isActive ? undefined : '6 4'}
                      strokeLinecap="round"
                      className="pointer-events-none transition-colors"
                    />
                  </g>
                );
              })}

              {pendingWire && (
                <path
                  d={buildCablePath(
                    pendingWire.startX,
                    pendingWire.startY,
                    pendingWire.currX,
                    pendingWire.currY,
                  )}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth={2.5}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                  className="pointer-events-none"
                />
              )}
            </svg>

            {/* Nodes Layer */}
            {graph.nodes.map((node) => {
              const accent = getNodeAccent(node);
              const isSelected = selectedNodeIds.has(node.id);
              const hasInput = node.type !== 'layerSource' && node.type !== 'oscillator';
              const hasOutput = node.type !== 'master';
              const canAcceptWire =
                Boolean(activeWireSourceId) &&
                activeWireSourceId !== node.id &&
                hasInput &&
                !graph.edges.some(
                  (e) => e.fromNodeId === activeWireSourceId && e.toNodeId === node.id,
                ) &&
                !wouldCreateCycle(graph.edges, activeWireSourceId!, node.id);

              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setSelectedNodeIds(new Set([node.id]));
                    setSelectedEdgeId(null);
                    setInspectorOpen(true);
                  }}
                  style={{
                    transform: `translate(${node.x}px, ${node.y}px)`,
                    width: NODE_WIDTH,
                    height: NODE_HEIGHT,
                    borderColor: isSelected
                      ? '#F59E0B'
                      : canAcceptWire
                        ? '#38BDF8'
                        : activeTool === 'erase' && node.type !== 'master'
                          ? 'rgba(251, 113, 133, 0.35)'
                          : 'rgba(255,255,255,0.12)',
                  }}
                  className={`pointer-events-auto absolute top-0 left-0 rounded-xl bg-[#131722]/95 border transition-shadow select-none ${
                    isSelected
                      ? 'shadow-[0_0_0_2px_rgba(245,158,11,0.35),0_12px_28px_rgba(0,0,0,0.55)]'
                      : 'shadow-[0_8px_22px_rgba(0,0,0,0.45)]'
                  } ${!node.enabled ? 'opacity-60' : ''}`}
                >
                  {/* Top Accent Strip */}
                  <div
                    className="h-1.5 rounded-t-[11px]"
                    style={{ backgroundColor: accent }}
                  />

                  {/* Card Body */}
                  <div className="px-3 py-2 flex flex-col justify-between h-[calc(100%-6px)]">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex items-center gap-1.5 min-w-0"
                        style={{ color: accent }}
                      >
                        {renderNodeTypeIcon(node, accent)}
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {node.label}
                        </span>
                      </div>
                    </div>

                    <div className="text-[11px] font-mono-tabular text-slate-400 truncate">
                      {getNodeSubtitle(node)}
                    </div>
                  </div>

                  {/* Input Port (Left) */}
                  {hasInput && (
                    <button
                      type="button"
                      aria-label={`Input port for ${node.label}`}
                      onPointerDown={(e) => handleInputPortPointerDown(e, node)}
                      className={`absolute -left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center cursor-crosshair transition-transform ${
                        canAcceptWire ? 'scale-125' : 'hover:scale-115'
                      }`}
                    >
                      <span
                        className={`w-3 h-3 rounded-full border-2 ${
                          canAcceptWire
                            ? 'bg-sky-400 border-slate-950'
                            : 'bg-[#0B0E14] border-sky-400'
                        }`}
                      />
                    </button>
                  )}

                  {/* Output Port (Right) */}
                  {hasOutput && (
                    <button
                      type="button"
                      aria-label={`Output port for ${node.label}`}
                      onPointerDown={(e) => handleOutputPortPointerDown(e, node)}
                      className={`absolute -right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center cursor-crosshair transition-transform ${
                        wiringSourceNodeId === node.id ? 'scale-125' : 'hover:scale-115'
                      }`}
                    >
                      <span
                        className={`w-3 h-3 rounded-full border-2 ${
                          wiringSourceNodeId === node.id
                            ? 'bg-amber-400 border-slate-950'
                            : 'bg-[#0B0E14] border-amber-400'
                        }`}
                      />
                    </button>
                  )}
                </div>
              );
            })}

            {/* Marquee Selection Box */}
            {marquee && (
              <div
                className="absolute border border-amber-400 bg-amber-400/10 pointer-events-none rounded-sm"
                style={{
                  left: Math.min(marquee.startX, marquee.currX),
                  top: Math.min(marquee.startY, marquee.currY),
                  width: Math.abs(marquee.currX - marquee.startX),
                  height: Math.abs(marquee.currY - marquee.startY),
                }}
              />
            )}
          </div>
        </div>

        {/* Top Floating Sidebar Toggles & Quick Save (Sibling outside canvasRef!) */}
        <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-2">
            {!paletteOpen && (
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="h-9 px-3 rounded-xl bg-[#131722]/95 backdrop-blur-md border border-white/[0.1] text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <SvgMixerView className="w-4 h-4 text-amber-400" />
                <span>Nodes</span>
              </button>
            )}
            {wiringSourceNodeId && (
              <div className="h-9 px-3 rounded-xl bg-sky-500/20 border border-sky-400/40 text-xs font-medium text-sky-200 flex items-center gap-2">
                <span>Tap an input port to connect</span>
                <button
                  type="button"
                  onClick={() => setWiringSourceNodeId(null)}
                  className="text-sky-100 underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-2">

            <button
              type="button"
              onClick={() => {
                setPan({ x: 32, y: 24 });
                setZoom(1);
              }}
              title="Reset Pan & Zoom"
              className="h-9 px-2.5 rounded-xl bg-[#131722]/95 backdrop-blur-md border border-white/[0.1] text-xs font-mono-tabular text-slate-300 hover:text-white shadow-lg cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>

            {!inspectorOpen && (
              <button
                type="button"
                onClick={() => setInspectorOpen(true)}
                className="h-9 px-3 rounded-xl bg-[#131722]/95 backdrop-blur-md border border-white/[0.1] text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <SvgInspector className="w-4 h-4 text-sky-400" />
                <span>Inspector</span>
              </button>
            )}
          </div>
        </div>

        {/* Bottom Center Floating Toolbar (Sibling outside canvasRef!) */}
        <ToneMixerToolbar
          activeTool={activeTool}
          onChangeTool={(tool) => {
            setActiveTool(tool);
            if (tool !== 'select') setWiringSourceNodeId(null);
          }}
          selectSubMode={selectSubMode}
          onChangeSelectSubMode={setSelectSubMode}
          snapToGrid={snapToGrid}
          onToggleSnapToGrid={() => setSnapToGrid((v) => !v)}
          onSelectAll={handleSelectAll}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onCopy={handleCopy}
          onPaste={handlePaste}
          hasSelection={selectedNodeIds.size > 0 || selectedEdgeId !== null}
          hasClipboard={clipboard !== null && clipboard.nodes.length > 0}
          onDeleteSelected={handleDeleteSelected}
          onUndo={onUndo}
          onRedo={onRedo}
          canUndo={canUndo}
          canRedo={canRedo}
        />
      </div>

      {/* Right Inspector Sidebar */}
      <ToneMixerInspector
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        nodes={graph.nodes}
        edges={graph.edges}
        layers={project.layers}
        customEffects={customEffects}
        selectedNodeIds={selectedNodeIds}
        selectedEdgeId={selectedEdgeId}
        onUpdateNode={handleUpdateNode}
        onDeleteNode={handleDeleteNode}
        onUpdateLayer={onUpdateLayer}
        onAddEdge={handleAddEdge}
        onDeleteEdge={handleDeleteEdge}
        onAuditionLayer={onAuditionLayer}
        onPreviewMix={handlePreviewMix}
        onApplyCustomEffectToLayer={onApplyCustomEffectToLayer}
        onLoadCustomEffectToGraph={handleLoadCustomEffectToGraph}
        onDeleteCustomEffect={onDeleteCustomEffect}
        onResetGraph={handleResetGraph}
        onClearEffectCanvas={handleClearEffectCanvas}
      />
    </div>
  );
};
