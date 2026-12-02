import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const inputPath =
  process.argv[2] ||
  'C:/Users/Administrator/.gemini/antigravity/brain/b26e6a82-8de2-4f83-a677-f25db6f922dd/scratch/seu-lantai.osm.xml';
const outputPath = path.resolve(__dirname, '../data/campus-walk-graph.json');

const xml = fs.readFileSync(inputPath, 'utf8');

const WALKABLE_HIGHWAYS = new Set([
  'footway',
  'path',
  'pedestrian',
  'steps',
  'living_street',
  'residential',
  'service',
  'unclassified',
  'tertiary',
  'tertiary_link',
  'secondary',
  'secondary_link',
  'primary',
  'primary_link',
  'track',
  'cycleway',
  'road',
]);

const MAJOR_ROADS = new Set([
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
]);

const FLAG_MAJOR_ROAD = 1;
const FLAG_STEPS = 2;
const FLAG_CROSSING = 4;

const EARTH_RADIUS = 6371000;
const toRad = (deg) => (deg * Math.PI) / 180;
const haversine = (a, b) => {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
};

// 1. Parse nodes
const rawNodes = new Map();
const crossingNodes = new Set();
const nodeRegex = /<node\s+([^>]+?)(?:\/>|>([\s\S]*?)<\/node>)/g;
let m;
while ((m = nodeRegex.exec(xml)) !== null) {
  const attrs = m[1];
  const body = m[2] || '';
  const id = /id="(\d+)"/.exec(attrs)?.[1];
  const lat = parseFloat(/lat="([^"]+)"/.exec(attrs)?.[1]);
  const lng = parseFloat(/lon="([^"]+)"/.exec(attrs)?.[1]);
  if (!id || Number.isNaN(lat) || Number.isNaN(lng)) continue;
  rawNodes.set(id, { lat, lng });
  if (body && (body.includes('v="traffic_signals"') || body.includes('v="crossing"'))) {
    crossingNodes.add(id);
  }
}

// 2. Parse restricted K-12 school polygons (amenity=school, e.g., 南京东南实验学校)
// SEU students cannot walk through closed primary/middle/high school campuses.
const schoolPolygons = [];
const wayRegexAll = /<way\s+id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g;
while ((m = wayRegexAll.exec(xml)) !== null) {
  const body = m[2];
  if (!body.includes('k="amenity" v="school"')) continue;
  const refs = [];
  const ndRegex = /<nd\s+ref="(\d+)"\/>/g;
  let nm;
  while ((nm = ndRegex.exec(body)) !== null) {
    if (rawNodes.has(nm[1])) refs.push(rawNodes.get(nm[1]));
  }
  if (refs.length >= 4) {
    schoolPolygons.push(refs);
  }
}

const isPointInPolygon = (pt, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].lng;
    const yi = poly[i].lat;
    const xj = poly[j].lng;
    const yj = poly[j].lat;
    const intersect =
      yi > pt.lat !== yj > pt.lat &&
      pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
};

const isInsideRestrictedSchool = (a, b) => {
  const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  return schoolPolygons.some((poly) => isPointInPolygon(mid, poly));
};

// 3. Parse walkable ways
const rawEdges = [];
let excludedSchoolSegments = 0;
const adjRaw = new Map();
const addAdj = (u, v) => {
  if (!adjRaw.has(u)) adjRaw.set(u, new Set());
  if (!adjRaw.has(v)) adjRaw.set(v, new Set());
  adjRaw.get(u).add(v);
  adjRaw.get(v).add(u);
};

