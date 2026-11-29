export type Point = { x: number; y: number };

export type FloorId = 1 | 2;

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

export type FloorPlan = {
  level: FloorId;
  storyHeight: number;
  walls: Wall[];
  openings: Opening[];
  labels: RoomLabel[];
  dimensions: Dimension[];
};

export type Project = {
  activeFloor: FloorId;
  floors: [FloorPlan, FloorPlan];
};

export type Tool = "wall" | "door" | "window" | "select" | "multi" | "dimension";

export type Mode = "2d" | "3d";

export type Selection =
  | { type: "wall"; ids: string[] }
  | { type: "opening"; id: string }
  | { type: "room"; key: string }
  | { type: "dimension"; ids: string[] }
  | { type: "group"; walls: string[]; dimensions: string[] }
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
