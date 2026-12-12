import { describe, expect, it } from "vitest";
import { toolAfterSpace, wallIdForModifierClick } from "@/lib/keys";
import { replaceFavoriteProject, type Favorite } from "@/lib/storage";
import { parseProjectFile } from "@/lib/storage";
import { buildStairBox, stairLayout, stairSteps, STAIR_PARTS } from "@/lib/stair";
import { createEmptyProject } from "@/lib/project";

describe("favorites overwrite", () => {
  it("replaces the stored drawing and keeps the id and name", () => {
    const original = createEmptyProject();
    const favorites: Favorite[] = [{ id: "fav-1", name: "无阳台", savedAt: 10, project: original }];
    const next = createEmptyProject();
    next.activeFloor = 2;
    const updated = replaceFavoriteProject(favorites, "fav-1", next, 99);
    expect(updated?.[0].id).toBe("fav-1");
    expect(updated?.[0].name).toBe("无阳台");
    expect(updated?.[0].savedAt).toBe(99);
    expect(updated?.[0].project.activeFloor).toBe(2);
    expect(updated?.[0].project).not.toBe(next);
    expect(replaceFavoriteProject(favorites, "missing", next, 1)).toBeNull();
  });
});

describe("keyboard", () => {
  it("uses space to swap wall and move, and any other tool back to wall", () => {
    expect(toolAfterSpace("wall")).toBe("select");
    expect(toolAfterSpace("select")).toBe("wall");
    expect(toolAfterSpace("door")).toBe("wall");
    expect(toolAfterSpace("stair")).toBe("wall");
  });

  it("counts a wall endpoint as that wall", () => {
    expect(wallIdForModifierClick({ type: "wall", id: "w1" })).toBe("w1");
    expect(wallIdForModifierClick({ type: "vertex", wallId: "w2" })).toBe("w2");
    expect(wallIdForModifierClick({ type: "room" })).toBeNull();
    expect(wallIdForModifierClick(null)).toBeNull();
  });
});

describe("double-run stair", () => {
  it("uses a 1.2 m landing and a 2.7 m flight for a new stair", () => {
    const box = buildStairBox({ ...STAIR_PARTS, height: 3000 });
    expect(box.flightWidth).toBe(1100);
    expect(box.flightLength).toBe(2700);
    expect(box.landingDepth).toBe(1200);
    expect(box.width).toBe(1100 * 2 + 80);
    expect(box.depth).toBe(2700 + 1200);
    const layout = stairLayout(box);
    expect(layout.overallWidth).toBe(box.width);
    expect(layout.overallDepth).toBe(box.depth);
    expect(layout.riser).toBeCloseTo(150, 5);
    expect(layout.riser).toBeLessThanOrEqual(170);
  });

  it("keeps an old straight stair inside its saved footprint", () => {
    const layout = stairLayout({ width: 1100, depth: 3200, height: 3000 });
    expect(layout.overallWidth).toBe(1100);
    expect(layout.overallDepth).toBe(3200);
    expect(layout.flightLength + layout.landingDepth).toBeCloseTo(3200, 5);
    expect(layout.riser).toBeLessThanOrEqual(170);
  });

  it("parses an old stair that has no flight fields", () => {
    const project = parseProjectFile(JSON.stringify({
      app: "cunju-caotu",
      version: 1,
      project: {
        activeFloor: 1,
        floors: [{
          level: 1,
          storyHeight: 3000,
          walls: [],
          fixtures: [{ id: "s", kind: "stair", x: 100, y: 200, rotation: 0, width: 1100, depth: 3200, height: 3000 }],
        }],
      },
    }));
    const stair = project.floors[0].fixtures[0];
    expect(stair.width).toBe(1100);
    expect(stair.depth).toBe(3200);
    expect(stair.flightWidth).toBeUndefined();
    const steps = stairSteps(2800);
    expect(steps.riser).toBeLessThanOrEqual(170);
    expect(steps.total % 2).toBe(0);
  });
});
