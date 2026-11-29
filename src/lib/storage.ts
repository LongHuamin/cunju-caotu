import { createEmptyProject } from "@/lib/project";
import { clampFixtureSize } from "@/lib/fixtures";
import { LIMITS, type Dimension, type Fixture, type FixtureKind, type FloorId, type FloorPlan, type Opening, type Project, type Wall } from "@/lib/types";

const KEY = "cunju-caotu-v1";

export type PersistedSettings = {
  project: Project;
  grid: number;
  ortho: boolean;
  defaultThickness: number;
  showGhost: boolean;
  coachSeen: boolean;
};

export function loadPersisted(): PersistedSettings | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return parseSettings(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function savePersisted(data: PersistedSettings) {
  localStorage.setItem(KEY, JSON.stringify({ ...data, settingsVersion: 2 }));
}

export function serializeProject(project: Project): string {
  return JSON.stringify({ app: "cunju-caotu", version: 1, project }, null, 2);
}

export function parseProjectFile(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("这份文件读不出来，请换一份「村居草图」导出的文件。");
  }
  if (!data || typeof data !== "object") {
    throw new Error("这份文件读不出来，请换一份「村居草图」导出的文件。");
  }
  const record = data as { app?: string; project?: unknown };
  if (record.app && record.app !== "cunju-caotu") {
    throw new Error("这不是村居草图的文件。");
  }
  const project = parseProject(record.project ?? data);
  if (!project) throw new Error("这份文件读不出来，请换一份「村居草图」导出的文件。");
  return project;
}

function parseSettings(data: unknown): PersistedSettings | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Partial<PersistedSettings> & { settingsVersion?: number };
  const project = parseProject(record.project);
  if (!project) return null;
  return {
    project,
    grid: record.grid === 50 || record.grid === 200 ? record.grid : 100,
    ortho: record.settingsVersion === 2 ? record.ortho === true : false,
    defaultThickness: num(record.defaultThickness, 240, LIMITS.minThickness, LIMITS.maxThickness),
    showGhost: record.showGhost !== false,
    coachSeen: Boolean(record.coachSeen),
  };
}

function parseProject(data: unknown): Project | null {
  if (!data || typeof data !== "object") return null;
  const record = data as { activeFloor?: number; floors?: unknown };
  if (!Array.isArray(record.floors) || record.floors.length < 2) return null;
  const first = parseFloor(record.floors[0], 1);
  const second = parseFloor(record.floors[1], 2);
  if (!first || !second) return null;
  const activeFloor: FloorId = record.activeFloor === 2 ? 2 : 1;
  return { activeFloor, floors: [first, second] };
}

function parseFloor(data: unknown, level: FloorId): FloorPlan | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Partial<FloorPlan>;
  if (!Array.isArray(record.walls)) return null;
  const walls: Wall[] = [];
  for (const item of record.walls) {
    const wall = parseWall(item);
    if (wall) walls.push(wall);
  }
  const openings: Opening[] = [];
  if (Array.isArray(record.openings)) {
    for (const item of record.openings) {
      const opening = parseOpening(item, walls);
      if (opening) openings.push(opening);
    }
  }
  const labels = Array.isArray(record.labels)
    ? record.labels.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const label = item as { id?: string; x?: number; y?: number; name?: string };
        const x = label.x;
        const y = label.y;
        if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return [];
        const name = String(label.name ?? "").trim().slice(0, 12);
        if (!name) return [];
        return [{ id: String(label.id || `room-${x}-${y}`), x: Math.round(x), y: Math.round(y), name }];
      })
    : [];
  const dimensions: Dimension[] = [];
  if (Array.isArray(record.dimensions)) {
    for (const item of record.dimensions) {
      const dimension = parseDimension(item);
      if (dimension) dimensions.push(dimension);
    }
  }
  const fixtures: Fixture[] = [];
  if (Array.isArray(record.fixtures)) {
    for (const item of record.fixtures) {
      const fixture = parseFixture(item);
      if (fixture) fixtures.push(fixture);
    }
  }
  return {
    level,
    storyHeight: num(record.storyHeight, 3000, LIMITS.minStory, LIMITS.maxStory),
    walls,
    openings,
    labels,
    dimensions,
    fixtures,
  };
}

