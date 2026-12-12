export type Point = { x: number; y: number };

/** 1-based story number. Saved plans may have as many floors as the user added. */
export type FloorId = number;

export type Wall = {
  id: string;
  a: Point;
  b: Point;
  thickness: number;
};

export type OpeningKind = "door" | "window";

export type Opening = {
  id: string;
  wallId: string;
  kind: OpeningKind;
  /** Distance from wall.a to the opening center, in millimeters. */
  offset: number;
  width: number;
  height: number;
  /** Door threshold or window sill, millimeters above the floor. */
  sill: number;
  /** 1 opens to the left of a→b, -1 opens to the right. */
  swing: 1 | -1;
  hinge: "a" | "b";
  /** Door only. Missing or false is a single leaf. */
  double?: boolean;
};

export type RoomLabel = {
  id: string;
  x: number;
  y: number;
  name: string;
};

export type Dimension = {
  id: string;
  a: Point;
  b: Point;
};

export type FixtureKind = "stair" | "cabinet" | "sofa" | "table" | "stool" | "bed";

export type Balcony = {
  id: string;
  /** Edge against the building. */
  a: Point;
  b: Point;
  /** How far the slab projects from a→b, millimeters. */
  depth: number;
  side: 1 | -1;
  /** Railing height, millimeters. */
  railing: number;
};

export type Fixture = {
  id: string;
  kind: FixtureKind;
  /** Footprint center, millimeters. */
  x: number;
  y: number;
  /** Clockwise radians on the plan. 0 keeps the width along +x. */
  rotation: number;
  width: number;
  depth: number;
  height: number;
  /** One flight of a folded stair, millimeters. Missing on older saves. */
  flightWidth?: number;
  /** Length of one flight, not including the landing. */
  flightLength?: number;
  /** Middle turning landing depth. */
  landingDepth?: number;
};

export type FloorPlan = {
  level: FloorId;
  storyHeight: number;
  walls: Wall[];
  openings: Opening[];
  labels: RoomLabel[];
  dimensions: Dimension[];
  fixtures: Fixture[];
  balconies: Balcony[];
};

export type Project = {
  activeFloor: FloorId;
  floors: FloorPlan[];
};

export type Tool = "wall" | "door" | "window" | "stair" | "cabinet" | "sofa" | "table" | "stool" | "bed" | "balcony" | "select" | "multi" | "dimension";

export type Mode = "2d" | "3d";

export type Selection =
  | { type: "wall"; ids: string[] }
  | { type: "opening"; id: string }
  | { type: "room"; key: string }
  | { type: "dimension"; ids: string[] }
  | { type: "fixture"; ids: string[] }
  | { type: "balcony"; ids: string[] }
  | { type: "group"; walls: string[]; dimensions: string[]; fixtures: string[]; balconies: string[] }
  | null;

export type RoomFace = {
  key: string;
  polygon: Point[];
  area: number;
  centroid: Point;
};

export const LIMITS = {
  minWall: 200,
  maxWall: 80000,
  minOpeningWidth: 400,
  maxOpeningWidth: 4000,
  minOpeningHeight: 400,
  minSill: 0,
  maxSill: 2400,
  minStory: 2400,
  maxStory: 4500,
  storyStep: 100,
  minThickness: 100,
  maxThickness: 500,
  thicknessStep: 10,
  jamb: 100,
  headGap: 80,
};

export const DOOR_DEFAULT = { width: 900, height: 2100, sill: 0 };
export const WINDOW_DEFAULT = { width: 1500, height: 1500, sill: 900 };

export const FIXTURE_DEFAULTS: Record<FixtureKind, {
  width: number;
  depth: number;
  height: number;
  flightWidth?: number;
  flightLength?: number;
  landingDepth?: number;
}> = {
  stair: { width: 2280, depth: 3900, height: 3000, flightWidth: 1100, flightLength: 2700, landingDepth: 1200 },
  cabinet: { width: 1800, depth: 600, height: 2400 },
  sofa: { width: 2100, depth: 900, height: 820 },
  table: { width: 1400, depth: 800, height: 750 },
  stool: { width: 400, depth: 400, height: 450 },
  bed: { width: 1500, depth: 2000, height: 500 },
};

export const FIXTURE_LABEL: Record<FixtureKind, string> = {
  stair: "楼梯",
  cabinet: "柜子",
  sofa: "沙发",
  table: "桌子",
  stool: "凳子",
  bed: "床",
};

export const MAX_FLOORS = 12;

export const ROOM_NAME_PRESETS = ["堂屋", "卧室", "厨房", "餐厅", "卫生间", "过厅", "储藏", "阳台"];

export const ROOM_COLORS = [
  "#f3d7b5",
  "#d7e7d0",
  "#d5dced",
  "#f4d4ce",
  "#e8dcc4",
  "#d4ebe7",
  "#efe3b8",
  "#e4daf0",
];
