import { projectPoint, snapValue } from "@/lib/geometry";
import { stairLayout } from "@/lib/stair";
import { FIXTURE_DEFAULTS, FIXTURE_LABEL, type Fixture, type FixtureKind, type Point, type Wall } from "@/lib/types";

export function isFixtureKind(value: string): value is FixtureKind {
  return value in FIXTURE_LABEL;
}

const RANGE: Record<FixtureKind, { width: [number, number]; depth: [number, number]; height: [number, number] }> = {
  stair: { width: [700, 5200], depth: [1400, 9000], height: [800, 4500] },
  cabinet: { width: [400, 4800], depth: [300, 1200], height: [400, 4500] },
  sofa: { width: [1200, 3600], depth: [700, 1400], height: [400, 1400] },
  table: { width: [600, 3200], depth: [400, 1800], height: [400, 1200] },
  stool: { width: [250, 900], depth: [250, 900], height: [250, 900] },
  bed: { width: [800, 2400], depth: [1200, 2400], height: [200, 1200] },
};

const BACK_TO_WALL: Record<FixtureKind, boolean> = {
  stair: true,
  cabinet: true,
  sofa: true,
  bed: true,
  table: false,
  stool: false,
};

export function clampFixtureSize(
  kind: FixtureKind,
  size: { width: number; depth: number; height: number },
): { width: number; depth: number; height: number } {
  const range = RANGE[kind];
  return {
    width: clamp(size.width, range.width[0], range.width[1]),
    depth: clamp(size.depth, range.depth[0], range.depth[1]),
    height: clamp(size.height, range.height[0], range.height[1]),
  };
}

