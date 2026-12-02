import graphJson from '../data/campus-walk-graph.json';
import type { GeoCoordinates, TravelMode } from '../types';

const FLAG_MAJOR_ROAD = 1;
const FLAG_STEPS = 2;
const FLAG_CROSSING = 4;

const MAX_SNAP_DISTANCE_METERS = 350;
const BOUNDS_PADDING_DEG = 0.003; // ~330m
const WALK_APPROACH_SPEED_MPS = 1.33; // 从建筑走到路网边或停车点的步行速度

interface TravelModeProfile {
  speedMps: number;
  stepsFactor: number;
  crossingPenaltySec: number;
  majorRoadEntryPenaltySec: number;
  startBufferSec: number;
  snapDetourFactor: number;
}

export const TRAVEL_MODE_PROFILES: Record<TravelMode, TravelModeProfile> = {
  walk: {
    speedMps: 1.33, // ~4.8 km/h (80 米/分钟)
    stepsFactor: 1.35,
    crossingPenaltySec: 18,
    majorRoadEntryPenaltySec: 22,
    startBufferSec: 0,
    snapDetourFactor: 1.15,
  },
  bike: {
    speedMps: 3.6, // ~13.0 km/h (216 米/分钟)
    stepsFactor: 6.0, // 尽量绕开台阶
    crossingPenaltySec: 20,
    majorRoadEntryPenaltySec: 25,
    startBufferSec: 20, // 取车/停放缓冲
    snapDetourFactor: 1.2,
  },
  ebike: {
    speedMps: 5.5, // ~19.8 km/h (330 米/分钟，校园限速)
    stepsFactor: 10.0, // 避开台阶
    crossingPenaltySec: 22,
    majorRoadEntryPenaltySec: 28,
    startBufferSec: 25, // 取车/停放缓冲
    snapDetourFactor: 1.2,
  },
};

interface RawGraphData {
  scale: number;
  originLat: number;
  originLng: number;
  bounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
  nodeCount: number;
  edgeCount: number;
  nodes: number[];
  edges: number[];
}

interface AdjEdge {
  to: number;
  dist: number;
  flags: number;
}

interface SegmentSnap {
  u: number;
  v: number;
  snapMeters: number;
  distToU: number;
  distToV: number;
  flags: number;
}

interface DecodedGraph {
  nodeCount: number;
  lats: Float64Array;
  lngs: Float64Array;
  bounds: RawGraphData['bounds'];
  adj: AdjEdge[][];
  edges: RawGraphData['edges'];
}

let cachedGraph: DecodedGraph | null = null;

const getGraph = (): DecodedGraph => {
  if (cachedGraph) return cachedGraph;

  const raw = graphJson as RawGraphData;
  const { nodeCount, scale, originLat, originLng, nodes, edges, bounds } = raw;
  const lats = new Float64Array(nodeCount);
  const lngs = new Float64Array(nodeCount);
  const adj: AdjEdge[][] = Array.from({ length: nodeCount }, () => []);

  for (let i = 0; i < nodeCount; i++) {
    lats[i] = originLat + nodes[i * 2] / scale;
    lngs[i] = originLng + nodes[i * 2 + 1] / scale;
  }

  for (let i = 0; i < edges.length; i += 4) {
    const u = edges[i];
    const v = edges[i + 1];
    const dist = edges[i + 2];
    const flags = edges[i + 3];
    adj[u].push({ to: v, dist, flags });
    adj[v].push({ to: u, dist, flags });
  }

  cachedGraph = { nodeCount, lats, lngs, bounds, adj, edges };
  return cachedGraph;
};

const isWithinGraphBounds = (
  coords: GeoCoordinates,
  bounds: RawGraphData['bounds']
): boolean =>
  coords.lat >= bounds.minLat - BOUNDS_PADDING_DEG &&
  coords.lat <= bounds.maxLat + BOUNDS_PADDING_DEG &&
  coords.lng >= bounds.minLng - BOUNDS_PADDING_DEG &&
  coords.lng <= bounds.maxLng + BOUNDS_PADDING_DEG;

