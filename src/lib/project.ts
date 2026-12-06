import { dist, pointInPoly, roundPoint } from "@/lib/geometry";
import { findRooms } from "@/lib/rooms";
import {
  DOOR_DEFAULT,
  LIMITS,
  MAX_FLOORS,
  WINDOW_DEFAULT,
  type FloorId,
  type FloorPlan,
  type Opening,
  type OpeningKind,
  type Point,
  type Project,
  type RoomLabel,
  type Wall,
} from "@/lib/types";

export function uid(prefix: string): string {
  const raw = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${raw.slice(0, 8)}`;
}

export function emptyFloor(level: FloorId, storyHeight = 3000): FloorPlan {
  return { level, storyHeight, walls: [], openings: [], labels: [], dimensions: [], fixtures: [], balconies: [] };
}

const FLOOR_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

export function floorLabel(level: number): string {
  if (!Number.isFinite(level) || level <= 0) return "这层";
  const n = Math.round(level);
  if (n < 10) return `${FLOOR_DIGITS[n]}层`;
  if (n === 10) return "十层";
  if (n < 20) return `十${FLOOR_DIGITS[n - 10]}层`;
  if (n === 20) return "二十层";
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${FLOOR_DIGITS[tens]}十${ones ? FLOOR_DIGITS[ones] : ""}层`;
}

export function floorIsEmpty(floor: FloorPlan): boolean {
  return floor.walls.length === 0
    && floor.openings.length === 0
    && floor.labels.length === 0
    && floor.dimensions.length === 0
    && floor.fixtures.length === 0
    && floor.balconies.length === 0;
}

export function createEmptyProject(): Project {
  return { activeFloor: 1, floors: [emptyFloor(1), emptyFloor(2)] };
}

export function floorOf(project: Project, level = project.activeFloor): FloorPlan {
  return project.floors.find((floor) => floor.level === level) ?? project.floors[0];
}

export function neighborFloor(project: Project): FloorPlan | null {
  const floors = [...project.floors].sort((a, b) => a.level - b.level);
  const index = floors.findIndex((floor) => floor.level === project.activeFloor);
  if (index < 0) return null;
  return floors[index - 1] ?? floors[index + 1] ?? null;
}

export function replaceFloor(project: Project, floor: FloorPlan): Project {
  const floors = project.floors.some((item) => item.level === floor.level)
    ? project.floors.map((item) => (item.level === floor.level ? floor : item))
    : [...project.floors, floor].sort((a, b) => a.level - b.level);
  return { ...project, floors };
}

export function canAddFloor(project: Project): boolean {
  return project.floors.length < MAX_FLOORS;
}

export function wallLength(wall: Wall): number {
  return dist(wall.a, wall.b);
}

export function duplicateWall(walls: Wall[], a: Point, b: Point): boolean {
  return walls.some(
    (wall) =>
      (same(wall.a, a) && same(wall.b, b)) || (same(wall.a, b) && same(wall.b, a)),
  );
}

function same(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
}

export function addWall(floor: FloorPlan, a: Point, b: Point, thickness: number): FloorPlan | string {
  const start = roundPoint(a);
  const end = roundPoint(b);
  const length = dist(start, end);
  if (length < LIMITS.minWall) return "再拖长一点，至少要 0.20 米。";
  if (duplicateWall(floor.walls, start, end)) return "这面墙已经有了。";
  const wall: Wall = {
    id: uid("wall"),
    a: start,
    b: end,
    thickness: clampNum(thickness, LIMITS.minThickness, LIMITS.maxThickness),
  };
  return { ...floor, walls: [...floor.walls, wall] };
}

export function placeOpening(
  floor: FloorPlan,
  wallId: string,
  offset: number,
  kind: OpeningKind,
  size?: { width: number; height: number; sill: number; double?: boolean },
): { floor: FloorPlan; id: string } | string {
  const wall = floor.walls.find((item) => item.id === wallId);
  if (!wall) return "请点在墙身上。";
  const preset = kind === "door" ? DOOR_DEFAULT : WINDOW_DEFAULT;
  const draft: Opening = {
    id: uid(kind === "door" ? "door" : "win"),
    wallId,
    kind,
    offset,
    width: size?.width ?? preset.width,
    height: Math.min(size?.height ?? preset.height, floor.storyHeight - LIMITS.headGap),
    sill: size?.sill ?? (kind === "door" ? 0 : preset.sill),
    swing: 1,
    hinge: "a",
    ...(kind === "door" && size?.double ? { double: true } : {}),
  };
  const fitted = clampOpening(draft, wall, floor.storyHeight);
  if (!fitted) return kind === "door" ? "这面墙太短，放不下一扇门。" : "这面墙太短，放不下一扇窗。";
  const others = floor.openings.filter((item) => item.wallId === wallId);
  if (overlaps(fitted, others)) return "这里已经有门或窗了，换个位置点。";
  return { floor: { ...floor, openings: [...floor.openings, fitted] }, id: fitted.id };
}

