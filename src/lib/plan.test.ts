import { describe, expect, it } from "vitest";
import { createExampleProject } from "@/lib/example";
import { buildingAreaMm2 } from "@/lib/building-area";
import { balconyDraft, balconyQuad, resizeBalcony } from "@/lib/balcony";
import { fixtureCorners, fixturePose, pointInFixture, resizeFixture } from "@/lib/fixtures";
import { formatMeters, insetPolygon, parallelOffsets, signedArea, snapAxisToParallel, snapDimensionPoint, snapPlanPoint, snapPointer, snapWallShift, wallSpans } from "@/lib/geometry";
import { parseProjectFile } from "@/lib/storage";
import { hitTest } from "@/lib/hit";
import { changeWallLength, moveVertex, translateWall, wallLength } from "@/lib/project";
import { findRooms } from "@/lib/rooms";
import type { Wall } from "@/lib/types";
import { lockedGestureEditsPlan } from "@/lib/view-lock";

function rect(w = 4000, h = 3000): Wall[] {
  return [
    { id: "s", a: { x: 0, y: 0 }, b: { x: w, y: 0 }, thickness: 240 },
    { id: "e", a: { x: w, y: 0 }, b: { x: w, y: h }, thickness: 240 },
    { id: "n", a: { x: w, y: h }, b: { x: 0, y: h }, thickness: 240 },
    { id: "w", a: { x: 0, y: h }, b: { x: 0, y: 0 }, thickness: 240 },
  ];
}

describe("view lock", () => {
  it("blocks drawing and moving geometry, and still allows a pan on empty space", () => {
    expect(lockedGestureEditsPlan("wall", null, false)).toBe(true);
    expect(lockedGestureEditsPlan("door", "wall", false)).toBe(true);
    expect(lockedGestureEditsPlan("dimension", null, false)).toBe(true);
    expect(lockedGestureEditsPlan("multi", null, false)).toBe(true);
    expect(lockedGestureEditsPlan("select", "wall", false)).toBe(true);
    expect(lockedGestureEditsPlan("select", "vertex", false)).toBe(true);
    expect(lockedGestureEditsPlan("select", "opening", false)).toBe(true);
    expect(lockedGestureEditsPlan("select", "fixture", false)).toBe(true);
    expect(lockedGestureEditsPlan("select", "balcony", false)).toBe(true);
    expect(lockedGestureEditsPlan("select", null, true)).toBe(true);
    expect(lockedGestureEditsPlan("select", null, false)).toBe(false);
    expect(lockedGestureEditsPlan("select", "room", false)).toBe(false);
  });
});

