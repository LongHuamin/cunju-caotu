import type { Point } from "@/lib/types";

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function mul(a: Point, scale: number): Point {
  return { x: a.x * scale, y: a.y * scale };
}

export function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

export function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function normalize(a: Point): Point {
  const length = Math.hypot(a.x, a.y);
  if (length < 1e-6) return { x: 1, y: 0 };
  return { x: a.x / length, y: a.y / length };
}

export function roundPoint(p: Point): Point {
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

export function samePoint(a: Point, b: Point, tol = 1.5): boolean {
  return Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function signedArea(poly: Point[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    area += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
  }
  return area / 2;
}

export function areaCentroid(poly: Point[]): Point {
  let acc = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    const cross = poly[i].x * poly[j].y - poly[j].x * poly[i].y;
    acc += cross;
    cx += (poly[i].x + poly[j].x) * cross;
    cy += (poly[i].y + poly[j].y) * cross;
  }
  if (Math.abs(acc) < 1e-6) {
    const avg = poly.reduce((sum, p) => add(sum, p), { x: 0, y: 0 });
    return { x: avg.x / poly.length, y: avg.y / poly.length };
  }
  return { x: cx / (3 * acc), y: cy / (3 * acc) };
}

export function pointInPoly(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const crosses = yi > p.y !== yj > p.y;
    if (crosses) {
      const x = ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
      if (p.x < x) inside = !inside;
    }
  }
  return inside;
}

export function projectPoint(
  p: Point,
  a: Point,
  b: Point,
): { point: Point; t: number; dist: number } {
  const ab = sub(b, a);
  const len2 = ab.x * ab.x + ab.y * ab.y;
  if (len2 < 1e-6) {
    return { point: { ...a }, t: 0, dist: dist(p, a) };
  }
  const t = clamp(dot(sub(p, a), ab) / len2, 0, 1);
  const point = lerp(a, b, t);
  return { point, t, dist: dist(p, point) };
}

export type WallSpan = { a: Point; b: Point; length: number };

/** Pieces of a wall between endpoints and anywhere another wall meets it. */
export function wallSpans(wall: { a: Point; b: Point }, others: { a: Point; b: Point }[], tol = 120): WallSpan[] {
  const length = dist(wall.a, wall.b);
  if (length < 1) return [];
  const marks = [0, length];
  const addAt = (point: Point) => {
    const along = ((point.x - wall.a.x) * (wall.b.x - wall.a.x) + (point.y - wall.a.y) * (wall.b.y - wall.a.y)) / length;
    if (along > 40 && along < length - 40) marks.push(along);
  };
  for (const other of others) {
    if (dist(other.a, wall.a) < 1 && dist(other.b, wall.b) < 1) continue;
    if (dist(other.a, wall.b) < 1 && dist(other.b, wall.a) < 1) continue;
    const crossing = segmentCross(wall.a, wall.b, other.a, other.b);
    if (crossing) addAt(crossing);
    for (const end of [other.a, other.b]) {
      const projected = projectPoint(end, wall.a, wall.b);
      if (projected.dist <= tol) addAt(projected.point);
    }
  }
  marks.sort((left, right) => left - right);
  const unique = [0];
  for (const mark of marks) {
    if (mark - unique[unique.length - 1] > 30) unique.push(mark);
  }
  if (length - unique[unique.length - 1] > 30) unique.push(length);
  else unique[unique.length - 1] = length;
  const spans: WallSpan[] = [];
  for (let index = 0; index < unique.length - 1; index += 1) {
    const start = unique[index];
    const end = unique[index + 1];
    if (end - start < 30) continue;
    spans.push({
      a: lerp(wall.a, wall.b, start / length),
      b: lerp(wall.a, wall.b, end / length),
      length: end - start,
    });
  }
  return spans;
}

function segmentCross(a: Point, b: Point, c: Point, d: Point): Point | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denom;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / denom;
  if (t <= 0.02 || t >= 0.98 || u <= 0.02 || u >= 0.98) return null;
  return { x: a.x + t * rx, y: a.y + t * ry };
}

export function snapValue(value: number, grid: number): number {
  if (grid <= 1) return Math.round(value);
  return Math.round(value / grid) * grid;
}

export function formatMeters(mm: number): string {
  const sign = mm < 0 ? "-" : "";
  return `${sign}${(Math.abs(mm) / 1000).toFixed(2)}m`;
}