/**
 * 将经纬度投影到路网中最近的可通行道路段上（局部平面近似，校园尺度误差 < 0.5m）
 */
const findNearestSegments = (
  graph: DecodedGraph,
  coords: GeoCoordinates
): SegmentSnap[] => {
  const cosLat = Math.cos((coords.lat * Math.PI) / 180);
  const meterPerDegLat = 111320;
  const meterPerDegLng = 111320 * cosLat;

  const { lats, lngs, edges } = graph;
  let bestSnap: SegmentSnap | null = null;
  const candidates: SegmentSnap[] = [];

  for (let i = 0; i < edges.length; i += 4) {
    const u = edges[i];
    const v = edges[i + 1];
    const edgeDist = edges[i + 2];
    const flags = edges[i + 3];

    const ax = (lngs[u] - coords.lng) * meterPerDegLng;
    const ay = (lats[u] - coords.lat) * meterPerDegLat;
    const bx = (lngs[v] - coords.lng) * meterPerDegLng;
    const by = (lats[v] - coords.lat) * meterPerDegLat;

    // 粗筛：两端点包围盒距离远超当前最优时跳过
    const minBoxX = Math.min(ax, bx);
    const maxBoxX = Math.max(ax, bx);
    const minBoxY = Math.min(ay, by);
    const maxBoxY = Math.max(ay, by);
    const boxDx = minBoxX > 0 ? minBoxX : maxBoxX < 0 ? -maxBoxX : 0;
    const boxDy = minBoxY > 0 ? minBoxY : maxBoxY < 0 ? -maxBoxY : 0;
    if (bestSnap && boxDx > bestSnap.snapMeters + 25 && boxDy > bestSnap.snapMeters + 25) {
      continue;
    }

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq < 1e-6 ? 0 : Math.max(0, Math.min(1, (-ax * dx - ay * dy) / lenSq));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const snapMeters = Math.hypot(px, py);

    if (!bestSnap || snapMeters < bestSnap.snapMeters) {
      bestSnap = {
        u,
        v,
        snapMeters,
        distToU: t * edgeDist,
        distToV: (1 - t) * edgeDist,
        flags,
      };
    }

    if (snapMeters <= MAX_SNAP_DISTANCE_METERS) {
      candidates.push({
        u,
        v,
        snapMeters,
        distToU: t * edgeDist,
        distToV: (1 - t) * edgeDist,
        flags,
      });
    }
  }

  if (!bestSnap || bestSnap.snapMeters > MAX_SNAP_DISTANCE_METERS) {
    return [];
  }

  // 保留最接近的道路段（避免在路口附近只吸附到单条边）
  const cutoff = bestSnap.snapMeters + 15;
  return candidates
    .filter((c) => c.snapMeters <= cutoff)
    .sort((a, b) => a.snapMeters - b.snapMeters)
    .slice(0, 3);
};

// 轻量级二叉最小堆
class MinHeap {
  private nodes: number[] = [];
  private costs: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(node: number, cost: number): void {
    this.nodes.push(node);
    this.costs.push(cost);
    this.bubbleUp(this.nodes.length - 1);
  }