describe("format and snap", () => {
  it("shows meters with two decimals", () => {
    expect(formatMeters(3600)).toBe("3.60m");
    expect(formatMeters(240)).toBe("0.24m");
  });

  it("snaps a gap to the nearest tenth of a meter from the existing wall, not the page grid", () => {
    const walls = [{ id: "left", a: { x: 90, y: 0 }, b: { x: 90, y: 8000 } }];
    expect(snapAxisToParallel({ x: 3600, y: 2000 }, walls, 100, "x")).toBe(3590);
    const shifted = snapWallShift(
      { id: "inner", a: { x: 3500, y: 0 }, b: { x: 3500, y: 2400 } },
      [...walls, { id: "inner", a: { x: 3500, y: 0 }, b: { x: 3500, y: 2400 } }],
      { x: 100, y: 40 },
      100,
    );
    expect(shifted.x).toBe(90);
    expect(shifted.y).toBe(0);
  });

  it("snaps the cursor onto a corner before a wall is started", () => {
    const walls = [{ a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } }];
    const snapped = snapPlanPoint({ x: 80, y: 60 }, walls, 100, 0.05);
    expect(snapped.kind).toBe("endpoint");
    expect(snapped.point).toEqual({ x: 0, y: 0 });
  });

  it("keeps a freehand wall diagonal instead of forcing a right angle", () => {
    const snapped = snapPointer({ x: 340, y: 280 }, 100, 0.05, [], null);
    expect(snapped.point).toEqual({ x: 300, y: 300 });
  });

  it("locks a new wall to a right angle and the grid", () => {
    const horizontal = snapPointer({ x: 3480, y: 260 }, 100, 0.05, [], { x: 0, y: 0 });
    expect(horizontal.point).toEqual({ x: 3500, y: 0 });
    const vertical = snapPointer({ x: 180, y: 3620 }, 100, 0.05, [], { x: 0, y: 0 });
    expect(vertical.point).toEqual({ x: 0, y: 3600 });
  });

  it("joins an existing corner exactly", () => {
    const guides = [{ a: { x: 0, y: 0 }, b: { x: 3600, y: 0 } }];
    const snapped = snapPointer({ x: 3680, y: 80 }, 100, 0.05, guides, { x: 3600, y: 3000 });
    expect(snapped.point).toEqual({ x: 3600, y: 0 });
    expect(snapped.kind).toBe("endpoint");
  });

  it("snaps the free end onto a corner the finger is near, even off the right angle", () => {
    const guides = [{ a: { x: 3000, y: 500 }, b: { x: 3000, y: 3000 } }];
    const snapped = snapPointer({ x: 2920, y: 620 }, 100, 0.05, guides, { x: 0, y: 0 });
    expect(snapped.point).toEqual({ x: 3000, y: 500 });
    expect(snapped.kind).toBe("endpoint");
  });

  it("jumps along a right-angle line onto a corner just ahead of the finger", () => {
    const guides = [{ a: { x: 0, y: 0 }, b: { x: 0, y: 4000 } }];
    const snapped = snapPointer({ x: 180, y: 200 }, 100, 0.04, guides, { x: 0, y: 4000 });
    expect(snapped.point).toEqual({ x: 0, y: 0 });
    expect(snapped.kind).toBe("endpoint");
  });

  it("keeps a 400 mm wall when another corner is 1.20 m from the start", () => {
    const guides = [{ a: { x: 0, y: 0 }, b: { x: 0, y: 1200 } }];
    const ortho = snapPointer({ x: 30, y: 800 }, 100, 0.04, guides, { x: 0, y: 1200 });
    expect(ortho.kind).not.toBe("endpoint");
    expect(ortho.point).toEqual({ x: 0, y: 800 });
    const diagonal = snapPlanPoint({ x: 0, y: 800 }, guides, 100, 0.04, { x: 0, y: 1200 });
    expect(diagonal.kind).not.toBe("endpoint");
    expect(diagonal.point).toEqual({ x: 0, y: 800 });
  });
});

describe("offset dimensions", () => {
  it("labels each side of a wall that another wall joins in the middle", () => {
    const top = { a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } };
    const stem = { a: { x: 3500, y: 0 }, b: { x: 3500, y: 2200 } };
    const spans = wallSpans(top, [stem]);
    expect(spans.map((span) => Math.round(span.length))).toEqual([3500, 4500]);
  });

  it("splits a diagonal wall where another wall crosses it", () => {
  const diagonal = { a: { x: 0, y: 0 }, b: { x: 4000, y: 4000 } };
  const bar = { a: { x: 0, y: 4000 }, b: { x: 4000, y: 0 } };
  const spans = wallSpans(diagonal, [bar]);
  expect(spans).toHaveLength(2);
  expect(spans[0].length).toBeCloseTo(Math.hypot(2000, 2000));
  expect(spans[1].length).toBeCloseTo(Math.hypot(2000, 2000));
});

it("labels every piece when several walls join one wall", () => {
  const top = { a: { x: 0, y: 0 }, b: { x: 9000, y: 0 } };
  const spans = wallSpans(top, [
    { a: { x: 3000, y: 0 }, b: { x: 3000, y: 2000 } },
    { a: { x: 6000, y: 0 }, b: { x: 6000, y: 2000 } },
  ]);
  expect(spans.map((span) => Math.round(span.length))).toEqual([3000, 3000, 3000]);
  expect(spans.map((span) => formatMeters(span.length))).toEqual(["3.00m", "3.00m", "3.00m"]);
});

it("does not split a wall where another wall only meets its end", () => {
    const top = { a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } };
    const side = { a: { x: 0, y: 0 }, b: { x: 0, y: 3000 } };
    expect(wallSpans(top, [side])).toHaveLength(1);
    expect(Math.round(wallSpans(top, [side])[0].length)).toBe(8000);
  });

  it("shows the gap to the nearest parallel wall on each side", () => {
    const walls = [
      { id: "left", a: { x: 0, y: 0 }, b: { x: 0, y: 8000 } },
      { id: "right", a: { x: 8000, y: 0 }, b: { x: 8000, y: 8000 } },
      { id: "hang", a: { x: 2400, y: 0 }, b: { x: 2400, y: 2400 } },
    ];
    const dims = parallelOffsets(walls[2], walls).map((dim) => dim.distance).sort((a, b) => a - b);
    expect(dims).toEqual([2400, 5600]);
  });

  it("ignores a parallel wall that does not sit beside this one", () => {
    const walls = [
      { id: "left", a: { x: 0, y: 0 }, b: { x: 0, y: 8000 } },
      { id: "hang", a: { x: 2400, y: 0 }, b: { x: 2400, y: 2400 } },
      { id: "below", a: { x: 1000, y: 5000 }, b: { x: 1000, y: 7000 } },
    ];
    const dims = parallelOffsets(walls[1], walls);
    expect(dims).toHaveLength(1);
    expect(dims[0]?.distance).toBe(2400);
  });
});