const wayRegex = /<way\s+id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g;
while ((m = wayRegex.exec(xml)) !== null) {
  const body = m[2];
  const tags = {};
  const tagRegex = /<tag\s+k="([^"]+)"\s+v="([^"]+)"\/>/g;
  let tm;
  while ((tm = tagRegex.exec(body)) !== null) tags[tm[1]] = tm[2];

  if (!tags.highway || !WALKABLE_HIGHWAYS.has(tags.highway)) continue;
  if (tags.foot === 'no' || tags.access === 'private' || tags.access === 'no') continue;
  if (tags.area === 'yes') continue;

  const refs = [];
  const ndRegex = /<nd\s+ref="(\d+)"\/>/g;
  let nm;
  while ((nm = ndRegex.exec(body)) !== null) {
    if (rawNodes.has(nm[1])) refs.push(nm[1]);
  }
  if (refs.length < 2) continue;

  let baseFlags = 0;
  if (MAJOR_ROADS.has(tags.highway)) baseFlags |= FLAG_MAJOR_ROAD;
  if (tags.highway === 'steps') baseFlags |= FLAG_STEPS;
  if (tags.footway === 'crossing') baseFlags |= FLAG_CROSSING;

  for (let i = 0; i < refs.length - 1; i++) {
    const u = refs[i];
    const v = refs[i + 1];
    if (u === v) continue;
    const uCoord = rawNodes.get(u);
    const vCoord = rawNodes.get(v);
    if (!MAJOR_ROADS.has(tags.highway) && isInsideRestrictedSchool(uCoord, vCoord)) {
      excludedSchoolSegments++;
      continue;
    }
    const dist = haversine(uCoord, vCoord);
    if (dist <= 0.2) continue;
    let flags = baseFlags;
    if (crossingNodes.has(u) || crossingNodes.has(v)) {
      flags |= FLAG_CROSSING;
    }
    rawEdges.push({ u, v, dist, flags });
    addAdj(u, v);
  }
}

// 3. Keep largest connected component
const visited = new Set();
let mainComp = new Set();
for (const id of adjRaw.keys()) {
  if (visited.has(id)) continue;
  const q = [id];
  visited.add(id);
  const comp = new Set([id]);
  while (q.length) {
    const cur = q.pop();
    for (const nxt of adjRaw.get(cur) || []) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        comp.add(nxt);
        q.push(nxt);
      }
    }
  }
  if (comp.size > mainComp.size) mainComp = comp;
}

// Deduplicate undirected edges inside main component
const edgeMap = new Map();
for (const e of rawEdges) {
  if (!mainComp.has(e.u) || !mainComp.has(e.v)) continue;
  const key = e.u < e.v ? `${e.u}_${e.v}` : `${e.v}_${e.u}`;
  const prev = edgeMap.get(key);
  if (!prev || e.dist < prev.dist) {
    edgeMap.set(key, {
      u: e.u < e.v ? e.u : e.v,
      v: e.u < e.v ? e.v : e.u,
      dist: e.dist,
      flags: prev ? prev.flags | e.flags : e.flags,
    });
  } else {
    prev.flags |= e.flags;
  }
}

// Build mutable adjacency for degree-2 contraction (preserving geometry <= 45m & deviation <= 3.5m)
const neighbors = new Map();
for (const id of mainComp) neighbors.set(id, new Map());
for (const e of edgeMap.values()) {
  neighbors.get(e.u).set(e.v, { dist: e.dist, flags: e.flags });
  neighbors.get(e.v).set(e.u, { dist: e.dist, flags: e.flags });
}

const perpDeviationMeters = (p, a, b) => {
  const cosLat = Math.cos(toRad(p.lat));
  const ax = (a.lng - p.lng) * 111320 * cosLat;
  const ay = (a.lat - p.lat) * 111320;
  const bx = (b.lng - p.lng) * 111320 * cosLat;
  const by = (b.lat - p.lat) * 111320;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(ax, ay);
  const t = Math.max(0, Math.min(1, (-ax * dx - ay * dy) / lenSq));
  return Math.hypot(ax + t * dx, ay + t * dy);
};