  pop(): { node: number; cost: number } | undefined {
    if (this.nodes.length === 0) return undefined;
    const topNode = this.nodes[0];
    const topCost = this.costs[0];
    const lastNode = this.nodes.pop()!;
    const lastCost = this.costs.pop()!;
    if (this.nodes.length > 0) {
      this.nodes[0] = lastNode;
      this.costs[0] = lastCost;
      this.sinkDown(0);
    }
    return { node: topNode, cost: topCost };
  }

  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.costs[idx] >= this.costs[parent]) break;
      this.swap(idx, parent);
      idx = parent;
    }
  }

  private sinkDown(idx: number): void {
    const n = this.nodes.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let smallest = idx;
      if (left < n && this.costs[left] < this.costs[smallest]) smallest = left;
      if (right < n && this.costs[right] < this.costs[smallest]) smallest = right;
      if (smallest === idx) break;
      this.swap(idx, smallest);
      idx = smallest;
    }
  }

  private swap(i: number, j: number): void {
    const tn = this.nodes[i];
    this.nodes[i] = this.nodes[j];
    this.nodes[j] = tn;
    const tc = this.costs[i];
    this.costs[i] = this.costs[j];
    this.costs[j] = tc;
  }
}

export interface CampusRouteResult {
  routeMeters: number;
  estimatedSeconds: number;
  crossingCount: number;
}

const edgeTravelTimeSeconds = (
  distMeters: number,
  flags: number,
  prevOnMajor: boolean,
  profile: TravelModeProfile
): { seconds: number; crossed: number } => {
  const isSteps = (flags & FLAG_STEPS) !== 0;
  const isMajor = (flags & FLAG_MAJOR_ROAD) !== 0;
  const isCrossing = (flags & FLAG_CROSSING) !== 0;

  let seconds = (distMeters / profile.speedMps) * (isSteps ? profile.stepsFactor : 1);
  let crossed = 0;

  if (isCrossing) {
    seconds += profile.crossingPenaltySec;
    crossed += 1;
  } else if (isMajor && !prevOnMajor) {
    // 从校内/支路进入市政主干道时增加一次过街/路口等待估算
    seconds += profile.majorRoadEntryPenaltySec;
    crossed += 1;
  }

  return { seconds, crossed };
};

/**
 * 一次 Dijkstra 同时计算用户位置到多个目标上车点的真实路网最短时间与距离
 */
