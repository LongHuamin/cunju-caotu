import { dimensionDisplay, dist, pointInPoly, projectPoint } from "@/lib/geometry";
import { balconyQuad, pointInBalcony } from "@/lib/balcony";
import { pointInFixture, rotateHandlePoint } from "@/lib/fixtures";
import type { Balcony, Dimension, Fixture, FloorPlan, Point, RoomFace, Selection, Wall } from "@/lib/types";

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

function listedIds(selection: Selection): { walls: string[]; dimensions: string[]; fixtures: string[]; balconies: string[] } {
  if (selection?.type === "wall") return { walls: [...selection.ids], dimensions: [], fixtures: [], balconies: [] };
  if (selection?.type === "dimension") return { walls: [], dimensions: [...selection.ids], fixtures: [], balconies: [] };
  if (selection?.type === "fixture") return { walls: [], dimensions: [], fixtures: [...selection.ids], balconies: [] };
  if (selection?.type === "balcony") return { walls: [], dimensions: [], fixtures: [], balconies: [...selection.ids] };
  if (selection?.type === "group") {
    return {
      walls: [...selection.walls],
      dimensions: [...selection.dimensions],
      fixtures: [...selection.fixtures],
      balconies: [...selection.balconies],
    };
  }
  return { walls: [], dimensions: [], fixtures: [], balconies: [] };
}

function packSelection(walls: string[], dimensions: string[], fixtures: string[], balconies: string[]): Selection {
  const filled = [walls, dimensions, fixtures, balconies].filter((list) => list.length > 0).length;
  if (filled > 1) return { type: "group", walls, dimensions, fixtures, balconies };
  if (walls.length > 0) return { type: "wall", ids: walls };
  if (dimensions.length > 0) return { type: "dimension", ids: dimensions };
  if (fixtures.length > 0) return { type: "fixture", ids: fixtures };
  if (balconies.length > 0) return { type: "balcony", ids: balconies };
  return null;
}

export function toggleSelectable(selection: Selection, kind: "wall" | "dimension" | "fixture" | "balcony", id: string): Selection {
  const current = listedIds(selection);
  const list = kind === "wall" ? current.walls : kind === "dimension" ? current.dimensions : kind === "fixture" ? current.fixtures : current.balconies;
  const index = list.indexOf(id);
  if (index >= 0) list.splice(index, 1);
  else list.push(id);
  return packSelection(current.walls, current.dimensions, current.fixtures, current.balconies);
}

export function addSelectable(
  selection: Selection,
  walls: string[],
  dimensions: string[],
  fixtures: string[] = [],
  balconies: string[] = [],
): Selection {
  const current = listedIds(selection?.type === "opening" || selection?.type === "room" ? null : selection);
  const wallIds = new Set(current.walls);
  const dimIds = new Set(current.dimensions);
  const fixtureIds = new Set(current.fixtures);
  const balconyIds = new Set(current.balconies);
  for (const id of walls) wallIds.add(id);
  for (const id of dimensions) dimIds.add(id);
  for (const id of fixtures) fixtureIds.add(id);
  for (const id of balconies) balconyIds.add(id);
  return packSelection([...wallIds], [...dimIds], [...fixtureIds], [...balconyIds]);
}

export function hitBalcony(world: Point, balconies: Balcony[]): string | null {
  let best: { id: string; area: number } | null = null;
  for (const balcony of balconies) {
    if (!pointInBalcony(world, balcony)) continue;
    const area = Math.hypot(balcony.b.x - balcony.a.x, balcony.b.y - balcony.a.y) * balcony.depth;
    if (!best || area < best.area) best = { id: balcony.id, area };
  }
  return best?.id ?? null;
}

export function balconiesInRect(balconies: Balcony[], a: Point, b: Point): string[] {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (maxX - minX < 40 && maxY - minY < 40) return [];
  const inside = (point: Point) => point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
  return balconies.filter((balcony) => balconyQuad(balcony).some(inside)).map((balcony) => balcony.id);
}

export function hitFixture(world: Point, fixtures: Fixture[], pad = 80): string | null {
  let best: { id: string; area: number } | null = null;
  for (const fixture of fixtures) {
    if (!pointInFixture(world, fixture, pad)) continue;
    const area = fixture.width * fixture.depth;
    if (!best || area < best.area) best = { id: fixture.id, area };
  }
  return best?.id ?? null;
}

export function fixturesInRect(fixtures: Fixture[], a: Point, b: Point): string[] {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (maxX - minX < 40 && maxY - minY < 40) return [];
  return fixtures
    .filter((fixture) => fixture.x >= minX && fixture.x <= maxX && fixture.y >= minY && fixture.y <= maxY)
    .map((fixture) => fixture.id);
}

export function nearCorner(world: Point, corners: Point[], scale: number): number | null {
  const reach = Math.max(160, Math.min(520, 22 / Math.max(scale, 0.0001)));
  let index: number | null = null;
  let gap = Infinity;
  for (let i = 0; i < corners.length; i += 1) {
    const corner = corners[i];
    const distance = Math.hypot(world.x - corner.x, world.y - corner.y);
    if (distance > reach || distance >= gap) continue;
    index = i;
    gap = distance;
  }
  return index;
}

export function nearRotateHandle(world: Point, fixture: Fixture, scale: number): boolean {
  const handle = rotateHandlePoint(fixture);
  return dist(world, handle) <= Math.max(200, Math.min(700, 22 / Math.max(scale, 0.0001)));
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
  | { type: "fixture"; id: string }
  | { type: "balcony"; id: string }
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

  const fixtureId = hitFixture(world, floor.fixtures ?? []);
  if (fixtureId) return { type: "fixture", id: fixtureId };
  const balconyId = hitBalcony(world, floor.balconies ?? []);
  if (balconyId) return { type: "balcony", id: balconyId };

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