// Pin stop anchor nodes so they never get contracted
const STOPS = {
  lantai: { lat: 31.9028439, lng: 118.8132272 },
  north_gate: { lat: 31.8936631, lng: 118.8186983 },
};
const pinned = new Set(crossingNodes);
for (const coord of Object.values(STOPS)) {
  let bestId = null;
  let bestD = Infinity;
  for (const id of mainComp) {
    const d = haversine(coord, rawNodes.get(id));
    if (d < bestD) {
      bestD = d;
      bestId = id;
    }
  }
  if (bestId) pinned.add(bestId);
}

let contracted = 0;
for (const id of [...mainComp]) {
  if (pinned.has(id)) continue;
  const nb = neighbors.get(id);
  if (!nb || nb.size !== 2) continue;
  const [[n1, e1], [n2, e2]] = [...nb.entries()];
  if (n1 === n2) continue;
  if (e1.flags !== e2.flags) continue;
  const totalDist = e1.dist + e2.dist;
  if (totalDist > 45) continue;
  if (neighbors.get(n1).has(n2)) continue;
  const dev = perpDeviationMeters(rawNodes.get(id), rawNodes.get(n1), rawNodes.get(n2));
  if (dev > 3.5) continue;

  neighbors.get(n1).delete(id);
  neighbors.get(n2).delete(id);
  neighbors.get(n1).set(n2, { dist: totalDist, flags: e1.flags });
  neighbors.get(n2).set(n1, { dist: totalDist, flags: e1.flags });
  neighbors.delete(id);
  contracted++;
}

// 4. Re-index nodes and serialize compactly
const finalIds = [...neighbors.keys()];
const idToIndex = new Map(finalIds.map((id, idx) => [id, idx]));

let minLat = Infinity;
let maxLat = -Infinity;
let minLng = Infinity;
let maxLng = -Infinity;

for (const id of finalIds) {
  const { lat, lng } = rawNodes.get(id);
  if (lat < minLat) minLat = lat;
  if (lat > maxLat) maxLat = lat;
  if (lng < minLng) minLng = lng;
  if (lng > maxLng) maxLng = lng;
}

const originLat = Number(minLat.toFixed(5));
const originLng = Number(minLng.toFixed(5));
const SCALE = 100000; // 1e-5 degree ≈ 1.1m

const flatNodes = [];
for (const id of finalIds) {
  const { lat, lng } = rawNodes.get(id);
  flatNodes.push(Math.round((lat - originLat) * SCALE));
  flatNodes.push(Math.round((lng - originLng) * SCALE));
}

const flatEdges = [];
for (const [uId, nb] of neighbors.entries()) {
  const u = idToIndex.get(uId);
  for (const [vId, e] of nb.entries()) {
    const v = idToIndex.get(vId);
    if (u < v) {
      flatEdges.push(u, v, Math.max(1, Math.round(e.dist)), e.flags);
    }
  }
}

const graphData = {
  version: 1,
  source: 'OpenStreetMap (SEU Jiulonghu Campus & Lantai)',
  scale: SCALE,
  originLat,
  originLng,
  bounds: {
    minLat: Number(minLat.toFixed(5)),
    maxLat: Number(maxLat.toFixed(5)),
    minLng: Number(minLng.toFixed(5)),
    maxLng: Number(maxLng.toFixed(5)),
  },
  nodeCount: finalIds.length,
  edgeCount: flatEdges.length / 4,
  nodes: flatNodes,
  edges: flatEdges,
};

const json = JSON.stringify(graphData);
fs.writeFileSync(outputPath, json, 'utf8');

console.log(`Built campus walk graph: ${outputPath}`);
console.log(`  Restricted school polygons: ${schoolPolygons.length}, excluded internal segments: ${excludedSchoolSegments}`);
console.log(`  Original main-comp nodes: ${mainComp.size}`);
console.log(`  Contracted degree-2 nodes: ${contracted}`);
console.log(`  Final nodes: ${graphData.nodeCount}, Final edges: ${graphData.edgeCount}`);
console.log(`  JSON size: ${(Buffer.byteLength(json) / 1024).toFixed(1)} KB`);
