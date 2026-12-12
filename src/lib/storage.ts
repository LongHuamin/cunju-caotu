import { createEmptyProject } from "@/lib/project";
import { clampFixtureSize } from "@/lib/fixtures";
import { FIXTURE_DEFAULTS, LIMITS, type Balcony, type Dimension, type Fixture, type FixtureKind, type FloorId, type FloorPlan, type Opening, type Project, type Wall } from "@/lib/types";

const KEY = "cunju-caotu-v1";

export type PersistedSettings = {
  project: Project;
  grid: number;
  ortho: boolean;
  defaultThickness: number;
  showGhost: boolean;
  showDimensions3d: boolean;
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
    showDimensions3d: record.showDimensions3d !== false,
    coachSeen: Boolean(record.coachSeen),
  };
}

function parseProject(data: unknown): Project | null {
  if (!data || typeof data !== "object") return null;
  const record = data as { activeFloor?: number; floors?: unknown };
  if (!Array.isArray(record.floors) || record.floors.length < 1) return null;
  const floors: FloorPlan[] = [];
  record.floors.forEach((item, index) => {
    const floor = parseFloor(item, index + 1);
    if (floor) floors.push(floor);
  });
  if (floors.length < 1) return null;
  const requested = typeof record.activeFloor === "number" ? Math.round(record.activeFloor) : 1;
  const activeFloor = floors.some((floor) => floor.level === requested) ? requested : floors[0].level;
  return { activeFloor, floors };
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
  const balconies: Balcony[] = [];
  if (Array.isArray(record.balconies)) {
    for (const item of record.balconies) {
      const balcony = parseBalcony(item);
      if (balcony) balconies.push(balcony);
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
    balconies,
  };
}

function parseBalcony(data: unknown): Balcony | null {
  if (!data || typeof data !== "object") return null;
  const balcony = data as Partial<Balcony>;
  if (!balcony.id || !pointOk(balcony.a) || !pointOk(balcony.b)) return null;
  const depth = typeof balcony.depth === "number" ? balcony.depth : 0;
  if (depth < 200) return null;
  return {
    id: String(balcony.id),
    a: { x: Math.round(balcony.a.x), y: Math.round(balcony.a.y) },
    b: { x: Math.round(balcony.b.x), y: Math.round(balcony.b.y) },
    depth: Math.min(4000, Math.max(400, Math.round(depth))),
    side: balcony.side === -1 ? -1 : 1,
    railing: Math.min(1600, Math.max(600, Math.round(typeof balcony.railing === "number" ? balcony.railing : 1100))),
  };
}

function parseFixture(data: unknown): Fixture | null {
  if (!data || typeof data !== "object") return null;
  const fixture = data as Partial<Fixture>;
  if (!fixture.id) return null;
  const kind = normalizeFixtureKind(fixture.kind);
  if (!kind) return null;
  if (typeof fixture.x !== "number" || typeof fixture.y !== "number") return null;
  const fallback = FIXTURE_DEFAULTS[kind];
  const size = clampFixtureSize(kind, {
    width: typeof fixture.width === "number" ? fixture.width : fallback.width,
    depth: typeof fixture.depth === "number" ? fixture.depth : fallback.depth,
    height: typeof fixture.height === "number" ? fixture.height : fallback.height,
  });
  const rotation = typeof fixture.rotation === "number" && Number.isFinite(fixture.rotation) ? fixture.rotation : 0;
  const stair = kind === "stair" ? readStairParts(fixture) : {};
  return {
    id: String(fixture.id),
    kind,
    x: Math.round(fixture.x),
    y: Math.round(fixture.y),
    rotation,
    ...size,
    ...stair,
  };
}

function readStairParts(fixture: Partial<Fixture>): Pick<Fixture, "flightWidth" | "flightLength" | "landingDepth"> {
  const part = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : undefined);
  return {
    ...(part(fixture.flightWidth) != null ? { flightWidth: part(fixture.flightWidth) } : {}),
    ...(part(fixture.flightLength) != null ? { flightLength: part(fixture.flightLength) } : {}),
    ...(part(fixture.landingDepth) != null ? { landingDepth: part(fixture.landingDepth) } : {}),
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

function normalizeFixtureKind(kind: unknown): FixtureKind | null {
  if (kind === "wardrobe" || kind === "cabinet") return "cabinet";
  if (kind === "stair" || kind === "sofa" || kind === "table" || kind === "stool" || kind === "bed") return kind;
  return null;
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
    ...(opening.kind === "door" && opening.double === true ? { double: true } : {}),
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

const FAVORITES_KEY = "cunju-caotu-favorites-v1";

export type Favorite = {
  id: string;
  name: string;
  savedAt: number;
  project: Project;
};

export function loadFavorites(): Favorite[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    return parseFavoriteList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function parseSyncDocument(data: unknown): {
  settings: Pick<PersistedSettings, "project" | "grid" | "ortho" | "defaultThickness">;
  favorites: Favorite[];
} | null {
  if (!data || typeof data !== "object") return null;
  const record = data as { settings?: unknown; favorites?: unknown };
  const settings = parseSettings(record.settings);
  if (!settings) return null;
  if (record.favorites !== undefined && !Array.isArray(record.favorites)) return null;
  return {
    settings: {
      project: settings.project,
      grid: settings.grid,
      ortho: settings.ortho,
      defaultThickness: settings.defaultThickness,
    },
    favorites: parseFavoriteList(record.favorites ?? []),
  };
}

function parseFavoriteList(data: unknown): Favorite[] {
  if (!Array.isArray(data)) return [];
  const favorites: Favorite[] = [];
  for (const item of data) {
    const favorite = parseFavorite(item);
    if (favorite) favorites.push(favorite);
  }
  return favorites.sort((a, b) => b.savedAt - a.savedAt).slice(0, 40);
}

function parseFavorite(item: unknown): Favorite | null {
  if (!item || typeof item !== "object") return null;
  const record = item as { id?: unknown; name?: unknown; savedAt?: unknown; project?: unknown };
  const project = parseProject(record.project);
  const name = String(record.name ?? "").trim().slice(0, 24);
  if (!project || !record.id || !name) return null;
  return {
    id: String(record.id),
    name,
    savedAt: typeof record.savedAt === "number" ? record.savedAt : Date.now(),
    project,
  };
}

export function replaceFavoriteProject(favorites: Favorite[], id: string, project: Project, savedAt: number): Favorite[] | null {
  if (!favorites.some((item) => item.id === id)) return null;
  const snapshot = JSON.parse(JSON.stringify(project)) as Project;
  return favorites.map((item) => (item.id === id ? { ...item, project: snapshot, savedAt } : item));
}

export function writeFavorites(favorites: Favorite[]) {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
}

export function emptySettings(): PersistedSettings {
  return {
    project: createEmptyProject(),
    grid: 100,
    ortho: false,
    defaultThickness: 240,
    showGhost: true,
    showDimensions3d: true,
    coachSeen: false,
  };
}