describe("rooms", () => {
  it("finds one rectangle", () => {
    const rooms = findRooms(rect());
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(12_000_000, -2);
  });

  it("splits a T-junction into two rooms", () => {
    const walls = [
      ...rect(),
      { id: "m", a: { x: 2000, y: 0 }, b: { x: 2000, y: 3000 }, thickness: 240 },
    ];
    const rooms = findRooms(walls);
    expect(rooms).toHaveLength(2);
    const areas = rooms.map((room) => room.area).sort((a, b) => a - b);
    expect(areas[0]).toBeCloseTo(6_000_000, -2);
    expect(areas[1]).toBeCloseTo(6_000_000, -2);
  });

  it("ignores an open chain and a dangling spur", () => {
    expect(findRooms(rect().slice(0, 3))).toHaveLength(0);
    const spur = [
      ...rect(),
      { id: "spur", a: { x: 2000, y: 0 }, b: { x: 2000, y: 1200 }, thickness: 240 },
    ];
    expect(findRooms(spur)).toHaveLength(1);
  });

  it("welds a corner that misses by a few centimeters", () => {
    const walls = rect();
    walls[1] = { ...walls[1], a: { x: 4030, y: 0 } };
    walls[0] = { ...walls[0], b: { x: 4000, y: 0 } };
    expect(findRooms(walls)).toHaveLength(1);
  });

  it("keeps example doors and windows on the walls", () => {
    const project = createExampleProject();
    for (const floor of project.floors) {
      for (const opening of floor.openings) {
        const wall = floor.walls.find((item) => item.id === opening.wallId);
        expect(wall).toBeTruthy();
        const length = Math.hypot(wall!.b.x - wall!.a.x, wall!.b.y - wall!.a.y);
        expect(opening.offset - opening.width / 2).toBeGreaterThanOrEqual(100);
        expect(opening.offset + opening.width / 2).toBeLessThanOrEqual(length - 100);
        expect(opening.sill + opening.height).toBeLessThanOrEqual(floor.storyHeight - 80);
      }
      for (let i = 0; i < floor.openings.length; i++) {
        for (let j = i + 1; j < floor.openings.length; j++) {
          const a = floor.openings[i];
          const b = floor.openings[j];
          if (a.wallId !== b.wallId) continue;
          const gap = Math.abs(a.offset - b.offset) - a.width / 2 - b.width / 2;
          expect(gap).toBeGreaterThanOrEqual(100);
        }
      }
    }
  });

  it("reads the example house", () => {
    const project = createExampleProject();
    const ground = findRooms(project.floors[0].walls);
    const upper = findRooms(project.floors[1].walls);
    expect(ground).toHaveLength(5);
    expect(upper).toHaveLength(3);
    expect(ground.reduce((sum, room) => sum + room.area, 0)).toBeCloseTo(97_200_000, -2);
    expect(upper.reduce((sum, room) => sum + room.area, 0)).toBeCloseTo(97_200_000, -2);
  });
});

