import { dist, pointInPoly, projectPoint } from "@/lib/geometry";
import type { FloorPlan, Point, RoomFace, Wall } from "@/lib/types";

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
  options?: { vertices?: boolean },
): Hit | null {
  const vertices = options?.vertices !== false;
  const vertexTol = Math.min(280, Math.max(120, 14 / Math.max(scale, 0.0001)));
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