export const routeToStopsOnCampusGraph = (
  origin: GeoCoordinates,
  targets: { id: string; coords: GeoCoordinates }[],
  travelMode: TravelMode
): Map<string, CampusRouteResult> | null => {
  const graph = getGraph();
  if (!isWithinGraphBounds(origin, graph.bounds)) {
    return null;
  }

  const originSnaps = findNearestSegments(graph, origin);
  if (originSnaps.length === 0) {
    return null;
  }

  const profile = TRAVEL_MODE_PROFILES[travelMode];
  const n = graph.nodeCount;

  // 状态编码：node * 2 + (isOnMajorRoad ? 1 : 0)
  const stateCount = n * 2;
  const bestTime = new Float64Array(stateCount).fill(Infinity);
  const bestMeters = new Float64Array(stateCount).fill(Infinity);
  const bestCrossings = new Uint16Array(stateCount);
  const heap = new MinHeap();

  for (const snap of originSnaps) {
    const approachMeters = snap.snapMeters * profile.snapDetourFactor;
    const approachSec = approachMeters / WALK_APPROACH_SPEED_MPS;
    const isMajor = (snap.flags & FLAG_MAJOR_ROAD) !== 0;
    const majorBit = isMajor ? 1 : 0;

    const endpoints: [number, number][] = [
      [snap.u, snap.distToU],
      [snap.v, snap.distToV],
    ];
    for (const [nodeIdx, segDist] of endpoints) {
      const seg = edgeTravelTimeSeconds(segDist, snap.flags, isMajor, profile);
      const totalSec = approachSec + seg.seconds;
      const totalMeters = approachMeters + segDist;
      const state = nodeIdx * 2 + majorBit;
      if (totalSec < bestTime[state]) {
        bestTime[state] = totalSec;
        bestMeters[state] = totalMeters;
        bestCrossings[state] = seg.crossed;
        heap.push(state, totalSec);
      }
    }
  }

  // 标准 Dijkstra
  while (heap.size > 0) {
    const top = heap.pop()!;
    const state = top.node;
    if (top.cost > bestTime[state]) continue;

    const u = state >> 1;
    const prevOnMajor = (state & 1) === 1;
    const curMeters = bestMeters[state];
    const curCrossings = bestCrossings[state];

    for (const edge of graph.adj[u]) {
      const nextMajorBit = (edge.flags & FLAG_MAJOR_ROAD) !== 0 ? 1 : 0;
      const nextState = edge.to * 2 + nextMajorBit;
      const step = edgeTravelTimeSeconds(edge.dist, edge.flags, prevOnMajor, profile);
      const nextTime = top.cost + step.seconds;
      if (nextTime < bestTime[nextState]) {
        bestTime[nextState] = nextTime;
        bestMeters[nextState] = curMeters + edge.dist;
        bestCrossings[nextState] = curCrossings + step.crossed;
        heap.push(nextState, nextTime);
      }
    }
  }

  const results = new Map<string, CampusRouteResult>();

  for (const target of targets) {
    const targetSnaps = findNearestSegments(graph, target.coords);
    if (targetSnaps.length === 0) return null;

    let bestTotalSec = Infinity;
    let bestTotalMeters = Infinity;
    let bestTotalCrossings = 0;

    // 1. 同一条道路段上的极近距离直连检查
    for (const oSnap of originSnaps) {
      for (const tSnap of targetSnaps) {
        if (
          (oSnap.u === tSnap.u && oSnap.v === tSnap.v) ||
          (oSnap.u === tSnap.v && oSnap.v === tSnap.u)
        ) {
          const sameOrder = oSnap.u === tSnap.u;
          const tDistToU = sameOrder ? tSnap.distToU : tSnap.distToV;
          const alongEdge = Math.abs(oSnap.distToU - tDistToU);
          const approachM =
            (oSnap.snapMeters + tSnap.snapMeters) * profile.snapDetourFactor;
          const directMeters = approachM + alongEdge;
          const directSec =
            approachM / WALK_APPROACH_SPEED_MPS + alongEdge / profile.speedMps;
          if (directSec < bestTotalSec) {
            bestTotalSec = directSec;
            bestTotalMeters = directMeters;
            bestTotalCrossings = 0;
          }
        }
      }
    }

    // 2. 通过路网 Dijkstra 结果汇总到目标站点
    for (const tSnap of targetSnaps) {
      const egressMeters = tSnap.snapMeters * profile.snapDetourFactor;
      const egressSec = egressMeters / WALK_APPROACH_SPEED_MPS;
      const isMajor = (tSnap.flags & FLAG_MAJOR_ROAD) !== 0;

      const endpoints: [number, number][] = [
        [tSnap.u, tSnap.distToU],
        [tSnap.v, tSnap.distToV],
      ];

      for (const [nodeIdx, segDist] of endpoints) {
        for (const majorBit of [0, 1]) {
          const state = nodeIdx * 2 + majorBit;
          if (!Number.isFinite(bestTime[state])) continue;
          const step = edgeTravelTimeSeconds(
            segDist,
            tSnap.flags,
            majorBit === 1 || isMajor,
            profile
          );
          const totalSec = bestTime[state] + step.seconds + egressSec;
          if (totalSec < bestTotalSec) {
            bestTotalSec = totalSec;
            bestTotalMeters = bestMeters[state] + segDist + egressMeters;
            bestTotalCrossings = bestCrossings[state] + step.crossed;
          }
        }
      }
    }

    if (!Number.isFinite(bestTotalSec)) {
      return null;
    }

    // 仅在距离超过 80 米时计入自行车/电动车取停缓冲
    const bufferSec = bestTotalMeters > 80 ? profile.startBufferSec : 0;

    results.set(target.id, {
      routeMeters: Math.round(bestTotalMeters),
      estimatedSeconds: Math.round(bestTotalSec + bufferSec),
      crossingCount: bestTotalCrossings,
    });
  }

  return results;
};