export function formatArea(mm2: number): string {
  return `${(mm2 / 1_000_000).toFixed(1)}㎡`;
}

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export function boundsOfWalls(
  walls: { a: Point; b: Point; thickness?: number }[],
  pad = 0,
): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const wall of walls) {
    const extra = (wall.thickness ?? 0) / 2;
    for (const p of [wall.a, wall.b]) {
      minX = Math.min(minX, p.x - extra);
      minY = Math.min(minY, p.y - extra);
      maxX = Math.max(maxX, p.x + extra);
      maxY = Math.max(maxY, p.y + extra);
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: -1500, minY: -1500, maxX: 13000, maxY: 11000 };
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export type SnapKind = "endpoint" | "wall" | "grid";

export type SnapGuide = {
  a: Point;
  b: Point;
};

/**
 * Corner grab radius in millimeters.
 * First click (anchored = false): max(90, min(260, 22 / scale)) → 0.26 m at scale 0.04.
 * Second point of a wall (anchored = true): max(90, min(200, 16 / scale)) → 0.20 m at scale 0.04.
 */
export function endpointTolerance(scale: number, anchored = false): number {
  const px = (anchored ? 16 : 22) / Math.max(scale, 0.0001);
  return Math.max(90, Math.min(anchored ? 200 : 260, px));
}

/** How close the pointer must be before it sticks to a wall body, in millimeters. */
function wallTolerance(scale: number, anchored: boolean): number {
  const px = (anchored ? 12 : 16) / Math.max(scale, 0.0001);
  return Math.max(80, Math.min(anchored ? 160 : 220, px));
}

/** Snap a finger or cursor. Endpoint snap wins, then right angles and the grid. */
export function snapPointer(
  raw: Point,
  grid: number,
  scale: number,
  guides: SnapGuide[],
  orthoAnchor: Point | null,
  skip: Point | null = null,
): { point: Point; kind: SnapKind } {
  const anchored = orthoAnchor != null;
  const tol = wallTolerance(scale, anchored);
  const endpointTol = endpointTolerance(scale, anchored);
  const endpoints: Point[] = [];
  for (const guide of guides) {
    endpoints.push(guide.a, guide.b);
  }

  const nearestEndpoint = (p: Point, limit: number): Point | null => {
    let best: Point | null = null;
    let bestD = limit;
    for (const q of endpoints) {
      if (skip && dist(q, skip) <= 1.5) continue;
      if (orthoAnchor && dist(q, orthoAnchor) <= 40) continue;
      const d = dist(p, q);
      if (d <= bestD) {
        bestD = d;
        best = q;
      }
    }
    return best;
  };

  const touched = nearestEndpoint(raw, endpointTol);
  if (touched) return { point: { x: touched.x, y: touched.y }, kind: "endpoint" };

  if (orthoAnchor) {
    const horizontal = Math.abs(raw.x - orthoAnchor.x) >= Math.abs(raw.y - orthoAnchor.y);
    const candidate = horizontal
      ? { x: snapValue(raw.x, grid), y: orthoAnchor.y }
      : { x: orthoAnchor.x, y: snapValue(raw.y, grid) };

    const along = nearestEndpoint(candidate, endpointTol);
    if (along) return { point: { x: along.x, y: along.y }, kind: "endpoint" };

    let wallHit: Point | null = null;
    let wallD = tol;
    for (const guide of guides) {
      const hit = horizontal
        ? crossHorizontal(orthoAnchor.y, guide.a, guide.b)
        : crossVertical(orthoAnchor.x, guide.a, guide.b);
      if (!hit) continue;
      const d = dist(candidate, hit);
      if (d < wallD && dist(hit, orthoAnchor) > 30) {
        wallD = d;
        wallHit = hit;
      }
    }
    if (wallHit) return { point: roundPoint(wallHit), kind: "wall" };

    const aligned = alignFreeAxis(candidate, orthoAnchor, endpoints, horizontal, Math.min(150, Math.max(grid, tol * 0.8)));
    return { point: roundPoint(aligned), kind: "grid" };
  }

  const end = nearestEndpoint(raw, endpointTol);
  if (end) return { point: { x: end.x, y: end.y }, kind: "endpoint" };

  let wallHit: Point | null = null;
  let wallD = tol;
  for (const guide of guides) {
    const proj = projectPoint(raw, guide.a, guide.b);
    if (proj.t > 0.02 && proj.t < 0.98 && proj.dist < wallD) {
      wallD = proj.dist;
      wallHit = proj.point;
    }
  }
  if (wallHit) return { point: roundPoint(wallHit), kind: "wall" };

  let point = { x: snapValue(raw.x, grid), y: snapValue(raw.y, grid) };
  point = alignBothAxes(point, endpoints, Math.min(160, Math.max(grid, tol * 0.6)));
  return { point: roundPoint(point), kind: "grid" };
}

function crossHorizontal(y: number, a: Point, b: Point): Point | null {
  if (Math.abs(a.y - b.y) < 1) return null;
  const t = (y - a.y) / (b.y - a.y);
  if (t <= 0.012 || t >= 0.988) return null;
  return { x: a.x + (b.x - a.x) * t, y };
}

function crossVertical(x: number, a: Point, b: Point): Point | null {
  if (Math.abs(a.x - b.x) < 1) return null;
  const t = (x - a.x) / (b.x - a.x);
  if (t <= 0.012 || t >= 0.988) return null;
  return { x, y: a.y + (b.y - a.y) * t };
}

function alignFreeAxis(
  candidate: Point,
  anchor: Point,
  endpoints: Point[],
  horizontal: boolean,
  tol: number,
): Point {
  let best = Infinity;
  let value = horizontal ? candidate.x : candidate.y;
  for (const q of endpoints) {
    if (dist(q, anchor) < 1) continue;
    const next = horizontal ? q.x : q.y;
    const d = Math.abs(next - value);
    if (d <= tol && d < best) {
      best = d;
      value = next;
    }
  }
  return horizontal ? { x: value, y: anchor.y } : { x: anchor.x, y: value };
}

function alignBothAxes(point: Point, endpoints: Point[], tol: number): Point {
  let x = point.x;
  let y = point.y;
  let bestX = tol;
  let bestY = tol;
  for (const q of endpoints) {
    const dx = Math.abs(q.x - point.x);
    const dy = Math.abs(q.y - point.y);
    if (dx <= bestX) {
      bestX = dx;
      x = q.x;
    }
    if (dy <= bestY) {
      bestY = dy;
      y = q.y;
    }
  }
  return { x, y };
}

/** Inset a room polygon. Returns null when the inset would collapse. */
export function insetPolygon(poly: Point[], amount: number): Point[] | null {
  if (poly.length < 3 || amount <= 0) return poly.map((p) => ({ ...p }));
  const area = signedArea(poly);
  if (Math.abs(area) < 1) return null;
  const sign = area >= 0 ? 1 : -1;
  const lines: { p: Point; d: Point }[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const length = dist(a, b);
    if (length < 1) continue;
    const dx = (b.x - a.x) / length;
    const dy = (b.y - a.y) / length;
    lines.push({
      p: { x: a.x + sign * -dy * amount, y: a.y + sign * dx * amount },
      d: { x: dx, y: dy },
    });
  }
  if (lines.length < 3) return null;
  const out: Point[] = [];
  for (let i = 0; i < lines.length; i++) {
    const hit = lineIntersect(lines[i], lines[(i + 1) % lines.length]);
    if (!hit) return null;
    out.push(roundPoint(hit));
  }
  const nextArea = signedArea(out);
  if (nextArea * area <= 0 || Math.abs(nextArea) < 1000) return null;
  return out;
}

function lineIntersect(
  a: { p: Point; d: Point },
  b: { p: Point; d: Point },
): Point | null {
  const denom = a.d.x * b.d.y - a.d.y * b.d.x;
  if (Math.abs(denom) < 1e-8) return null;
  const t = ((b.p.x - a.p.x) * b.d.y - (b.p.y - a.p.y) * b.d.x) / denom;
  return { x: a.p.x + a.d.x * t, y: a.p.y + a.d.y * t };
}

type GuideWall = { id?: string; a: Point; b: Point };

/** Snap one coordinate so the gap to the nearest parallel wall is a whole grid step. */
export function snapAxisToParallel(
  point: Point,
  walls: GuideWall[],
  grid: number,
  axis: "x" | "y",
  skipId?: string,
): number {
  const vertical = axis === "x";
  const value = vertical ? point.x : point.y;
  let best: { origin: number; delta: number } | null = null;
  for (const wall of walls) {
    if (skipId && wall.id === skipId) continue;
    const dx = Math.abs(wall.b.x - wall.a.x);
    const dy = Math.abs(wall.b.y - wall.a.y);
    if (dx < 1 && dy < 1) continue;
    const wallVertical = dy >= dx;
    if (wallVertical !== vertical) continue;
    const origin = vertical ? (wall.a.x + wall.b.x) / 2 : (wall.a.y + wall.b.y) / 2;
    const delta = value - origin;
    if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { origin, delta };
  }
  if (!best) return snapValue(value, grid);
  const snapped = snapValue(best.delta, grid);
  return Math.round(best.origin + snapped);
}

/** Where a new wall would start under the cursor: a corner if close, otherwise a  grid gap from existing walls. */
export function snapPlanPoint(
  raw: Point,
  walls: GuideWall[],
  grid: number,
  scale: number,
  skip: Point | null = null,
): { point: Point; kind: SnapKind } {
  let best: Point | null = null;
  let bestD = endpointTolerance(scale, skip != null);
  for (const wall of walls) {
    for (const corner of [wall.a, wall.b]) {
      if (skip && dist(corner, skip) <= 40) continue;
      const d = dist(raw, corner);
      if (d <= bestD) {
        bestD = d;
        best = corner;
      }
    }
  }
  if (best) return { point: { x: best.x, y: best.y }, kind: "endpoint" };
  return {
    point: {
      x: snapAxisToParallel(raw, walls, grid, "x"),
      y: snapAxisToParallel(raw, walls, grid, "y"),
    },
    kind: "grid",
  };
}

/** Corners plus anywhere two walls meet, so a dimension can land on a T or a crossing. */
export function measureTargets(walls: { a: Point; b: Point }[]): Point[] {
  const points: Point[] = [];
  for (const wall of walls) points.push(wall.a, wall.b);
  for (let i = 0; i < walls.length; i += 1) {
    for (let j = i + 1; j < walls.length; j += 1) {
      const crossing = segmentCross(walls[i].a, walls[i].b, walls[j].a, walls[j].b);
      if (crossing) points.push(crossing);
      for (const end of [walls[j].a, walls[j].b]) {
        const projected = projectPoint(end, walls[i].a, walls[i].b);
        if (projected.dist <= 120 && projected.t > 0.02 && projected.t < 0.98) points.push(projected.point);
      }
      for (const end of [walls[i].a, walls[i].b]) {
        const projected = projectPoint(end, walls[j].a, walls[j].b);
        if (projected.dist <= 120 && projected.t > 0.02 && projected.t < 0.98) points.push(projected.point);
      }
    }
  }
  const unique: Point[] = [];
  for (const point of points) {
    if (unique.some((item) => dist(item, point) <= 20)) continue;
    unique.push(roundPoint(point));
  }
  return unique;
}

/** Snap a dimension pick: corners and junctions first, then a point on a wall, then the grid. */
export function snapDimensionPoint(
  raw: Point,
  walls: { a: Point; b: Point }[],
  grid: number,
  scale: number,
  skip: Point | null = null,
): { point: Point; kind: SnapKind } {
  let best: Point | null = null;
  let bestD = endpointTolerance(scale);
  for (const target of measureTargets(walls)) {
    if (skip && dist(target, skip) <= 40) continue;
    const d = dist(raw, target);
    if (d < bestD) {
      bestD = d;
      best = target;
    }
  }
  if (best) return { point: { x: best.x, y: best.y }, kind: "endpoint" };

  let onWall: { point: Point } | null = null;
  let wallD = Math.max(180, Math.min(900, 22 / Math.max(scale, 0.0001)));
  for (const wall of walls) {
    const projected = projectPoint(raw, wall.a, wall.b);
    if (projected.t <= 0 || projected.t >= 1 || projected.dist >= wallD) continue;
    const length = dist(wall.a, wall.b);
    const along = snapValue(projected.t * length, grid);
    const t = length < 1 ? 0 : Math.min(1, Math.max(0, along / length));
    wallD = projected.dist;
    onWall = { point: roundPoint(lerp(wall.a, wall.b, t)) };
  }
  if (onWall) {
    const corner = walls.some((wall) => dist(wall.a, onWall!.point) <= 1 || dist(wall.b, onWall!.point) <= 1);
    return { point: onWall.point, kind: corner ? "endpoint" : "wall" };
  }

  return {
    point: { x: snapValue(raw.x, grid), y: snapValue(raw.y, grid) },
    kind: "grid",
  };
}

/** The line a dimension is drawn on, offset beside the measured points. */
export function dimensionDisplay(a: Point, b: Point, scale: number): { a: Point; b: Point } {
  const length = dist(a, b) || 1;
  const nx = -(b.y - a.y) / length;
  const ny = (b.x - a.x) / length;
  const pad = 28 / Math.max(scale, 0.0001);
  return {
    a: { x: a.x + nx * pad, y: a.y + ny * pad },
    b: { x: b.x + nx * pad, y: b.y + ny * pad },
  };
}

/** Shift that slides a wall sideways onto a clean grid gap from the nearest parallel wall. */
export function snapWallShift(wall: GuideWall, others: GuideWall[], delta: Point, grid: number): Point {
  const length = dist(wall.a, wall.b);
  if (length < 1) return { x: 0, y: 0 };
  const dir = normalize(sub(wall.b, wall.a));
  const normal = { x: -dir.y, y: dir.x };
  const vertical = Math.abs(dir.y) >= Math.abs(dir.x);
  const proposed = add(wall.a, { x: normal.x * dot(delta, normal), y: normal.y * dot(delta, normal) });
  if (Math.abs(dir.x) < 0.12 || Math.abs(dir.y) < 0.12) {
    const axis = vertical ? "x" : "y";
    const snapped = snapAxisToParallel(proposed, others, grid, axis, wall.id);
    const current = axis === "x" ? wall.a.x : wall.a.y;
    const shift = snapped - current;
    return axis === "x" ? { x: shift, y: 0 } : { x: 0, y: shift };
  }
  let bestSigned = 0;
  let bestGap = Infinity;
  let found = false;
  for (const other of others) {
    if (wall.id && other.id === wall.id) continue;
    const otherDir = normalize(sub(other.b, other.a));
    if (Math.abs(dot(dir, otherDir)) < 0.985) continue;
    const signed = dot(sub(proposed, other.a), normal);
    if (Math.abs(signed) < bestGap) {
      bestGap = Math.abs(signed);
      bestSigned = signed;
      found = true;
    }
  }
  if (!found) {
    const amount = snapValue(dot(delta, normal), grid);
    return { x: normal.x * amount, y: normal.y * amount };
  }
  const target = snapValue(bestSigned, grid);
  const extra = target - bestSigned;
  const along = dot(delta, normal);
  return { x: normal.x * (along + extra), y: normal.y * (along + extra) };
}

export type OffsetDim = {
  from: Point;
  to: Point;
  distance: number;
};

/** Distance to the nearest parallel wall on each side, when the walls actually sit beside each other. */
export function parallelOffsets(
  subject: { id?: string; a: Point; b: Point },
  walls: { id?: string; a: Point; b: Point }[],
): OffsetDim[] {
  const length = dist(subject.a, subject.b);
  if (length < 150) return [];
  const dir = normalize(sub(subject.b, subject.a));
  const normal = { x: -dir.y, y: dir.x };
  let negative: { gap: number; dim: OffsetDim } | null = null;
  let positive: { gap: number; dim: OffsetDim } | null = null;

  for (const wall of walls) {
    if (subject.id && wall.id === subject.id) continue;
    const otherLength = dist(wall.a, wall.b);
    if (otherLength < 150) continue;
    const otherDir = normalize(sub(wall.b, wall.a));
    if (Math.abs(dot(dir, otherDir)) < 0.985) continue;
    const signed = dot(sub(wall.a, subject.a), normal);
    const gap = Math.abs(signed);
    if (gap < 80 || gap > 20000) continue;
    const project = (point: Point) => dot(sub(point, subject.a), dir);
    const start = Math.min(project(wall.a), project(wall.b));
    const end = Math.max(project(wall.a), project(wall.b));
    const overlap = Math.min(length, end) - Math.max(0, start);
    if (overlap < Math.min(300, length * 0.2)) continue;
    const mid = clamp((Math.max(0, start) + Math.min(length, end)) / 2, 0, length);
    const from = add(subject.a, mul(dir, mid));
    const dim = { from, to: add(from, mul(normal, signed)), distance: Math.round(gap) };
    if (signed >= 0) {
      if (!positive || gap < positive.gap) positive = { gap, dim };
    } else if (!negative || gap < negative.gap) {
      negative = { gap, dim };
    }
  }

  return [negative?.dim, positive?.dim].filter((dim): dim is OffsetDim => Boolean(dim));
}

export function colorForKey(key: string, colors: readonly string[]): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 33 + key.charCodeAt(i)) >>> 0;
  return colors[hash % colors.length] ?? colors[0];
}
