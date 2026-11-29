import { createEmptyProject, replaceFloor, uid } from "@/lib/project";
import type { FloorPlan, Opening, Project, Wall } from "@/lib/types";

function wall(x1: number, y1: number, x2: number, y2: number): Wall {
  return { id: uid("wall"), a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, thickness: 240 };
}

function door(
  walls: Wall[],
  index: number,
  offset: number,
  width: number,
  height: number,
  swing: 1 | -1,
): Opening {
  return {
    id: uid("door"),
    wallId: walls[index].id,
    kind: "door",
    offset,
    width,
    height,
    sill: 0,
    swing,
    hinge: "a",
  };
}

function windowOpening(
  walls: Wall[],
  index: number,
  offset: number,
  width = 1500,
  height = 1500,
  sill = 900,
): Opening {
  return {
    id: uid("win"),
    wallId: walls[index].id,
    kind: "window",
    offset,
    width,
    height,
    sill,
    swing: 1,
    hinge: "a",
  };
}

/** A 坐北朝南 three-bay village house. South (the front door) is toward the bottom of the plan. */
export function createExampleProject(): Project {
  const south = wall(0, 9000, 10800, 9000);
  const north = wall(0, 0, 10800, 0);
  const west = wall(0, 0, 0, 9000);
  const east = wall(10800, 0, 10800, 9000);
  const mid = wall(0, 3600, 10800, 3600);
  const betweenWest = wall(3600, 3600, 3600, 9000);
  const betweenEast = wall(7200, 3600, 7200, 9000);
  const backSplit = wall(5400, 0, 5400, 3600);
  const walls = [south, north, west, east, mid, betweenWest, betweenEast, backSplit];

  const openings: Opening[] = [
    windowOpening(walls, 0, 1800, 1800),
    door(walls, 0, 5400, 1200, 2400, 1),
    windowOpening(walls, 0, 9000, 1800),
    windowOpening(walls, 1, 2700, 1500),
    windowOpening(walls, 1, 8100, 1500),
    windowOpening(walls, 2, 1800, 1200, 1200, 1100),
    windowOpening(walls, 2, 6300, 1500),
    windowOpening(walls, 3, 1800, 1200, 1200, 1100),
    windowOpening(walls, 3, 6300, 1500),
    door(walls, 4, 1800, 900, 2100, -1),
    door(walls, 4, 4500, 900, 2100, -1),
    door(walls, 4, 6300, 900, 2100, -1),
    door(walls, 5, 2700, 900, 2100, 1),
    door(walls, 6, 2700, 900, 2100, -1),
    door(walls, 7, 1800, 800, 2100, 1),
  ];

  const ground: FloorPlan = {
    level: 1,
    storyHeight: 3000,
    walls,
    openings,
    labels: [
      { id: uid("room"), x: 1800, y: 6300, name: "西卧" },
      { id: uid("room"), x: 5400, y: 6300, name: "堂屋" },
      { id: uid("room"), x: 9000, y: 6300, name: "东卧" },
      { id: uid("room"), x: 2700, y: 1800, name: "厨房" },
      { id: uid("room"), x: 8100, y: 1800, name: "餐厅" },
    ],
    dimensions: [],
    fixtures: [],
    balconies: [],
  };

  const upperWalls = [
    wall(0, 9000, 10800, 9000),
    wall(0, 0, 10800, 0),
    wall(0, 0, 0, 9000),
    wall(10800, 0, 10800, 9000),
    wall(3600, 0, 3600, 9000),
    wall(7200, 0, 7200, 9000),
  ];
  const upper: FloorPlan = {
    level: 2,
    storyHeight: 3000,
    walls: upperWalls,
    openings: [
      windowOpening(upperWalls, 0, 1800, 1600),
      windowOpening(upperWalls, 0, 5400, 1600),
      windowOpening(upperWalls, 0, 9000, 1600),
      windowOpening(upperWalls, 1, 1800, 1600),
      windowOpening(upperWalls, 1, 5400, 1600),
      windowOpening(upperWalls, 1, 9000, 1600),
      windowOpening(upperWalls, 2, 4500, 1500),
      windowOpening(upperWalls, 3, 4500, 1500),
      door(upperWalls, 4, 4500, 900, 2100, 1),
      door(upperWalls, 5, 4500, 900, 2100, -1),
    ],
    labels: [
      { id: uid("room"), x: 1800, y: 4500, name: "西卧" },
      { id: uid("room"), x: 5400, y: 4500, name: "中厅" },
      { id: uid("room"), x: 9000, y: 4500, name: "东卧" },
    ],
    dimensions: [],
    fixtures: [],
    balconies: [],
  };

  return replaceFloor(replaceFloor({ ...createEmptyProject(), activeFloor: 1 }, ground), upper);
}
