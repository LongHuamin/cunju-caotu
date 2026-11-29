import { dimensionDisplay, dist, pointInPoly, projectPoint } from "@/lib/geometry";
import type { Dimension, FloorPlan, Point, RoomFace, Selection, Wall } from "@/lib/types";

export function hitDimension(world: Point, dimensions: Dimension[], scale: number): string | null {
  const tol = Math.max(160, Math.min(700, 18 / Math.max(scale, 0.0001)));
  let best: { id: string; d: number } | null = null;
  for (const dimension of dimensions) {
    const line = dimensionDisplay(dimension.a, dimension.b, scale);
    const projected = projectPoint(world, line.a, line.b);
    if (projected.t < -0.08 || projected.t > 1.08) continue;
    if (projected.dist <= tol && (!best || projected.dist < best.d)) best = { id: dimension.id, d: projected.dist };
  }
  return best?.id ?? null;
}

export function dimensionsInRect(dimensions: Dimension[], a: Point, b: Point, scale: number): string[] {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (maxX - minX < 40 && maxY - minY < 40) return [];
  const inside = (point: Point) => point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
  return dimensions
    .filter((dimension) => {
      const line = dimensionDisplay(dimension.a, dimension.b, scale);
      const mid = { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 };
      return inside(line.a) || inside(line.b) || inside(mid) || inside(dimension.a) || inside(dimension.b);
    })
    .map((dimension) => dimension.id);
}

function listedIds(selection: Selection): { walls: string[]; dimensions: string[] } {
  if (selection?.type === "wall") return { walls: [...selection.ids], dimensions: [] };
  if (selection?.type === "dimension") return { walls: [], dimensions: [...selection.ids] };
  if (selection?.type === "group") return { walls: [...selection.walls], dimensions: [...selection.dimensions] };
  return { walls: [], dimensions: [] };
}

function packSelection(walls: string[], dimensions: string[]): Selection {
  if (walls.length > 0 && dimensions.length > 0) return { type: "group", walls, dimensions };
  if (walls.length > 0) return { type: "wall", ids: walls };
  if (dimensions.length > 0) return { type: "dimension", ids: dimensions };
  return null;
}

export function toggleSelectable(selection: Selection, kind: "wall" | "dimension", id: string): Selection {
  const current = listedIds(selection);
  const list = kind === "wall" ? current.walls : current.dimensions;
  const index = list.indexOf(id);
  if (index >= 0) list.splice(index, 1);
  else list.push(id);
  return packSelection(current.walls, current.dimensions);
}

export function addSelectable(selection: Selection, walls: string[], dimensions: string[]): Selection {
  const current = listedIds(selection?.type === "opening" || selection?.type === "room" ? null : selection);
  const wallIds = new Set(current.walls);
  const dimIds = new Set(current.dimensions);
  for (const id of walls) wallIds.add(id);
  for (const id of dimensions) dimIds.add(id);
  return packSelection([...wallIds], [...dimIds]);
}

export function wallsInRect(walls: Wall[], a: Point, b: Point): string[] {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (maxX - minX < 40 && maxY - minY < 40) return [];
  const inside = (point: Point) => point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
  return walls
    .filter((wall) => {
      const mid = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
      return inside(wall.a) || inside(wall.b) || inside(mid);
    })
    .map((wall) => wall.id);
}

export type Hit =
  | { type: "vertex"; point: Point; wallId: string }
  | { type: "opening"; id: string; wallId: string; offset: number }
  | { type: "wall"; id: string; offset: number }
  | { type: "room"; key: string };

export function hitTest(
  world: Point,
  floor: FloorPlan,
  rooms: RoomFace[],
  scale: number,
  options?: { vertices?: boolean; preferWallId?: string | null },
): Hit | null {
  const vertices = options?.vertices !== false;
  const vertexTol = Math.max(200, Math.min(900, 28 / Math.max(scale, 0.0001)));
  if (vertices && options?.preferWallId) {
    const preferred = floor.walls.find((wall) => wall.id === options.preferWallId);
    if (preferred) {
      let best: { point: Point; d: number } | null = null;
      for (const point of [preferred.a, preferred.b]) {
        const d = dist(world, point);
        if (d <= vertexTol && (!best || d < best.d)) best = { point, d };
      }
      if (best) return { type: "vertex", point: best.point, wallId: preferred.id };
    }
  }
  if (vertices) {
    let bestVertex: { point: Point; wallId: string; d: number } | null = null;
    for (const wall of floor.walls) {
      for (const point of [wall.a, wall.b]) {
        const d = dist(world, point);
        if (d <= vertexTol && (!bestVertex || d < bestVertex.d)) {
          bestVertex = { point, wallId: wall.id, d };
        }
      }
    }
    if (bestVertex) return { type: "vertex", point: bestVertex.point, wallId: bestVertex.wallId };
  }

  let bestOpening: { id: string; wallId: string; offset: number; d: number } | null = null;
  let bestWall: { id: string; offset: number; d: number } | null = null;
  for (const wall of floor.walls) {
    const proj = projectPoint(world, wall.a, wall.b);
    const length = dist(wall.a, wall.b);
    const limit = wall.thickness / 2 + Math.max(80, 12 / Math.max(scale, 0.0001));
    if (proj.dist > limit || proj.t <= 0 || proj.t >= 1) continue;
    const offset = proj.t * length;
    const opening = floor.openings.find((item) => {
      if (item.wallId !== wall.id) return false;
      return Math.abs(offset - item.offset) <= item.width / 2 + 40;
    });
    if (opening && (!bestOpening || proj.dist < bestOpening.d)) {
      bestOpening = { id: opening.id, wallId: wall.id, offset, d: proj.dist };
    }
    if (!bestWall || proj.dist < bestWall.d) bestWall = { id: wall.id, offset, d: proj.dist };
  }
  if (bestOpening) {
    return { type: "opening", id: bestOpening.id, wallId: bestOpening.wallId, offset: bestOpening.offset };
  }
  if (bestWall) return { type: "wall", id: bestWall.id, offset: bestWall.offset };

  for (const room of rooms) {
    if (pointInPoly(world, room.polygon)) return { type: "room", key: room.key };
  }
  return null;
}