export function snapAngle(radians: number): number {
  const step = Math.PI / 12;
  const turned = Math.round(radians / step) * step;
  return ((turned % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
}

export function fixtureAxes(rotation: number): { x: Point; y: Point } {
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  return {
    x: { x: c, y: s },
    y: { x: -s, y: c },
  };
}

export function fixtureLocal(point: Point, fixture: Pick<Fixture, "x" | "y" | "rotation">): Point {
  const axis = fixtureAxes(fixture.rotation);
  const dx = point.x - fixture.x;
  const dy = point.y - fixture.y;
  return {
    x: dx * axis.x.x + dy * axis.x.y,
    y: dx * axis.y.x + dy * axis.y.y,
  };
}

export function pointInFixture(point: Point, fixture: Fixture, pad = 0): boolean {
  const local = fixtureLocal(point, fixture);
  return Math.abs(local.x) <= fixture.width / 2 + pad && Math.abs(local.y) <= fixture.depth / 2 + pad;
}

const CORNER_SIGN = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
] as const;

export function fixtureCorners(fixture: Pick<Fixture, "x" | "y" | "rotation" | "width" | "depth">): Point[] {
  const axis = fixtureAxes(fixture.rotation);
  return CORNER_SIGN.map((sign) => ({
    x: fixture.x + axis.x.x * sign.x * fixture.width / 2 + axis.y.x * sign.y * fixture.depth / 2,
    y: fixture.y + axis.x.y * sign.x * fixture.width / 2 + axis.y.y * sign.y * fixture.depth / 2,
  }));
}

/** Resize the footprint from one corner. The opposite corner stays put; height and rotation stay. */
export function resizeFixture(fixture: Fixture, corner: number, pointer: Point, grid: number): Fixture {
  const sign = CORNER_SIGN[corner];
  if (!sign) return fixture;
  const anchorSign = { x: -sign.x, y: -sign.y };
  const axis = fixtureAxes(fixture.rotation);
  const ax = fixture.x + axis.x.x * anchorSign.x * fixture.width / 2 + axis.y.x * anchorSign.y * fixture.depth / 2;
  const ay = fixture.y + axis.x.y * anchorSign.x * fixture.width / 2 + axis.y.y * anchorSign.y * fixture.depth / 2;
  const dx = pointer.x - ax;
  const dy = pointer.y - ay;
  const alongWidth = sign.x * (dx * axis.x.x + dy * axis.x.y);
  const alongDepth = sign.y * (dx * axis.y.x + dy * axis.y.y);
  const size = clampFixtureSize(fixture.kind, {
    width: snapValue(Math.max(0, alongWidth), grid),
    depth: snapValue(Math.max(0, alongDepth), grid),
    height: fixture.height,
  });
  const next: Fixture = {
    ...fixture,
    x: Math.round(ax + axis.x.x * sign.x * size.width / 2 + axis.y.x * sign.y * size.depth / 2),
    y: Math.round(ay + axis.x.y * sign.x * size.width / 2 + axis.y.y * sign.y * size.depth / 2),
    width: size.width,
    depth: size.depth,
    height: fixture.height,
    rotation: fixture.rotation,
  };
  if (fixture.kind !== "stair") return next;
  const laid = stairLayout(next);
  return {
    ...next,
    flightWidth: Math.round(laid.flightWidth),
    flightLength: Math.round(laid.flightLength),
    landingDepth: Math.round(laid.landingDepth),
  };
}

export function rotateHandlePoint(fixture: Pick<Fixture, "x" | "y" | "rotation" | "depth">): Point {
  const axis = fixtureAxes(fixture.rotation);
  const reach = fixture.depth / 2 + 380;
  return { x: fixture.x + axis.y.x * reach, y: fixture.y + axis.y.y * reach };
}

export function angleFromHandle(center: Point, pointer: Point): number {
  const dx = pointer.x - center.x;
  const dy = pointer.y - center.y;
  if (dx * dx + dy * dy < 1) return 0;
  return snapAngle(Math.atan2(-dx, dy));
}

/** Place a footprint. Near a wall, the back sits against that wall. */
export function fixturePose(
  kind: FixtureKind,
  raw: Point,
  walls: Wall[],
  grid: number,
  size: { width: number; depth: number; height: number; flightWidth?: number; flightLength?: number; landingDepth?: number },
): Omit<Fixture, "id" | "kind"> {
  const fitted = clampFixtureSize(kind, size.width ? size : FIXTURE_DEFAULTS[kind]);
  let x = snapValue(raw.x, grid);
  let y = snapValue(raw.y, grid);
  let rotation = 0;
  let nearest: { gap: number; point: Point; normal: Point; thickness: number } | null = null;
  const pose = (): Omit<Fixture, "id" | "kind"> => ({
    x,
    y,
    rotation,
    width: fitted.width,
    depth: fitted.depth,
    height: fitted.height,
    ...(kind === "stair"
      ? {
          flightWidth: size.flightWidth,
          flightLength: size.flightLength,
          landingDepth: size.landingDepth,
        }
      : {}),
  });
  if (!BACK_TO_WALL[kind]) return pose();
  for (const wall of walls) {
    const projected = projectPoint(raw, wall.a, wall.b);
    if (projected.t <= 0.04 || projected.t >= 0.96 || projected.dist > 560) continue;
    if (nearest && projected.dist >= nearest.gap) continue;
    const dx = wall.b.x - wall.a.x;
    const dy = wall.b.y - wall.a.y;
    const length = Math.hypot(dx, dy) || 1;
    let nx = -dy / length;
    let ny = dx / length;
    const side = (raw.x - projected.point.x) * nx + (raw.y - projected.point.y) * ny;
    if (side < 0) {
      nx = -nx;
      ny = -ny;
    }
    nearest = { gap: projected.dist, point: projected.point, normal: { x: nx, y: ny }, thickness: wall.thickness };
  }
  if (nearest) {
    const offset = nearest.thickness / 2 + fitted.depth / 2 + 30;
    x = Math.round(nearest.point.x + nearest.normal.x * offset);
    y = Math.round(nearest.point.y + nearest.normal.y * offset);
    rotation = snapAngle(Math.atan2(-nearest.normal.x, nearest.normal.y));
  }
  return pose();
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}
