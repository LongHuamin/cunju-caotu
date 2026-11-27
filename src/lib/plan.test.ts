import { describe, expect, it } from "vitest";
import { createExampleProject } from "@/lib/example";
import { formatMeters, insetPolygon, signedArea, snapPointer } from "@/lib/geometry";
import { changeWallLength, translateWall, wallLength } from "@/lib/project";
import { findRooms } from "@/lib/rooms";
import type { Wall } from "@/lib/types";

function rect(w = 4000, h = 3000): Wall[] {
  return [
    { id: "s", a: { x: 0, y: 0 }, b: { x: w, y: 0 }, thickness: 240 },
    { id: "e", a: { x: w, y: 0 }, b: { x: w, y: h }, thickness: 240 },
    { id: "n", a: { x: w, y: h }, b: { x: 0, y: h }, thickness: 240 },
    { id: "w", a: { x: 0, y: h }, b: { x: 0, y: 0 }, thickness: 240 },
  ];
}

describe("format and snap", () => {
  it("shows meters with two decimals", () => {
    expect(formatMeters(3600)).toBe("3.60m");
    expect(formatMeters(240)).toBe("0.24m");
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
