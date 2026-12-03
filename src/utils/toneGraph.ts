import { getEffectDefinition } from '../constants/audioCatalog';
import type {
  CustomToneEffect,
  EffectId,
  EffectParamValues,
  Layer,
  ToneGraph,
  ToneGraphEdge,
  ToneGraphNode,
} from '../types/music';
import { makeId } from './projectStorage';

export function getDefaultEffectParams(effectId: EffectId): EffectParamValues {
  const def = getEffectDefinition(effectId);
  const out: EffectParamValues = {};
  for (const p of def.params) {
    out[p.key] = p.defaultValue;
  }
  return out;
}

export function buildDefaultToneGraph(layers: Layer[]): ToneGraph {
  const nodes: ToneGraphNode[] = [];
  const edges: ToneGraphEdge[] = [];

  const masterId = 'node_master';
  const masterY = Math.max(140, 80 + ((layers.length - 1) * 145) / 2);

  nodes.push({
    id: masterId,
    type: 'master',
    label: 'Master Output',
    x: 680,
    y: masterY,
    enabled: true,
  });

  layers.forEach((layer, idx) => {
    const y = 80 + idx * 145;
    const srcId = `node_src_${layer.id}`;
    nodes.push({
      id: srcId,
      type: 'layerSource',
      label: layer.name,
      x: 70,
      y,
      enabled: true,
      layerId: layer.id,
    });

    if (layer.effectId !== 'none' && layer.effectId !== 'custom') {
      const fxId = `node_fx_${layer.id}`;
      nodes.push({
        id: fxId,
        type: 'effect',
        label: getEffectDefinition(layer.effectId).name,
        x: 370,
        y,
        enabled: layer.effectEnabled,
        effectId: layer.effectId,
        effectParams: {
          ...getDefaultEffectParams(layer.effectId),
          ...(layer.effectParams[layer.effectId] ?? {}),
        },
      });
      edges.push({ id: makeId('edge'), fromNodeId: srcId, toNodeId: fxId });
      edges.push({ id: makeId('edge'), fromNodeId: fxId, toNodeId: masterId });
    } else {
      const gainId = `node_gain_${layer.id}`;
      nodes.push({
        id: gainId,
        type: 'gain',
        label: `${layer.name} Bus`,
        x: 370,
        y,
        enabled: true,
        gain: 1,
        pan: 0,
      });
      edges.push({ id: makeId('edge'), fromNodeId: srcId, toNodeId: gainId });
      edges.push({ id: makeId('edge'), fromNodeId: gainId, toNodeId: masterId });
    }
  });

  return { nodes, edges };
}

export function syncToneGraphWithLayers(
  graph: ToneGraph | undefined,
  layers: Layer[],
): ToneGraph {
  if (!graph || graph.nodes.length === 0) {
    return buildDefaultToneGraph(layers);
  }

  let nodes = [...graph.nodes];
  let edges = [...graph.edges];

  // Ensure Master node exists
  if (!nodes.some((n) => n.type === 'master')) {
    nodes.push({
      id: 'node_master',
      type: 'master',
      label: 'Master Output',
      x: 680,
      y: 180,
      enabled: true,
    });
  }

  const layerMap = new Map(layers.map((l) => [l.id, l]));

  // Remove orphaned layerSource nodes whose layers no longer exist in the project
  const removedNodeIds = new Set<string>();
  nodes = nodes.filter((n) => {
    if (n.type === 'layerSource' && n.layerId && !layerMap.has(n.layerId)) {
      removedNodeIds.add(n.id);
      return false;
    }
    return true;
  });

  if (removedNodeIds.size > 0) {
    edges = edges.filter(
      (e) => !removedNodeIds.has(e.fromNodeId) && !removedNodeIds.has(e.toNodeId),
    );
  }

  // Update labels of existing layerSource nodes if layer was renamed
  nodes = nodes.map((n) => {
    if (n.type === 'layerSource' && n.layerId) {
      const layer = layerMap.get(n.layerId);
      if (layer && n.label !== layer.name) {
        return { ...n, label: layer.name };
      }
    }
    return n;
  });

  return { nodes, edges };
}