function parseFixture(data: unknown): Fixture | null {
  if (!data || typeof data !== "object") return null;
  const fixture = data as Partial<Fixture>;
  if (!fixture.id) return null;
  if (fixture.kind !== "stair" && fixture.kind !== "wardrobe" && fixture.kind !== "sofa") return null;
  if (typeof fixture.x !== "number" || typeof fixture.y !== "number") return null;
  const kind: FixtureKind = fixture.kind;
  const size = clampFixtureSize(kind, {
    width: typeof fixture.width === "number" ? fixture.width : 0,
    depth: typeof fixture.depth === "number" ? fixture.depth : 0,
    height: typeof fixture.height === "number" ? fixture.height : 0,
  });
  const rotation = typeof fixture.rotation === "number" && Number.isFinite(fixture.rotation) ? fixture.rotation : 0;
  return {
    id: String(fixture.id),
    kind,
    x: Math.round(fixture.x),
    y: Math.round(fixture.y),
    rotation,
    ...size,
  };
}

function parseDimension(data: unknown): Dimension | null {
  if (!data || typeof data !== "object") return null;
  const dimension = data as Partial<Dimension>;
  if (!dimension.id || !pointOk(dimension.a) || !pointOk(dimension.b)) return null;
  const a = { x: Math.round(dimension.a.x), y: Math.round(dimension.a.y) };
  const b = { x: Math.round(dimension.b.x), y: Math.round(dimension.b.y) };
  if (Math.hypot(b.x - a.x, b.y - a.y) < 40) return null;
  return { id: String(dimension.id), a, b };
}

function parseWall(data: unknown): Wall | null {
  if (!data || typeof data !== "object") return null;
  const wall = data as Partial<Wall>;
  if (!pointOk(wall.a) || !pointOk(wall.b) || !wall.id) return null;
  return {
    id: String(wall.id),
    a: { x: Math.round(wall.a.x), y: Math.round(wall.a.y) },
    b: { x: Math.round(wall.b.x), y: Math.round(wall.b.y) },
    thickness: num(wall.thickness, 240, LIMITS.minThickness, LIMITS.maxThickness),
  };
}

function parseOpening(data: unknown, walls: Wall[]): Opening | null {
  if (!data || typeof data !== "object") return null;
  const opening = data as Partial<Opening>;
  if (!opening.id || !opening.wallId || !walls.some((wall) => wall.id === opening.wallId)) return null;
  if (opening.kind !== "door" && opening.kind !== "window") return null;
  return {
    id: String(opening.id),
    wallId: String(opening.wallId),
    kind: opening.kind,
    offset: num(opening.offset, 1000, 0, 100000),
    width: num(opening.width, 900, LIMITS.minOpeningWidth, LIMITS.maxOpeningWidth),
    height: num(opening.height, 2100, LIMITS.minOpeningHeight, 4000),
    sill: num(opening.sill, opening.kind === "door" ? 0 : 900, 0, 3000),
    swing: opening.swing === -1 ? -1 : 1,
    hinge: opening.hinge === "b" ? "b" : "a",
  };
}

function pointOk(point: unknown): point is { x: number; y: number } {
  if (!point || typeof point !== "object") return false;
  const p = point as { x?: unknown; y?: unknown };
  return typeof p.x === "number" && Number.isFinite(p.x) && typeof p.y === "number" && Number.isFinite(p.y);
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function emptySettings(): PersistedSettings {
  return {
    project: createEmptyProject(),
    grid: 100,
    ortho: false,
    defaultThickness: 240,
    showGhost: true,
    coachSeen: false,
  };
}
