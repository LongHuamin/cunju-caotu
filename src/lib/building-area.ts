import { boundsOfWalls, dist, normalize, projectPoint } from "@/lib/geometry";
import { findRooms } from "@/lib/rooms";
import { floorLabel } from "@/lib/project";
import type { Point, Project, Wall } from "@/lib/types";

export type AreaLine = { title: string; area: number };

/**
 * Approximate floor area out to the outside face of the exterior walls.
 * Closed rooms are measured to their centerlines, then each exterior edge
 * adds half that wall's thickness. An open plan falls back to the wall
 * bounding box expanded by the wall thickness. This is not a surveyed
 * 建筑面积; callers should show it with 约.
 */
export function buildingAreaMm2(walls: Wall[]): number {
  if (walls.length === 0) return 0;
  const rooms = findRooms(walls);
  if (rooms.length === 0) {
    const bounds = boundsOfWalls(walls, 0);
    const thickness = averageThickness(walls);
    const width = Math.max(0, bounds.maxX - bounds.minX) + thickness;
    const depth = Math.max(0, bounds.maxY - bounds.minY) + thickness;
    return width * depth;
  }
  let area = rooms.reduce((sum, room) => sum + room.area, 0);
  const edges = new Map<string, { a: Point; b: Point; count: number }>();
  for (const room of rooms) {
    for (let index = 0; index < room.polygon.length; index += 1) {
      const a = room.polygon[index];
      const b = room.polygon[(index + 1) % room.polygon.length];
      const key = edgeKey(a, b);
      const existing = edges.get(key);
      if (existing) existing.count += 1;
      else edges.set(key, { a, b, count: 1 });
    }
  }
  for (const edge of edges.values()) {
    if (edge.count !== 1) continue;
    const length = dist(edge.a, edge.b);
    if (length < 1) continue;
    area += length * (thicknessForEdge(edge.a, edge.b, walls) / 2);
  }
  return area;
}

export function buildingAreaLines(project: Project, mode: "all" | "current"): AreaLine[] {
  const current = project.floors.find((floor) => floor.level === project.activeFloor) ?? project.floors[0];
  const floors = mode === "current"
    ? (current ? [current] : [])
    : project.floors.filter((floor) => floor.walls.length > 0);
  const rows = floors
    .filter((floor) => floor.walls.length > 0)
    .map((floor) => ({ level: floor.level, area: buildingAreaMm2(floor.walls) }))
    .filter((row) => row.area > 1000);
  if (rows.length === 0) return [];
  if (rows.length === 1) return [{ title: "建筑面积", area: rows[0].area }];
  const lines = rows.map((row) => ({
    title: `${floorLabel(row.level)} 建筑面积`,
    area: row.area,
  }));
  lines.push({ title: "合计", area: rows.reduce((sum, row) => sum + row.area, 0) });
  return lines;
}

function averageThickness(walls: Wall[]): number {
  const total = walls.reduce((sum, wall) => sum + wall.thickness, 0);
  return total / walls.length;
}

function edgeKey(a: Point, b: Point): string {
  const left = `${Math.round(a.x)},${Math.round(a.y)}`;
  const right = `${Math.round(b.x)},${Math.round(b.y)}`;
  return left < right ? `${left}|${right}` : `${right}|${left}`;
}

function thicknessForEdge(a: Point, b: Point, walls: Wall[]): number {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const dir = normalize({ x: b.x - a.x, y: b.y - a.y });
  let best = 240;
  let bestDistance = 180;
  for (const wall of walls) {
    const wallDir = normalize({ x: wall.b.x - wall.a.x, y: wall.b.y - wall.a.y });
    if (Math.abs(dir.x * wallDir.x + dir.y * wallDir.y) < 0.9) continue;
    const projected = projectPoint(mid, wall.a, wall.b);
    if (projected.t < -0.02 || projected.t > 1.02) continue;
    if (projected.dist < bestDistance) {
      bestDistance = projected.dist;
      best = wall.thickness;
    }
  }
  return best;
}