export function appendLayerToToneGraph(
  graph: ToneGraph | undefined,
  layer: Layer,
  index: number,
  allLayers: Layer[],
): ToneGraph {
  const base = syncToneGraphWithLayers(graph, allLayers);
  if (base.nodes.some((n) => n.type === 'layerSource' && n.layerId === layer.id)) {
    return base;
  }
  const masterNode = base.nodes.find((n) => n.type === 'master');
  const srcId = `node_src_${layer.id}`;
  const y = 80 + index * 145;
  const newNode: ToneGraphNode = {
    id: srcId,
    type: 'layerSource',
    label: layer.name,
    x: 70,
    y,
    enabled: true,
    layerId: layer.id,
  };
  const newEdges = masterNode
    ? [...base.edges, { id: makeId('edge'), fromNodeId: srcId, toNodeId: masterNode.id }]
    : base.edges;
  return {
    nodes: [...base.nodes, newNode],
    edges: newEdges,
  };
}

export function extractCustomEffectFromGraph(
  graph: ToneGraph,
  name: string,
  selectedNodeIds?: Set<string>,
): CustomToneEffect | null {
  const useSelection = Boolean(selectedNodeIds && selectedNodeIds.size > 0);
  const candidateNodes = graph.nodes.filter((n) => {
    if (n.type === 'layerSource' || n.type === 'master') return false;
    if (useSelection && !selectedNodeIds!.has(n.id)) return false;
    return true;
  });

  if (candidateNodes.length === 0) return null;

  const candidateIds = new Set(candidateNodes.map((n) => n.id));
  const idMap = new Map<string, string>();
  const clonedNodes: ToneGraphNode[] = candidateNodes.map((n) => {
    const nextId = makeId('cfxnode');
    idMap.set(n.id, nextId);
    return {
      ...(JSON.parse(JSON.stringify(n)) as ToneGraphNode),
      id: nextId,
    };
  });

  const internalEdges: ToneGraphEdge[] = graph.edges
    .filter((e) => candidateIds.has(e.fromNodeId) && candidateIds.has(e.toNodeId))
    .map((e) => ({
      id: makeId('cfxedge'),
      fromNodeId: idMap.get(e.fromNodeId)!,
      toNodeId: idMap.get(e.toNodeId)!,
    }));

  const internalIncomingCount = new Map<string, number>();
  const internalOutgoingCount = new Map<string, number>();
  for (const e of internalEdges) {
    internalOutgoingCount.set(
      e.fromNodeId,
      (internalOutgoingCount.get(e.fromNodeId) ?? 0) + 1,
    );
    internalIncomingCount.set(
      e.toNodeId,
      (internalIncomingCount.get(e.toNodeId) ?? 0) + 1,
    );
  }

  const inputSet = new Set<string>();
  const outputSet = new Set<string>();

  for (const e of graph.edges) {
    if (!candidateIds.has(e.fromNodeId) && candidateIds.has(e.toNodeId)) {
      const targetOriginal = candidateNodes.find((n) => n.id === e.toNodeId);
      if (targetOriginal && targetOriginal.type !== 'oscillator') {
        inputSet.add(idMap.get(e.toNodeId)!);
      }
    }
    if (candidateIds.has(e.fromNodeId) && !candidateIds.has(e.toNodeId)) {
      outputSet.add(idMap.get(e.fromNodeId)!);
    }
  }

  // Fallback for disconnected/root/sink nodes
  if (inputSet.size === 0) {
    for (const cn of clonedNodes) {
      if (cn.type !== 'oscillator' && (internalIncomingCount.get(cn.id) ?? 0) === 0) {
        inputSet.add(cn.id);
      }
    }
  }
  if (outputSet.size === 0) {
    for (const cn of clonedNodes) {
      if ((internalOutgoingCount.get(cn.id) ?? 0) === 0) {
        outputSet.add(cn.id);
      }
    }
  }

  const summaryLabels = clonedNodes.map((n) => n.label).slice(0, 4).join(' + ');
  const description =
    clonedNodes.length > 4
      ? `${summaryLabels} (+${clonedNodes.length - 4} more)`
      : summaryLabels;

  return {
    id: makeId('cfx'),
    name: name.trim() || 'Custom Tone Effect',
    description,
    nodes: clonedNodes,
    edges: internalEdges,
    inputNodeIds: Array.from(inputSet),
    outputNodeIds: Array.from(outputSet),
    createdAt: Date.now(),
  };
}