describe("edits keep a rectangular house square", () => {
  it("stretches only the selected wall when several walls meet at that end", () => {
    const next = moveVertex(rect(), { x: 4000, y: 0 }, { x: 5200, y: 0 }, "s");
    const byId = Object.fromEntries(next.map((wall) => [wall.id, wall]));
    expect(byId.s.b).toEqual({ x: 5200, y: 0 });
    expect(byId.e.a).toEqual({ x: 4000, y: 0 });
    expect(byId.e.b).toEqual({ x: 4000, y: 3000 });
    expect(wallLength(byId.s)).toBeCloseTo(5200, 0);
  });

  it("prefers the selected wall when two endpoints sit on the same point", () => {
    const floor = {
      level: 1 as const,
      storyHeight: 3000,
      walls: rect(),
      openings: [],
      labels: [],
      dimensions: [],
      fixtures: [],
      balconies: [],
    };
    const hit = hitTest({ x: 4030, y: 20 }, floor, [], 0.05, { vertices: true, preferWallId: "e" });
    expect(hit).toEqual({ type: "vertex", point: { x: 4000, y: 0 }, wallId: "e" });
    const nearerNeighbor = hitTest({ x: 70, y: 10 }, {
      ...floor,
      walls: [
        { id: "v", a: { x: 0, y: 0 }, b: { x: 0, y: 5600 }, thickness: 240 },
        { id: "h", a: { x: 80, y: 0 }, b: { x: 4500, y: 0 }, thickness: 240 },
      ],
    }, [], 0.05, { vertices: true, preferWallId: "v" });
    expect(nearerNeighbor).toEqual({ type: "vertex", point: { x: 0, y: 0 }, wallId: "v" });
  });

  it("lengthens one side by sliding the connected end wall", () => {
    const next = changeWallLength(rect(), "s", 5000);
    expect(next).not.toBeNull();
    const byId = Object.fromEntries(next!.map((wall) => [wall.id, wall]));
    expect(wallLength(byId.s)).toBeCloseTo(5000, 0);
    expect(byId.e.a.x).toBeCloseTo(5000, 0);
    expect(byId.e.b.x).toBeCloseTo(5000, 0);
    expect(byId.n.a.x).toBeCloseTo(5000, 0);
    expect(byId.w.a).toEqual({ x: 0, y: 3000 });
    expect(findRooms(next!)).toHaveLength(1);
  });

  it("moves a wall sideways without tilting the corners", () => {
    const next = translateWall(rect(), "s", { x: 0, y: 500 });
    expect(next).not.toBeNull();
    const byId = Object.fromEntries(next!.map((wall) => [wall.id, wall]));
    expect(byId.s.a.y).toBeCloseTo(500, 0);
    expect(byId.s.b.y).toBeCloseTo(500, 0);
    expect(byId.e.a).toEqual({ x: 4000, y: 500 });
    expect(byId.w.b).toEqual({ x: 0, y: 500 });
    expect(Math.abs(signedArea(findRooms(next!)[0].polygon))).toBeCloseTo(4000 * 2500, -2);
  });
});

describe("manual dimensions", () => {
  it("snaps a dimension point to a corner and to a T-junction", () => {
    const walls = [
      { a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } },
      { a: { x: 3500, y: 0 }, b: { x: 3500, y: 2200 } },
    ];
    const corner = snapDimensionPoint({ x: 70, y: 40 }, walls, 100, 0.05);
    expect(corner.kind).toBe("endpoint");
    expect(corner.point).toEqual({ x: 0, y: 0 });
    const junction = snapDimensionPoint({ x: 3480, y: 30 }, walls, 100, 0.05);
    expect(junction.kind).toBe("endpoint");
    expect(junction.point).toEqual({ x: 3500, y: 0 });
  });

  it("snaps a dimension point onto a wall at a tenth of a meter", () => {
    const walls = [{ a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } }];
    const snapped = snapDimensionPoint({ x: 4120, y: 180 }, walls, 100, 0.05);
    expect(snapped.kind).toBe("wall");
    expect(snapped.point).toEqual({ x: 4100, y: 0 });
    expect(formatMeters(snapped.point.x)).toBe("4.10m");
  });

  it("snaps a dimension point to where two walls cross", () => {
    const walls = [
      { a: { x: 0, y: 0 }, b: { x: 4000, y: 4000 } },
      { a: { x: 0, y: 4000 }, b: { x: 4000, y: 0 } },
    ];
    const snapped = snapDimensionPoint({ x: 2100, y: 1900 }, walls, 100, 0.05);
    expect(snapped.kind).toBe("endpoint");
    expect(snapped.point.x).toBe(2000);
    expect(snapped.point.y).toBe(2000);
  });

  it("keeps manual dimensions in a saved plan and still opens an older plan", () => {
    const project = createExampleProject();
    project.floors[0].dimensions = [{ id: "d1", a: { x: 0, y: 0 }, b: { x: 3500, y: 0 } }];
    const loaded = parseProjectFile(JSON.stringify({ app: "cunju-caotu", version: 1, project }));
    expect(loaded.floors[0].dimensions).toEqual([{ id: "d1", a: { x: 0, y: 0 }, b: { x: 3500, y: 0 } }]);
    expect(formatMeters(3500)).toBe("3.50m");
    const legacy = JSON.parse(JSON.stringify({ app: "cunju-caotu", version: 1, project })) as {
      project: { floors: { dimensions?: unknown }[] };
    };
    delete legacy.project.floors[0].dimensions;
    delete legacy.project.floors[1].dimensions;
    const old = parseProjectFile(JSON.stringify(legacy));
    expect(old.floors[0].dimensions).toEqual([]);
    expect(old.floors[0].walls.length).toBeGreaterThan(0);
  });
});