export function clampOpening(opening: Opening, wall: Wall, storyHeight: number): Opening | null {
  const length = wallLength(wall);
  const maxWidth = Math.min(LIMITS.maxOpeningWidth, length - LIMITS.jamb * 2);
  if (maxWidth < LIMITS.minOpeningWidth) return null;
  const width = clampNum(opening.width, LIMITS.minOpeningWidth, maxWidth);
  const maxHead = storyHeight - LIMITS.headGap;
  let sill = clampNum(opening.sill, LIMITS.minSill, Math.max(LIMITS.minSill, maxHead - LIMITS.minOpeningHeight));
  let height = clampNum(opening.height, LIMITS.minOpeningHeight, maxHead);
  if (sill + height > maxHead) {
    if (opening.kind === "door") sill = 0;
    height = Math.max(LIMITS.minOpeningHeight, maxHead - sill);
    if (sill + height > maxHead) return null;
  }
  const min = width / 2 + LIMITS.jamb;
  const max = length - width / 2 - LIMITS.jamb;
  if (max < min) return null;
  return {
    ...opening,
    width: Math.round(width),
    height: Math.round(height),
    sill: Math.round(sill),
    offset: Math.round(clampNum(opening.offset, min, max)),
  };
}

export function overlaps(opening: Opening, others: Opening[], gap = LIMITS.jamb): boolean {
  const a0 = opening.offset - opening.width / 2;
  const a1 = opening.offset + opening.width / 2;
  return others.some((other) => {
    if (other.id === opening.id || other.wallId !== opening.wallId) return false;
    const b0 = other.offset - other.width / 2;
    const b1 = other.offset + other.width / 2;
    return a0 < b1 + gap && b0 < a1 + gap;
  });
}

export function rebindOpenings(before: Wall[], after: Wall[], openings: Opening[], storyHeight: number): Opening[] {
  const out: Opening[] = [];
  for (const opening of openings) {
    const oldWall = before.find((wall) => wall.id === opening.wallId);
    const newWall = after.find((wall) => wall.id === opening.wallId);
    if (!oldWall || !newWall) continue;
    const oldLen = wallLength(oldWall);
    const newLen = wallLength(newWall);
    if (oldLen < 1 || newLen < 1) continue;
    const center = {
      x: oldWall.a.x + ((oldWall.b.x - oldWall.a.x) * opening.offset) / oldLen,
      y: oldWall.a.y + ((oldWall.b.y - oldWall.a.y) * opening.offset) / oldLen,
    };
    const abx = newWall.b.x - newWall.a.x;
    const aby = newWall.b.y - newWall.a.y;
    const offset = ((center.x - newWall.a.x) * abx + (center.y - newWall.a.y) * aby) / (newLen * newLen) * newLen;
    const fitted = clampOpening({ ...opening, offset }, newWall, storyHeight);
    if (fitted) out.push(fitted);
  }
  return out;
}

export function withWalls(floor: FloorPlan, walls: Wall[]): FloorPlan {
  return {
    ...floor,
    walls: walls.map((wall) => ({
      ...wall,
      a: roundPoint(wall.a),
      b: roundPoint(wall.b),
      thickness: clampNum(wall.thickness, LIMITS.minThickness, LIMITS.maxThickness),
    })),
    openings: rebindOpenings(floor.walls, walls, floor.openings, floor.storyHeight),
  };
}

export function translateWall(walls: Wall[], wallId: string, shift: Point): Wall[] | null {
  const wall = walls.find((item) => item.id === wallId);
  if (!wall) return null;
  if (Math.abs(shift.x) < 0.5 && Math.abs(shift.y) < 0.5) return walls;
  const moved = walls.map((item) => ({
    ...item,
    a: nearAny(item.a, [wall.a, wall.b]) ? addPoint(item.a, shift) : { ...item.a },
    b: nearAny(item.b, [wall.a, wall.b]) ? addPoint(item.b, shift) : { ...item.b },
  }));
  if (moved.some((item) => dist(item.a, item.b) < LIMITS.minWall)) return null;
  return moved;
}

export function moveVertex(walls: Wall[], from: Point, to: Point, wallId: string): Wall[] {
  const apply = (target: Point) =>
    walls.map((wall) => {
      if (wall.id !== wallId) return wall;
      return {
        ...wall,
        a: near(wall.a, from) ? { ...target } : { ...wall.a },
        b: near(wall.b, from) ? { ...target } : { ...wall.b },
      };
    });
  const fits = (next: Wall[]) => next.every((wall) => dist(wall.a, wall.b) >= LIMITS.minWall - 0.5);
  if (fits(apply(to))) return apply(to);
  let low = 0;
  let high = 1;
  let best = from;
  for (let step = 0; step < 14; step += 1) {
    const t = (low + high) / 2;
    const target = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    if (fits(apply(target))) {
      best = target;
      low = t;
    } else {
      high = t;
    }
  }
  return apply(best);
}

