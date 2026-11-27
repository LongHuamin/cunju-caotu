import { areaCentroid, dist, projectPoint, signedArea } from "@/lib/geometry";
import type { Point, RoomFace } from "@/lib/types";

const TOL = 45;
const MIN_AREA = 250_000;

type Seg = { a: Point; b: Point };

/**
 * Find closed rooms from wall centerlines.
 * Walls are split at crossings and T-junctions, then each minimal face is traced
 * by always taking the clockwise-next edge. The unbounded outside face is dropped.
 */
export function findRooms(walls: { a: Point; b: Point }[]): RoomFace[] {
  const source = walls
    .map((wall) => ({ a: { ...wall.a }, b: { ...wall.b } }))
    .filter((seg) => dist(seg.a, seg.b) > TOL);
  if (source.length < 3) return [];

  const welded = weld(splitAll(source), TOL);
  const adj = buildAdjacency(welded);
  pruneSpurs(adj);
  const coords = new Map<string, Point>();
  for (const [key, edges] of adj) {
    if (edges.length === 0) continue;
    const [x, y] = key.split(",").map(Number);
    coords.set(key, { x, y });
  }

  const faces = dedupe(traceFaces(adj, coords));
  const kept = dropContainers(faces).filter((poly) => Math.abs(signedArea(poly)) >= MIN_AREA);

  return kept.map((polygon) => {
    const centroid = areaCentroid(polygon);
    const key = `${Math.round(centroid.x)}:${Math.round(centroid.y)}`;
    return {
      key,
      polygon,
      area: Math.abs(signedArea(polygon)),
      centroid,
    };
  });
}

function splitAll(input: Seg[]): Seg[] {
  let segs = input
    .map((seg) => ({ a: round(seg.a), b: round(seg.b) }))
    .filter((seg) => dist(seg.a, seg.b) > TOL);

  for (let pass = 0; pass < 6; pass++) {
    const cuts: Point[][] = segs.map(() => []);
    let any = false;
    for (let i = 0; i < segs.length; i++) {
      for (let j = 0; j < segs.length; j++) {
        if (i === j) continue;
        const hit = properIntersection(segs[i].a, segs[i].b, segs[j].a, segs[j].b);
        if (hit) {
          cuts[i].push(hit);
          any = true;
        }
        for (const p of [segs[j].a, segs[j].b]) {
          if (!onInterior(p, segs[i].a, segs[i].b, TOL)) continue;
          cuts[i].push(projectPoint(p, segs[i].a, segs[i].b).point);
          any = true;
        }
      }
    }
    const next: Seg[] = [];
    for (let i = 0; i < segs.length; i++) {
      next.push(...splitByPoints(segs[i], [segs[i].a, segs[i].b, ...cuts[i]]));
    }
    segs = dedupeSegs(next);
    if (!any) break;
  }
  return segs;
}

function splitByPoints(seg: Seg, points: Point[]): Seg[] {
  const ax = seg.b.x - seg.a.x;
  const ay = seg.b.y - seg.a.y;
  const len2 = ax * ax + ay * ay;
  const ordered = points
    .map((p) => ({
      p: round(p),
      t: len2 < 1 ? 0 : ((p.x - seg.a.x) * ax + (p.y - seg.a.y) * ay) / len2,
    }))
    .filter((item) => item.t >= -0.02 && item.t <= 1.02)
    .sort((a, b) => a.t - b.t);

  const unique: Point[] = [];
  for (const item of ordered) {
    if (unique.length === 0 || dist(unique[unique.length - 1], item.p) > TOL * 0.5) {
      unique.push(item.p);
    }
  }
  if (unique.length === 0) return [];
  if (dist(unique[0], seg.a) > TOL * 0.5) unique.unshift(round(seg.a));
  if (dist(unique[unique.length - 1], seg.b) > TOL * 0.5) unique.push(round(seg.b));

  const out: Seg[] = [];
  for (let i = 0; i < unique.length - 1; i++) {
    if (dist(unique[i], unique[i + 1]) > TOL) out.push({ a: unique[i], b: unique[i + 1] });
  }
  return out;
}

function weld(segs: Seg[], tol: number): Seg[] {
  const pts: Point[] = [];
  for (const seg of segs) pts.push(seg.a, seg.b);
  const parent = pts.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root];
    let cursor = i;
    while (parent[cursor] !== root) {
      const next = parent[cursor];
      parent[cursor] = root;
      cursor = next;
    }
    return root;
  };
  const unite = (a: number, b: number) => {
    const pa = find(a);
    const pb = find(b);
    if (pa !== pb) parent[pb] = pa;
  };
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (dist(pts[i], pts[j]) <= tol) unite(i, j);
    }
  }
  const groups = new Map<number, Point[]>();
  for (let i = 0; i < pts.length; i++) {
    const root = find(i);
    const group = groups.get(root);
    if (group) group.push(pts[i]);
    else groups.set(root, [pts[i]]);
  }
  const rep = new Map<number, Point>();
  for (const [root, group] of groups) {
    const x = Math.round(group.reduce((sum, p) => sum + p.x, 0) / group.length);
    const y = Math.round(group.reduce((sum, p) => sum + p.y, 0) / group.length);
    rep.set(root, { x, y });
  }
  const out: Seg[] = [];
  for (let i = 0; i < segs.length; i++) {
    const a = rep.get(find(i * 2));
    const b = rep.get(find(i * 2 + 1));
    if (!a || !b || dist(a, b) <= tol) continue;
    out.push({ a, b });
  }
  return dedupeSegs(out);
}

