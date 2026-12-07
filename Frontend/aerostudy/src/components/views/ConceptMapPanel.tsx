import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  ArrowRight,
  MessageSquare,
  Plus,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Search,
  Network,
  Focus,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import type { ConceptNode } from '../../data/mockStudyData';

interface GraphEdge {
  id: string;
  source: string;
  target: string;
}

interface SimNode {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  degree: number;
  pinned?: boolean;
}

type PointerInteraction =
  | {
      type: 'node';
      id: string;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    }
  | {
      type: 'pan';
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
    };

const CANVAS_W = 760;
const CANVAS_H = 440;

/** Crisp short title underneath each node (no boxes, no clutter). */
function toShortLabel(raw: string): string {
  const cleaned = raw
    .replace(/^note:\s*/i, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim();
  if (cleaned.length <= 18) return cleaned;
  const words = cleaned.split(/\s+/);
  let out = '';
  for (const w of words) {
    const candidate = out ? `${out} ${w}` : w;
    if (candidate.length > 18) break;
    out = candidate;
  }
  if (!out) return `${cleaned.slice(0, 16)}…`;
  return out.length < cleaned.length ? `${out}…` : out;
}

/** Build clean undirected direct edges from real node links (no noisy fake spiderweb). */
function buildDirectGraph(nodes: ConceptNode[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edgeMap = new Map<string, GraphEdge>();

  const addEdge = (a: string, b: string) => {
    if (a === b || !byId.has(a) || !byId.has(b)) return;
    const key = a < b ? `${a}__${b}` : `${b}__${a}`;
    if (!edgeMap.has(key)) {
      edgeMap.set(key, { id: key, source: a < b ? a : b, target: a < b ? b : a });
    }
  };

  // 1. Direct backend edges
  for (const n of nodes) {
    for (const targetId of n.linkedTo || []) {
      addEdge(n.id, targetId);
    }
  }

  // Build adjacency map
  const adj = new Map<string, Set<string>>();
  for (const n of nodes) adj.set(n.id, new Set());
  for (const e of edgeMap.values()) {
    adj.get(e.source)?.add(e.target);
    adj.get(e.target)?.add(e.source);
  }

  // 2. Only for completely disconnected nodes (0 direct edges), attach cleanly to the single best title-matching hub
  if (nodes.length >= 2) {
    const primaryHub = [...nodes].sort(
      (a, b) => (adj.get(b.id)?.size ?? 0) - (adj.get(a.id)?.size ?? 0)
    )[0];

    for (const n of nodes) {
      if ((adj.get(n.id)?.size ?? 0) > 0 || n.id === primaryHub.id) continue;
      const words = n.label
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4);
      const match =
        nodes.find(
          (other) =>
            other.id !== n.id &&
            words.some(
              (w) =>
                other.label.toLowerCase().includes(w) ||
                (other.summary || '').toLowerCase().includes(w)
            )
        ) ?? primaryHub;
      addEdge(n.id, match.id);
      adj.get(n.id)?.add(match.id);
      adj.get(match.id)?.add(n.id);
    }
  }

  return {
    edges: Array.from(edgeMap.values()),
    adj,
  };
}

/** Rigid spring-repulsion relaxation step. */
function relaxStep(
  simNodes: SimNode[],
  edges: GraphEdge[],
  opts: { useCenterGravity: boolean; alpha: number; draggedId: string | null }
) {
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;
  const byId = new Map(simNodes.map((n) => [n.id, n]));

  // Gentle centering only during initial layout (never pulls user-moved web back to center!)
  if (opts.useCenterGravity) {
    for (const n of simNodes) {
      if (n.id === opts.draggedId || n.pinned) continue;
      n.vx += (cx - n.x) * 0.016 * opts.alpha;
      n.vy += (cy - n.y) * 0.016 * opts.alpha;
    }
  }

  // Pairwise repulsion so dots and short labels stay clean & non-overlapping
  const repulsion = 9600;
  for (let i = 0; i < simNodes.length; i++) {
    for (let j = i + 1; j < simNodes.length; j++) {
      const a = simNodes[i];
      const b = simNodes[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let distSq = dx * dx + dy * dy;
      if (distSq < 25) {
        dx = (i % 2 ? 1 : -1) * 6;
        dy = (j % 2 ? 1 : -1) * 6;
        distSq = 72;
      }
      const dist = Math.sqrt(distSq);
      const minSep = a.radius + b.radius + 84;
      const push = (repulsion / distSq) * opts.alpha + (dist < minSep ? (minSep - dist) * 0.18 : 0);
      const ux = dx / dist;
      const uy = dy / dist;
      if (a.id !== opts.draggedId && !a.pinned) {
        a.vx -= ux * push;
        a.vy -= uy * push;
      }
      if (b.id !== opts.draggedId && !b.pinned) {
        b.vx += ux * push;
        b.vy += uy * push;
      }
    }
  }

  // Stiff link springs — gives a rigid, structured web that drags smoothly together
  const idealLen = 128;
  const stiffness = 0.095;
  for (const e of edges) {
    const a = byId.get(e.source);
    const b = byId.get(e.target);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const pull = (dist - idealLen) * stiffness * opts.alpha;
    const ux = dx / dist;
    const uy = dy / dist;
    if (a.id !== opts.draggedId && !a.pinned) {
      a.vx += ux * pull;
      a.vy += uy * pull;
    }
    if (b.id !== opts.draggedId && !b.pinned) {
      b.vx -= ux * pull;
      b.vy -= uy * pull;
    }
  }

  // Strong damping -> crisp rigid settle (no jelly bounce)
  const damping = 0.72;
  let totalMotion = 0;
  for (const n of simNodes) {
    if (n.id === opts.draggedId || n.pinned) {
      n.vx = 0;
      n.vy = 0;
      continue;
    }
    n.vx *= damping;
    n.vy *= damping;
    const speed = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
    if (speed > 16) {
      n.vx = (n.vx / speed) * 16;
      n.vy = (n.vy / speed) * 16;
    }
    n.x += n.vx;
    n.y += n.vy;
    totalMotion += Math.abs(n.vx) + Math.abs(n.vy);
  }
  return totalMotion;
}

export const ConceptMapPanel: React.FC = () => {
  const {
    activeTheme,
    activeCourse,
    setCourseTab,
    sendMessage,
    playClick,
    reducedMotion,
  } = useStudy();

  const nodes = activeCourse ? activeCourse.graphNodes ?? activeCourse.conceptNodes : [];
  const [selectedId, setSelectedId] = useState<string>(nodes[0]?.id ?? '');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [localOnly, setLocalOnly] = useState(false);

  // Camera pan & zoom — user can freely move the rigid web from middle to any corner!
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const simNodesRef = useRef<SimNode[]>([]);
  const [, setRenderTick] = useState(0);
  const interactionRef = useRef<PointerInteraction | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const inspectorRef = useRef<HTMLElement | null>(null);

  const tc = getThemeClasses(activeTheme);
  const { edges, adj } = useMemo(() => buildDirectGraph(nodes), [nodes]);

  const nodeSignature = useMemo(
    () => `${activeCourse?.id || ''}:${nodes.map((n) => `${n.id}:${n.linkedTo.length}`).join('|')}`,
    [activeCourse?.id, nodes]
  );

  // Keep selectedId valid when switching courses
  useEffect(() => {
    const firstId = nodes[0]?.id ?? '';
    setSelectedId((prev) => (nodes.some((n) => n.id === prev) ? prev : firstId));
  }, [activeCourse?.id, nodes]);

  // Compute crisp, rigid initial constellation layout synchronously (no wobble!)
  useEffect(() => {
    if (nodes.length === 0) {
      simNodesRef.current = [];
      return;
    }

    const cx = CANVAS_W / 2;
    const cy = CANVAS_H / 2;

    const initialized: SimNode[] = nodes.map((n, idx) => {
      const deg = adj.get(n.id)?.size ?? 0;
      const radius = Math.min(12.5, Math.max(7, 6.8 + deg * 1.1));
      const angle = idx * 2.3999632297;
      const dist = 48 + Math.sqrt(idx + 1) * 38;
      return {
        id: n.id,
        x: cx + Math.cos(angle) * Math.min(dist, CANVAS_W * 0.36),
        y: cy + Math.sin(angle) * Math.min(dist, CANVAS_H * 0.36),
        vx: 0,
        vy: 0,
        radius,
        degree: deg,
        pinned: false,
      };
    });

    // Pre-settle into a clean rigid structure immediately
    for (let i = 0; i < 160; i++) {
      relaxStep(initialized, edges, {
        useCenterGravity: true,
        alpha: Math.max(0.18, 1 - i / 170),
        draggedId: null,
      });
    }
    // Center the settled bounding box cleanly in the viewport
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of initialized) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    const shiftX = cx - (minX + maxX) / 2;
    const shiftY = cy - (minY + maxY) / 2;
    for (const s of initialized) {
      s.x += shiftX;
      s.y += shiftY;
      s.vx = 0;
      s.vy = 0;
    }

    simNodesRef.current = initialized;
    setPan({ x: 0, y: 0 });
    setZoom(1);
    setRenderTick((t) => t + 1);
  }, [adj, edges, nodeSignature, nodes]);

  const selectNode = useCallback(
    (id: string, centerCamera = false) => {
      playClick('pop');
      setSelectedId(id);
      if (centerCamera) {
        const sim = simNodesRef.current.find((s) => s.id === id);
        if (sim) {
          setPan({ x: (CANVAS_W / 2 - sim.x) * zoom, y: (CANVAS_H / 2 - sim.y) * zoom });
        }
      }
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.setTimeout(() => {
          inspectorRef.current?.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'nearest',
          });
        }, 40);
      }
    },
    [playClick, reducedMotion, zoom]
  );

  const resetCamera = useCallback(() => {
    playClick('click');
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [playClick]);

  // Convert client pointer -> graph SVG coordinates (accounting for pan & zoom)
  const clientToGraph = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return { x: CANVAS_W / 2, y: CANVAS_H / 2 };
      const rect = svg.getBoundingClientRect();
      const sx = ((clientX - rect.left) / rect.width) * CANVAS_W;
      const sy = ((clientY - rect.top) / rect.height) * CANVAS_H;
      const cx = CANVAS_W / 2;
      const cy = CANVAS_H / 2;
      return {
        x: (sx - cx - pan.x) / zoom + cx,
        y: (sy - cy - pan.y) / zoom + cy,
      };
    },
    [pan.x, pan.y, zoom]
  );

  // Unified pointer handlers — guarantees clicks ALWAYS select and drags ALWAYS move cleanly!
  const handleNodePointerDown = (nodeId: string, e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    interactionRef.current = {
      type: 'node',
      id: nodeId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
    };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-graph-node="true"]')) return;
    interactionRef.current = {
      type: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const inter = interactionRef.current;
    if (!inter) return;

    if (inter.type === 'node') {
      const distMoved = Math.hypot(e.clientX - inter.startClientX, e.clientY - inter.startClientY);
      if (!inter.moved && distMoved < 5) return;
      inter.moved = true;

      const pt = clientToGraph(e.clientX, e.clientY);
      const dragged = simNodesRef.current.find((n) => n.id === inter.id);
      if (dragged) {
        const dx = pt.x - dragged.x;
        const dy = pt.y - dragged.y;
        dragged.x = pt.x;
        dragged.y = pt.y;
        dragged.pinned = true;

        // Rigid-web tug: move directly linked unpinned neighbors gently with the dragged node, then relax stiffly without center-gravity!
        const directNeighbors = adj.get(inter.id);
        if (directNeighbors) {
          for (const nbId of directNeighbors) {
            const nb = simNodesRef.current.find((n) => n.id === nbId);
            if (nb && !nb.pinned) {
              nb.x += dx * 0.28;
              nb.y += dy * 0.28;
            }
          }
        }
        for (let k = 0; k < 4; k++) {
          relaxStep(simNodesRef.current, edges, {
            useCenterGravity: false,
            alpha: 0.45,
            draggedId: inter.id,
          });
        }
        setRenderTick((t) => (t + 1) % 100000);
      }
      return;
    }

    if (inter.type === 'pan' && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const dx = ((e.clientX - inter.startClientX) / rect.width) * CANVAS_W;
      const dy = ((e.clientY - inter.startClientY) / rect.height) * CANVAS_H;
      setPan({ x: inter.origX + dx, y: inter.origY + dy });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const inter = interactionRef.current;
    interactionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!inter) return;

    if (inter.type === 'node') {
      if (!inter.moved) {
        // Pure click -> always switch selection to the clicked node!
        selectNode(inter.id, false);
      } else {
        // Released after dragging -> also select it and let neighbors settle crisply right where placed
        setSelectedId(inter.id);
        for (let k = 0; k < 12; k++) {
          relaxStep(simNodesRef.current, edges, {
            useCenterGravity: false,
            alpha: 0.35,
            draggedId: inter.id,
          });
        }
        setRenderTick((t) => (t + 1) % 100000);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    setZoom((z) => Math.max(0.55, Math.min(2.2, Number((z * factor).toFixed(2)))));
  };

  if (!activeCourse) return null;

  // A0 Empty state when a brand-new notebook has 0 concepts/notes yet
  if (nodes.length === 0) {
    return (
      <div
        data-tour="graph-workspace"
        className={`${tc.card} max-w-xl mx-auto p-8 text-center space-y-4`}
      >
        <h3 className={`${tc.heading} text-2xl`}>Your Knowledge Graph is ready to grow</h3>
        <p className={`text-sm sm:text-base ${tc.muted} leading-relaxed`}>
          Save a note or ask Study Chat about <strong>{activeCourse.title}</strong> to create your first
          connected concept nodes.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setCourseTab('bookmarks')}
            className={`${tc.btnGreen} hit-target px-4 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer`}
          >
            <Plus size={15} aria-hidden="true" />
            Save a note to start your graph
          </button>
          <button
            type="button"
            onClick={() => setCourseTab('chat')}
            className={`${tc.btnSecondary} hit-target px-4 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer`}
          >
            <MessageSquare size={15} aria-hidden="true" />
            Ask Study Chat
          </button>
        </div>
      </div>
    );
  }

  const activeNode = nodes.find((n) => n.id === selectedId) ?? nodes[0];
  const focusId = hoveredId ?? activeNode?.id ?? null;
  const focusNeighbors = focusId ? adj.get(focusId) ?? new Set<string>() : new Set<string>();
  const selectedNeighbors = activeNode ? adj.get(activeNode.id) ?? new Set<string>() : new Set<string>();

  // ONLY directly connected concepts!
  const directConnectedNodes = nodes.filter(
    (n) => activeNode && n.id !== activeNode.id && selectedNeighbors.has(n.id)
  );

  // Search filter
  const q = searchQuery.trim().toLowerCase();
  const matchingSearchIds = q
    ? new Set(
        nodes
          .filter(
            (n) =>
              n.label.toLowerCase().includes(q) ||
              (n.summary || '').toLowerCase().includes(q)
          )
          .map((n) => n.id)
      )
    : null;

  // Local graph mode = ONLY selected node + its directly connected neighbors
  const visibleNodeIds = new Set(
    nodes
      .filter((n) => {
        if (!localOnly || !activeNode) return true;
        return n.id === activeNode.id || selectedNeighbors.has(n.id);
      })
      .map((n) => n.id)
  );

  const visibleEdgesCount = edges.filter(
    (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)
  ).length;

  const simById = new Map(simNodesRef.current.map((s) => [s.id, s]));
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;

  const accentDot = activeTheme === 'webcore' ? '#60a5fa' : '#38bdf8';
  const neighborDot = activeTheme === 'webcore' ? '#93c5fd' : '#7dd3fc';
  const idleDot = '#94a3b8';

  return (
    <div data-tour="graph-workspace" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      <div data-tour="graph-canvas" className={`${tc.card} p-4 sm:p-5 lg:col-span-8 xl:col-span-9 flex flex-col gap-3`}>
        {/* Clean Minimal Header (NO 4-color node-kind legend!) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={`${tc.heading} text-xl flex items-center gap-2`}>
              <Network size={18} aria-hidden="true" />
              Knowledge Graph · {activeCourse.code}
            </h3>
            <p className={`text-xs sm:text-sm ${tc.muted}`}>
              Click any node to see its details and connected concepts · Drag the web or any node freely
            </p>
          </div>
        </div>

        {/* Obsidian-style Compact Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[170px] max-w-xs">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 opacity-55 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Filter graph nodes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find a concept…"
              className={`${tc.input} w-full pl-8 pr-7 py-1.5 text-xs`}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear graph search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 opacity-65 hover:opacity-100 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={localOnly}
              onClick={() => {
                playClick('click');
                setLocalOnly((v) => !v);
              }}
              title="Show only the selected node and its direct connections"
              className={`${localOnly ? tc.btnPrimary : tc.btnSecondary} px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
            >
              <Focus size={13} aria-hidden="true" />
              <span>{localOnly ? 'Connected only' : 'Full graph'}</span>
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.18).toFixed(2))))}
              className={`${tc.btnSecondary} p-1.5 cursor-pointer`}
            >
              <ZoomOut size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.18).toFixed(2))))}
              className={`${tc.btnSecondary} p-1.5 cursor-pointer`}
            >
              <ZoomIn size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Recenter graph"
              title="Recenter web"
              onClick={resetCamera}
              className={`${tc.btnSecondary} p-1.5 cursor-pointer`}
            >
              <Maximize2 size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Obsidian Dark Graph Canvas */}
        <div
          className={`relative w-full flex-1 h-[400px] sm:h-[460px] lg:h-[calc(100vh-290px)] min-h-[420px] max-h-[760px] overflow-hidden select-none ${
            activeTheme === 'aero'
              ? 'rounded-2xl border border-[#4eb6e8]/55 shadow-inner'
              : 'rounded-lg border-2 border-[#1c2030]'
          }`}
          style={{
            background:
              activeTheme === 'aero'
                ? 'radial-gradient(circle at 50% 42%, #132c44 0%, #0b1b2c 68%, #081320 100%)'
                : 'radial-gradient(circle at 50% 42%, #1a233a 0%, #111726 70%, #0c101b 100%)',
          }}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onWheel={handleWheel}
            role="img"
            aria-label={`Interactive knowledge graph for ${activeCourse.title} with ${nodes.length} concepts`}
          >
            <defs>
              <pattern id="obsidian-dot-grid" width="26" height="26" patternUnits="userSpaceOnUse">
                <circle cx="1.5" cy="1.5" r="0.9" fill="rgba(148, 197, 255, 0.14)" />
              </pattern>
              <filter id="obsidian-node-glow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <rect width={CANVAS_W} height={CANVAS_H} fill="url(#obsidian-dot-grid)" />

            <g
              transform={`translate(${cx + pan.x}, ${cy + pan.y}) scale(${zoom}) translate(${-cx}, ${-cy})`}
            >
              {/* Direct connecting edges */}
              {edges.map((edge) => {
                if (!visibleNodeIds.has(edge.source) || !visibleNodeIds.has(edge.target)) return null;
                const a = simById.get(edge.source);
                const b = simById.get(edge.target);
                if (!a || !b) return null;

                const isDirectFocus = focusId === edge.source || focusId === edge.target;
                const isSearchMuted =
                  matchingSearchIds &&
                  !matchingSearchIds.has(edge.source) &&
                  !matchingSearchIds.has(edge.target);

                const opacity = isSearchMuted
                  ? 0.08
                  : isDirectFocus
                  ? 0.92
                  : focusId
                  ? 0.16
                  : 0.35;

                return (
                  <line
                    key={edge.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={isDirectFocus ? '#7dd3fc' : '#64748b'}
                    strokeOpacity={opacity}
                    strokeWidth={isDirectFocus ? 2 / Math.sqrt(zoom) : 1.1 / Math.sqrt(zoom)}
                  />
                );
              })}

              {/* Uniform Clean Obsidian Concept Nodes + Short Floating Titles */}
              {nodes.map((node) => {
                if (!visibleNodeIds.has(node.id)) return null;
                const sim = simById.get(node.id);
                if (!sim) return null;

                const isSelected = activeNode?.id === node.id;
                const isHovered = hoveredId === node.id;
                const isKeyboardFocused = focusedId === node.id;
                const isNeighbor = focusNeighbors.has(node.id);
                const isSearchMatch = !matchingSearchIds || matchingSearchIds.has(node.id);

                const nodeOpacity = !isSearchMatch
                  ? 0.14
                  : isSelected || isHovered
                  ? 1
                  : isNeighbor
                  ? 0.95
                  : 0.28;

                const labelOpacity = !isSearchMatch
                  ? 0.1
                  : isSelected || isHovered
                  ? 1
                  : isNeighbor
                  ? 0.92
                  : zoom < 0.78
                  ? 0.1
                  : 0.38;

                const fill = isSelected || isHovered ? accentDot : isNeighbor ? neighborDot : idleDot;
                const r = sim.radius + (isSelected ? 2.5 : isHovered ? 1.8 : 0);
                const shortTitle = toShortLabel(node.label);

                return (
                  <g
                    key={node.id}
                    data-graph-node="true"
                    data-node-id={node.id}
                    transform={`translate(${sim.x}, ${sim.y})`}
                    style={{
                      cursor: 'pointer',
                      opacity: nodeOpacity,
                      outline: 'none',
                      transition: 'opacity 150ms ease',
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={node.label}
                    aria-pressed={isSelected}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId((h) => (h === node.id ? null : h))}
                    onFocus={() => setFocusedId(node.id)}
                    onBlur={() => setFocusedId((f) => (f === node.id ? null : f))}
                    onPointerDown={(e) => handleNodePointerDown(node.id, e)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectNode(node.id, true);
                      }
                    }}
                  >
                    {/* Generous invisible hit circle so clicking dot or label ALWAYS works */}
                    <circle r={Math.max(22, r + 12)} fill="transparent" />

                    {/* Clean circular halo ring on selected / hovered / keyboard focus */}
                    {(isSelected || isHovered || isKeyboardFocused) && (
                      <circle
                        r={r + 6}
                        fill="none"
                        stroke={isSelected ? '#38bdf8' : '#e0f2fe'}
                        strokeOpacity={isSelected ? 0.8 : 0.5}
                        strokeWidth={isSelected ? 2 : 1.5}
                      />
                    )}

                    {/* Clean Obsidian circular node */}
                    <circle
                      r={r}
                      fill={fill}
                      stroke={isSelected || isHovered ? '#ffffff' : '#cbd5e1'}
                      strokeWidth={isSelected ? 2 : 1.1}
                      filter={isSelected || isHovered ? 'url(#obsidian-node-glow)' : undefined}
                    />

                    {/* Short floating title below dot */}
                    <text
                      y={r + 16}
                      textAnchor="middle"
                      fill={isSelected || isHovered ? '#ffffff' : isNeighbor ? '#e2f1ff' : '#cbd5e1'}
                      fontSize={isSelected || isHovered ? 13.5 : 12}
                      fontWeight={isSelected || isHovered ? 700 : 500}
                      style={{
                        opacity: labelOpacity,
                        paintOrder: 'stroke',
                        stroke: 'rgba(8, 17, 30, 0.92)',
                        strokeWidth: 3.6,
                        strokeLinejoin: 'round',
                      }}
                    >
                      {isHovered && node.label.length <= 28 ? node.label : shortTitle}
                    </text>

                    <title>{node.label}</title>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Compact Obsidian status pill */}
          <div className="absolute bottom-2.5 left-3 pointer-events-none flex items-center gap-2 text-[11px] font-semibold text-sky-100/75 bg-slate-950/60 backdrop-blur-xs px-2.5 py-1 rounded-full border border-white/10">
            <span>{visibleNodeIds.size} nodes</span>
            <span>·</span>
            <span>{visibleEdgesCount} links</span>
            <span>·</span>
            <span>{Math.round(zoom * 100)}%</span>
          </div>
        </div>
      </div>

      {/* Simple, Focused Node Inspector on the Right */}
      {activeNode && (
        <aside ref={inspectorRef} className={`${tc.card} p-5 sm:p-6 lg:col-span-4 xl:col-span-3 flex flex-col justify-between gap-5 mb-16 lg:mb-0`} aria-live="polite">
          <div className="space-y-4">
          <div className="space-y-1">
            <h4 className={`${tc.heading} text-2xl leading-tight`}>{activeNode.label}</h4>
          </div>

          <p className="text-sm sm:text-base leading-relaxed">{activeNode.summary}</p>

          {/* ONLY directly connected concepts */}
          <div className={`${tc.cardSoft} p-3.5 space-y-2.5`}>
            <p className="text-xs font-bold flex items-center justify-between">
              <span>Directly connected concepts</span>
              <span className="opacity-65 tabular-nums">{directConnectedNodes.length}</span>
            </p>
            {directConnectedNodes.length === 0 ? (
              <p className={`text-xs ${tc.muted}`}>
                No direct connections yet—save related notes or ask Study Chat to link more ideas.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {directConnectedNodes.map((peer) => (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => selectNode(peer.id, false)}
                    title={`Select ${peer.label}`}
                    className={`${tc.btnSecondary} px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: accentDot }}
                      aria-hidden="true"
                    />
                    <span>{toShortLabel(peer.label)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          </div>

          <div className="space-y-2 pt-2 border-t border-black/10">
            <button
              type="button"
              onClick={() => {
                setCourseTab('chat');
                sendMessage(`Explain "${activeNode.label}" simply with a real-life example.`, 'coach');
              }}
              className={`${tc.btnPrimary} hit-target w-full px-4 py-2.5 inline-flex items-center justify-center gap-2 text-sm cursor-pointer`}
            >
              <span>Practice this in Study Chat</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                playClick('click');
                setCourseTab('cards');
              }}
              className={`${tc.btnSecondary} hit-target w-full px-4 py-2.5 text-sm cursor-pointer`}
            >
              Jump to Flashcards
            </button>
          </div>
        </aside>
      )}
    </div>
  );
};