describe("building area", () => {
  const shell = (split: boolean): Wall[] => {
    const walls: Wall[] = [
      { id: "s", a: { x: 0, y: 0 }, b: { x: 8000, y: 0 }, thickness: 240 },
      { id: "e", a: { x: 8000, y: 0 }, b: { x: 8000, y: 6000 }, thickness: 240 },
      { id: "n", a: { x: 8000, y: 6000 }, b: { x: 0, y: 6000 }, thickness: 240 },
      { id: "w", a: { x: 0, y: 6000 }, b: { x: 0, y: 0 }, thickness: 240 },
    ];
    if (split) walls.push({ id: "m", a: { x: 4000, y: 0 }, b: { x: 4000, y: 6000 }, thickness: 240 });
    return walls;
  };

  it("measures a closed floor out to the outside of the exterior walls", () => {
    const centerline = 8000 * 6000;
    const outside = centerline + 2 * (8000 + 6000) * 120;
    expect(buildingAreaMm2(shell(false))).toBeCloseTo(outside, -2);
    expect(buildingAreaMm2(shell(true))).toBeCloseTo(outside, -2);
  });
});

describe("fixtures", () => {
  it("keeps a rotated sofa footprint under the cursor that sits on it", () => {
    const sofa = {
      id: "s",
      kind: "sofa" as const,
      x: 1000,
      y: 2000,
      rotation: Math.PI / 2,
      width: 2100,
      depth: 900,
      height: 820,
    };
    expect(pointInFixture({ x: 1000, y: 2000 }, sofa)).toBe(true);
    expect(pointInFixture({ x: 1000, y: 2000 + 800 }, sofa)).toBe(true);
    expect(pointInFixture({ x: 1000 - 800, y: 2000 }, sofa)).toBe(false);
  });

  it("puts a cabinet's back against a nearby wall and keeps a tall height", () => {
    const walls = [{ id: "n", a: { x: 0, y: 0 }, b: { x: 6000, y: 0 }, thickness: 240 }];
    const pose = fixturePose("cabinet", { x: 3000, y: 200 }, walls, 100, { width: 1800, depth: 600, height: 2400 });
    expect(pose.y).toBeGreaterThan(100);
    expect(pose.height).toBe(2400);
  });

  it("projects a balcony out from the wall you drag away from", () => {
    const walls = [{ id: "s", a: { x: 0, y: 0 }, b: { x: 8000, y: 0 }, thickness: 240 }];
    const draft = balconyDraft({ x: 2000, y: 40 }, { x: 5000, y: 1200 }, walls);
    expect(draft).not.toBeNull();
    expect(draft!.depth).toBeGreaterThanOrEqual(500);
    expect(Math.round(draft!.a.y)).toBe(0);
    expect(draft!.side).toBe(1);
  });

  it("resizes a rotated stair from one corner and keeps the opposite corner", () => {
    const stair = {
      id: "st",
      kind: "stair" as const,
      x: 2000,
      y: 2000,
      rotation: Math.PI / 2,
      width: 1100,
      depth: 3200,
      height: 3000,
    };
    const before = fixtureCorners(stair)[0];
    const dragged = fixtureCorners(stair)[2];
    const next = resizeFixture(stair, 2, { x: dragged.x - 400, y: dragged.y + 500 }, 100);
    const after = fixtureCorners(next)[0];
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThanOrEqual(1);
    expect(next.rotation).toBe(stair.rotation);
    expect(next.height).toBe(3000);
    expect(next.width).toBeGreaterThan(stair.width);
    expect(next.depth).toBeGreaterThan(stair.depth);
    expect(next.width % 100).toBe(0);
    expect(next.depth % 100).toBe(0);
  });

  it("will not collapse a stool below its minimum footprint", () => {
    const stool = {
      id: "so",
      kind: "stool" as const,
      x: 0,
      y: 0,
      rotation: 0,
      width: 400,
      depth: 400,
      height: 450,
    };
    const anchor = fixtureCorners(stool)[0];
    const next = resizeFixture(stool, 2, { x: anchor.x + 20, y: anchor.y + 20 }, 100);
    expect(next.width).toBeGreaterThanOrEqual(250);
    expect(next.depth).toBeGreaterThanOrEqual(250);
    expect(next.height).toBe(450);
  });

  it("resizes an attached balcony along the wall and outward", () => {
    const walls = [{ id: "s", a: { x: 0, y: 0 }, b: { x: 8000, y: 0 }, thickness: 240 }];
    const balcony = {
      id: "bal",
      a: { x: 1000, y: 0 },
      b: { x: 4000, y: 0 },
      depth: 1200,
      side: 1 as const,
      railing: 1100,
    };
    const anchor = balconyQuad(balcony)[0];
    const next = resizeBalcony(balcony, 2, { x: 5500, y: 1600 }, 100, walls);
    const kept = balconyQuad(next)[0];
    expect(Math.hypot(kept.x - anchor.x, kept.y - anchor.y)).toBeLessThanOrEqual(1);
    expect(next.a.y).toBe(0);
    expect(next.b.y).toBe(0);
    expect(next.b.x).toBeGreaterThan(balcony.b.x);
    expect(next.depth).toBe(1600);
    expect(next.railing).toBe(1100);
    expect(next.side).toBe(1);
  });

  it("keeps balcony depth when the wall-side corner moves along the wall", () => {
    const walls = [{ id: "s", a: { x: 0, y: 0 }, b: { x: 8000, y: 0 }, thickness: 240 }];
    const balcony = {
      id: "bal",
      a: { x: 1000, y: 0 },
      b: { x: 4000, y: 0 },
      depth: 1200,
      side: 1 as const,
      railing: 900,
    };
    const next = resizeBalcony(balcony, 1, { x: 5200, y: 400 }, 100, walls);
    expect(next.depth).toBe(1200);
    expect(next.a.x).toBe(1000);
    expect(next.b.x).toBe(5200);
    expect(next.a.y).toBe(0);
    expect(next.railing).toBe(900);
  });

  it("leaves a table on the grid instead of sticking it to a wall", () => {
    const walls = [{ id: "n", a: { x: 0, y: 0 }, b: { x: 6000, y: 0 }, thickness: 240 }];
    const pose = fixturePose("table", { x: 3000, y: 200 }, walls, 100, { width: 1400, depth: 800, height: 750 });
    expect(pose.x).toBe(3000);
    expect(pose.y).toBe(200);
    expect(pose.height).toBe(750);
  });

  it("still opens a plan that has no furniture", () => {
    const project = createExampleProject();
    const raw = JSON.parse(JSON.stringify({ app: "cunju-caotu", version: 1, project })) as {
      project: { floors: { fixtures?: unknown }[] };
    };
    delete raw.project.floors[0].fixtures;
    delete raw.project.floors[1].fixtures;
    const loaded = parseProjectFile(JSON.stringify(raw));
    expect(loaded.floors[0].fixtures).toEqual([]);
  });
});

describe("inset", () => {
  it("shrinks a square toward its middle", () => {
    const poly = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
    ];
    const inset = insetPolygon(poly, 100);
    expect(inset).not.toBeNull();
    expect(Math.abs(signedArea(inset!))).toBeCloseTo(800 * 800, -2);
  });
});