type Edge = { to: string; angle: number };

function buildAdjacency(segs: Seg[]): Map<string, Edge[]> {
  const adj = new Map<string, Edge[]>();
  const add = (from: Point, to: Point) => {
    const key = id(from);
    const list = adj.get(key) ?? [];
    const toKey = id(to);
    if (!list.some((edge) => edge.to === toKey)) {
      list.push({ to: toKey, angle: Math.atan2(to.y - from.y, to.x - from.x) });
    }
    adj.set(key, list);
  };
  for (const seg of segs) {
    add(seg.a, seg.b);
    add(seg.b, seg.a);
  }
  for (const edges of adj.values()) edges.sort((a, b) => a.angle - b.angle);
  return adj;
}

function pruneSpurs(adj: Map<string, Edge[]>) {
  const queue = [...adj.keys()];
  while (queue.length > 0) {
    const key = queue.pop();
    if (!key) break;
    const edges = adj.get(key);
    if (!edges || edges.length !== 1) continue;
    const to = edges[0].to;
    adj.set(key, []);
    const other = adj.get(to);
    if (other) {
      adj.set(to, other.filter((edge) => edge.to !== key));
      queue.push(to);
    }
  }
  for (const [key, edges] of adj) {
    if (edges.length === 0) adj.delete(key);
  }
}

function traceFaces(adj: Map<string, Edge[]>, coords: Map<string, Point>): Point[][] {
  const used = new Set<string>();
  const faces: Point[][] = [];
  for (const [from, edges] of adj) {
    for (const edge of edges) {
      const startKey = `${from}->${edge.to}`;
      if (used.has(startKey)) continue;
      const poly: Point[] = [];
      let currFrom = from;
      let currTo = edge.to;
      let closed = false;
      for (let guard = 0; guard < 5000; guard++) {
        const directed = `${currFrom}->${currTo}`;
        if (used.has(directed)) break;
        used.add(directed);
        const point = coords.get(currFrom);
        if (!point) break;
        poly.push(point);
        if (currTo === from) {
          closed = true;
          break;
        }
        const outs = adj.get(currTo);
        if (!outs || outs.length === 0) break;
        const idx = outs.findIndex((item) => item.to === currFrom);
        if (idx < 0) break;
        const next = outs[(idx - 1 + outs.length) % outs.length];
        currFrom = currTo;
        currTo = next.to;
      }
      if (closed && poly.length >= 3) faces.push(poly);
    }
  }
  return faces;
}

function dedupe(faces: Point[][]): Point[][] {
  const seen = new Set<string>();
  const out: Point[][] = [];
  for (const face of faces) {
    const key = cycleKey(face);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(face);
  }
  return out;
}

function dropContainers(faces: Point[][]): Point[][] {
  const infos = faces.map((poly) => ({
    poly,
    area: Math.abs(signedArea(poly)),
    centroid: areaCentroid(poly),
  }));
  return infos
    .filter((face, index) => {
      return !infos.some((other, otherIndex) => {
        if (index === otherIndex || other.area >= face.area - 1) return false;
        return pointInside(other.centroid, face.poly);
      });
    })
    .map((face) => face.poly);
}

function pointInside(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const yi = poly[i].y;
    const yj = poly[j].y;
    if (yi > p.y === yj > p.y) continue;
    const x = ((poly[j].x - poly[i].x) * (p.y - yi)) / (yj - yi) + poly[i].x;
    if (p.x < x) inside = !inside;
  }
  return inside;
}

function cycleKey(poly: Point[]): string {
  const pts = poly.map((p) => `${p.x},${p.y}`);
  const canon = (arr: string[]) => {
    let best = 0;
    for (let i = 1; i < arr.length; i++) if (arr[i] < arr[best]) best = i;
    return arr.slice(best).concat(arr.slice(0, best)).join(";");
  };
  const forward = canon(pts);
  const backward = canon([...pts].reverse());
  return forward < backward ? forward : backward;
}

function dedupeSegs(segs: Seg[]): Seg[] {
  const seen = new Set<string>();
  const out: Seg[] = [];
  for (const seg of segs) {
    const a = id(round(seg.a));
    const b = id(round(seg.b));
    if (a === b) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ a: round(seg.a), b: round(seg.b) });
  }
  return out;
}

function properIntersection(a: Point, b: Point, c: Point, d: Point): Point | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denom;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / denom;
  const eps = 1e-4;
  if (t <= eps || t >= 1 - eps || u <= eps || u >= 1 - eps) return null;
  return { x: a.x + t * rx, y: a.y + t * ry };
}

function onInterior(p: Point, a: Point, b: Point, tol: number): boolean {
  if (dist(p, a) <= tol || dist(p, b) <= tol) return false;
  const proj = projectPoint(p, a, b);
  return proj.t > 0.001 && proj.t < 0.999 && proj.dist <= tol;
}

function round(p: Point): Point {
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

function id(p: Point): string {
  return `${p.x},${p.y}`;
}
