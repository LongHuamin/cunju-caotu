import { pointInPoly, projectPoint, snapValue } from "@/lib/geometry";
import type { Balcony, Point, Wall } from "@/lib/types";

export const BALCONY_RAILING = 1100;

export function balconyNormal(balcony: Pick<Balcony, "a" | "b" | "side">): Point {
  const dx = balcony.b.x - balcony.a.x;
  const dy = balcony.b.y - balcony.a.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: (-dy / length) * balcony.side, y: (dx / length) * balcony.side };
}

export function balconyQuad(balcony: Pick<Balcony, "a" | "b" | "depth" | "side">): Point[] {
  const normal = balconyNormal(balcony);
  const ox = normal.x * balcony.depth;
  const oy = normal.y * balcony.depth;
  return [
    balcony.a,
    balcony.b,
    { x: balcony.b.x + ox, y: balcony.b.y + oy },
    { x: balcony.a.x + ox, y: balcony.a.y + oy },
  ];
}

export function pointInBalcony(point: Point, balcony: Balcony, pad = 0): boolean {
  if (pad <= 0) return pointInPoly(point, balconyQuad(balcony));
  const grown = { ...balcony, depth: balcony.depth + pad };
  return pointInPoly(point, balconyQuad(grown));
}

/** Drag a balcony off a nearby wall, or as a free rectangle when no wall is close. */
export function balconyDraft(start: Point, current: Point, walls: Wall[]): Omit<Balcony, "id"> | null {
  let nearest: { wall: Wall; distance: number } | null = null;
  for (const wall of walls) {
    const projected = projectPoint(start, wall.a, wall.b);
    if (projected.t < -0.02 || projected.t > 1.02) continue;
    if (!nearest || projected.dist < nearest.distance) nearest = { wall, distance: projected.dist };
  }
  if (nearest && nearest.distance < 900) {
    const wall = nearest.wall;
    const dx = wall.b.x - wall.a.x;
    const dy = wall.b.y - wall.a.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const nx = -uy;
    const ny = ux;
    const startHit = projectPoint(start, wall.a, wall.b);
    const currentHit = projectPoint(current, wall.a, wall.b);
    const t0 = Math.min(1, Math.max(0, startHit.t));
    const t1 = Math.min(1, Math.max(0, currentHit.t));
    const a = { x: wall.a.x + ux * t0 * length, y: wall.a.y + uy * t0 * length };
    const b = { x: wall.a.x + ux * t1 * length, y: wall.a.y + uy * t1 * length };
    if (Math.hypot(b.x - a.x, b.y - a.y) < 500) return null;
    const signed = (current.x - currentHit.point.x) * nx + (current.y - currentHit.point.y) * ny;
    const side: 1 | -1 = signed >= 0 ? 1 : -1;
    const depth = Math.min(3000, Math.max(500, Math.round(Math.abs(signed) / 100) * 100));
    return { a, b, depth, side, railing: BALCONY_RAILING };
  }
  const width = Math.abs(current.x - start.x);
  const height = Math.abs(current.y - start.y);
  if (width < 500 || height < 500) return null;
  if (width >= height) {
    const y = start.y;
    const a = { x: Math.min(start.x, current.x), y };
    const b = { x: Math.max(start.x, current.x), y };
    const side: 1 | -1 = current.y >= start.y ? 1 : -1;
    return { a, b, depth: Math.min(3000, Math.round(height / 100) * 100), side, railing: BALCONY_RAILING };
  }
  const x = start.x;
  const a = { x, y: Math.min(start.y, current.y) };
  const b = { x, y: Math.max(start.y, current.y) };
  const side: 1 | -1 = current.x <= start.x ? 1 : -1;
  return { a, b, depth: Math.min(3000, Math.round(width / 100) * 100), side, railing: BALCONY_RAILING };
}

const BALCONY_LENGTH = { min: 500, max: 20000 };
const BALCONY_DEPTH = { min: 500, max: 3000 };

/** Change the slab length and depth from a corner. The opposite corner stays put. */
export function resizeBalcony(balcony: Balcony, corner: number, pointer: Point, grid: number, walls: Wall[]): Balcony {
  if (corner < 0 || corner > 3) return balcony;
  const span = Math.hypot(balcony.b.x - balcony.a.x, balcony.b.y - balcony.a.y) || 1;
  const along = { x: (balcony.b.x - balcony.a.x) / span, y: (balcony.b.y - balcony.a.y) / span };
  const out = balconyNormal(balcony);
  const local = [
    { u: 0, n: 0 },
    { u: span, n: 0 },
    { u: span, n: balcony.depth },
    { u: 0, n: balcony.depth },
  ];
  const anchorIndex = (corner + 2) % 4;
  const anchor = local[anchorIndex];
  const drag = local[corner];
  const signU = Math.sign(drag.u - anchor.u) || 1;
  const signN = Math.sign(drag.n - anchor.n) || 1;
  const ax = balcony.a.x + along.x * anchor.u + out.x * anchor.n;
  const ay = balcony.a.y + along.y * anchor.u + out.y * anchor.n;
  const du = (pointer.x - ax) * along.x + (pointer.y - ay) * along.y;
  const dn = (pointer.x - ax) * out.x + (pointer.y - ay) * out.y;
  const attached = balconyBesideWall(balcony, walls);
  const length = snapSpan(signU * du, grid, BALCONY_LENGTH.min, BALCONY_LENGTH.max);
  const depth = attached && anchor.n !== 0 && drag.n === 0
    ? balcony.depth
    : snapSpan(signN * dn, grid, BALCONY_DEPTH.min, BALCONY_DEPTH.max);
  const nextU = anchorIndex === 1 || anchorIndex === 2 ? length : 0;
  const nextN = anchorIndex >= 2 ? depth : 0;
  const ox = ax - along.x * nextU - out.x * nextN;
  const oy = ay - along.y * nextU - out.y * nextN;
  return {
    ...balcony,
    a: { x: Math.round(ox), y: Math.round(oy) },
    b: { x: Math.round(ox + along.x * length), y: Math.round(oy + along.y * length) },
    depth,
    railing: balcony.railing,
    side: balcony.side,
  };
}

function snapSpan(value: number, grid: number, min: number, max: number): number {
  const snapped = snapValue(Math.max(0, value), grid);
  return Math.min(max, Math.max(min, snapped));
}

function balconyBesideWall(balcony: Balcony, walls: Wall[]): boolean {
  return edgeBesideWall(balcony.a, balcony.b, walls);
}

export function balconyOpenEdges(balcony: Balcony, walls: Wall[]): [Point, Point][] {
  const quad = balconyQuad(balcony);
  const edges: [Point, Point][] = [
    [quad[0], quad[1]],
    [quad[1], quad[2]],
    [quad[2], quad[3]],
    [quad[3], quad[0]],
  ];
  return edges.filter((edge) => !edgeBesideWall(edge[0], edge[1], walls));
}

function edgeBesideWall(a: Point, b: Point, walls: Wall[]): boolean {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const edx = b.x - a.x;
  const edy = b.y - a.y;
  const elen = Math.hypot(edx, edy) || 1;
  for (const wall of walls) {
    const projected = projectPoint(mid, wall.a, wall.b);
    if (projected.t < -0.08 || projected.t > 1.08) continue;
    if (projected.dist > wall.thickness / 2 + 120) continue;
    const wdx = wall.b.x - wall.a.x;
    const wdy = wall.b.y - wall.a.y;
    const wlen = Math.hypot(wdx, wdy) || 1;
    if (Math.abs((wdx * edx + wdy * edy) / (wlen * elen)) > 0.8) return true;
  }
  return false;
}