export function customEffectToToneGraph(
  customFx: CustomToneEffect,
  layers: Layer[],
): ToneGraph {
  const firstLayer = layers[0];
  const srcId = firstLayer ? `node_src_${firstLayer.id}` : 'node_src_preview';
  const masterId = 'node_master';

  const clonedNodes: ToneGraphNode[] = customFx.nodes.map((n) => ({
    ...(JSON.parse(JSON.stringify(n)) as ToneGraphNode),
  }));

  const minX = clonedNodes.reduce((acc, n) => Math.min(acc, n.x), Infinity);
  const maxX = clonedNodes.reduce((acc, n) => Math.max(acc, n.x), -Infinity);
  const avgY =
    clonedNodes.reduce((acc, n) => acc + n.y, 0) / Math.max(1, clonedNodes.length);

  const nodes: ToneGraphNode[] = [];
  if (firstLayer) {
    nodes.push({
      id: srcId,
      type: 'layerSource',
      label: firstLayer.name,
      x: Number.isFinite(minX) ? Math.min(70, minX - 260) : 70,
      y: Number.isFinite(avgY) ? avgY : 160,
      enabled: true,
      layerId: firstLayer.id,
    });
  }

  nodes.push(...clonedNodes);

  nodes.push({
    id: masterId,
    type: 'master',
    label: 'Master Output',
    x: Number.isFinite(maxX) ? Math.max(680, maxX + 280) : 680,
    y: Number.isFinite(avgY) ? avgY : 160,
    enabled: true,
  });

  const edges: ToneGraphEdge[] = customFx.edges.map((e) => ({ ...e }));
  if (firstLayer) {
    for (const inId of customFx.inputNodeIds) {
      edges.push({ id: makeId('edge'), fromNodeId: srcId, toNodeId: inId });
    }
  }
  for (const outId of customFx.outputNodeIds) {
    edges.push({ id: makeId('edge'), fromNodeId: outId, toNodeId: masterId });
  }

  return { nodes, edges };
}

export function wouldCreateCycle(
  edges: ToneGraphEdge[],
  fromNodeId: string,
  toNodeId: string,
): boolean {
  if (fromNodeId === toNodeId) return true;
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.fromNodeId) ?? [];
    list.push(e.toNodeId);
    adj.set(e.fromNodeId, list);
  }

  const visited = new Set<string>();
  const stack = [toNodeId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (curr === fromNodeId) return true;
    if (visited.has(curr)) continue;
    visited.add(curr);
    const nexts = adj.get(curr);
    if (nexts) {
      for (const n of nexts) stack.push(n);
    }
  }
  return false;
}

export function distanceToCubicBezier(
  px: number,
  py: number,
  x1: number,
  y1: number,
  cx1: number,
  cy1: number,
  cx2: number,
  cy2: number,
  x2: number,
  y2: number,
  steps = 20,
): number {
  let minDist = Infinity;
  let prevX = x1;
  let prevY = y1;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x =
      mt * mt * mt * x1 +
      3 * mt * mt * t * cx1 +
      3 * mt * t * t * cx2 +
      t * t * t * x2;
    const y =
      mt * mt * mt * y1 +
      3 * mt * mt * t * cy1 +
      3 * mt * t * t * cy2 +
      t * t * t * y2;

    const dx = x - prevX;
    const dy = y - prevY;
    const lenSq = dx * dx + dy * dy;
    let proj = 0;
    if (lenSq > 0.0001) {
      proj = Math.max(0, Math.min(1, ((px - prevX) * dx + (py - prevY) * dy) / lenSq));
    }
    const closestX = prevX + proj * dx;
    const closestY = prevY + proj * dy;
    const dist = Math.hypot(px - closestX, py - closestY);
    if (dist < minDist) minDist = dist;

    prevX = x;
    prevY = y;
  }

  return minDist;
}