export function changeWallLength(walls: Wall[], wallId: string, newLength: number): Wall[] | null {
  const wall = walls.find((item) => item.id === wallId);
  if (!wall) return null;
  const current = dist(wall.a, wall.b);
  if (current < 1) return null;
  const nextLen = clampNum(Math.round(newLength), LIMITS.minWall, LIMITS.maxWall);
  const delta = nextLen - current;
  if (Math.abs(delta) < 1) return walls;
  const dir = { x: (wall.b.x - wall.a.x) / current, y: (wall.b.y - wall.a.y) / current };
  const shift = { x: dir.x * delta, y: dir.y * delta };
  const joint = wall.b;
  const translateIds = new Set<string>();
  for (const other of walls) {
    if (other.id === wall.id) continue;
    if (!near(other.a, joint) && !near(other.b, joint)) continue;
    const olen = dist(other.a, other.b);
    if (olen < 1) continue;
    const odir = { x: (other.b.x - other.a.x) / olen, y: (other.b.y - other.a.y) / olen };
    const alignment = Math.abs(dir.x * odir.x + dir.y * odir.y);
    if (alignment < 0.35) translateIds.add(other.id);
  }
  const seeds: Point[] = [joint];
  for (const other of walls) {
    if (translateIds.has(other.id)) seeds.push(other.a, other.b);
  }
  const moved = walls.map((item) => ({
    ...item,
    a: nearAny(item.a, seeds) ? addPoint(item.a, shift) : { ...item.a },
    b: nearAny(item.b, seeds) ? addPoint(item.b, shift) : { ...item.b },
  }));
  if (moved.some((item) => dist(item.a, item.b) < LIMITS.minWall)) return null;
  return moved;
}

export function setStoryHeight(floor: FloorPlan, storyHeight: number): FloorPlan {
  const height = clampNum(Math.round(storyHeight), LIMITS.minStory, LIMITS.maxStory);
  const openings: Opening[] = [];
  for (const opening of floor.openings) {
    const wall = floor.walls.find((item) => item.id === opening.wallId);
    if (!wall) continue;
    const fitted = clampOpening(opening, wall, height);
    if (fitted) openings.push(fitted);
  }
  return { ...floor, storyHeight: height, openings };
}

export function renameRoom(floor: FloorPlan, key: string, name: string): FloorPlan {
  const rooms = findRooms(floor.walls);
  const room = rooms.find((item) => item.key === key);
  if (!room) return floor;
  const trimmed = name.trim().slice(0, 12);
  const labels: RoomLabel[] = floor.labels.filter((label) => !pointInPoly(label, room.polygon));
  if (trimmed) {
    labels.push({
      id: uid("room"),
      x: Math.round(room.centroid.x),
      y: Math.round(room.centroid.y),
      name: trimmed,
    });
  }
  return { ...floor, labels };
}

export function roomDisplayName(labels: RoomLabel[], polygon: Point[]): string {
  let best: RoomLabel | null = null;
  let bestD = Infinity;
  const cx = polygon.reduce((sum, p) => sum + p.x, 0) / polygon.length;
  const cy = polygon.reduce((sum, p) => sum + p.y, 0) / polygon.length;
  for (const label of labels) {
    if (!pointInPoly(label, polygon) || !label.name.trim()) continue;
    const d = (label.x - cx) ** 2 + (label.y - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = label;
    }
  }
  return best?.name ?? "";
}

export function copyFloor(project: Project, from: FloorId, to: FloorId): Project {
  const source = floorOf(project, from);
  const idMap = new Map<string, string>();
  const walls = source.walls.map((wall) => {
    const id = uid("wall");
    idMap.set(wall.id, id);
    return { ...wall, id, a: { ...wall.a }, b: { ...wall.b } };
  });
  const openings = source.openings.map((opening) => ({
    ...opening,
    id: uid(opening.kind === "door" ? "door" : "win"),
    wallId: idMap.get(opening.wallId) ?? opening.wallId,
  }));
  const labels = source.labels.map((label) => ({ ...label, id: uid("room") }));
  const dimensions = source.dimensions.map((dimension) => ({
    id: uid("dim"),
    a: { ...dimension.a },
    b: { ...dimension.b },
  }));
  const fixtures = source.fixtures.map((fixture) => ({ ...fixture, id: uid(fixture.kind) }));
  const balconies = source.balconies.map((balcony) => ({
    ...balcony,
    id: uid("balcony"),
    a: { ...balcony.a },
    b: { ...balcony.b },
  }));
  return replaceFloor(project, {
    level: to,
    storyHeight: source.storyHeight,
    walls,
    openings,
    labels,
    dimensions,
    fixtures,
    balconies,
  });
}

function near(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) <= 1.5 && Math.abs(a.y - b.y) <= 1.5;
}

function nearAny(p: Point, seeds: Point[]): boolean {
  return seeds.some((seed) => near(p, seed));
}

function addPoint(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
