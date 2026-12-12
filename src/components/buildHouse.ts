import * as THREE from "three";
import { balconyOpenEdges, balconyQuad } from "@/lib/balcony";
import { stairLayout } from "@/lib/stair";
import { boundsOfWalls, colorForKey, dist, formatArea, formatMeters, insetPolygon, projectPoint, wallSpans } from "@/lib/geometry";
import { floorLabel, roomDisplayName } from "@/lib/project";
import { findRooms } from "@/lib/rooms";
import { ROOM_COLORS, type Balcony, type Fixture, type FloorPlan, type Opening, type Point, type Project, type Wall } from "@/lib/types";

const M = 0.001;
const FONT = '"PingFang SC","Noto Sans SC","Microsoft YaHei","WenQuanYi Micro Hei",sans-serif';
const BRICK_LENGTH = 0.24;
const BRICK_COURSES = 0.126;

export function buildHouse(project: Project, floorsMode: "all" | number, showDimensions = true): THREE.Group {
  const root = new THREE.Group();
  const structure = new THREE.Group();
  structure.name = "structure";
  const ordered = [...project.floors].sort((a, b) => a.level - b.level);
  const isolate = typeof floorsMode === "number" && ordered.some((floor) => floor.level === floorsMode)
    ? floorsMode
    : null;
  const visible = ordered.filter((floor) => floor.walls.length > 0 && (isolate == null || floor.level === isolate));
  if (visible.length === 0) return root;

  const bounds = boundsOfWalls(visible.flatMap((floor) => floor.walls), 0);
  const cx = ((bounds.minX + bounds.maxX) / 2) * M;
  const cz = ((bounds.minY + bounds.maxY) / 2) * M;
  const width = (bounds.maxX - bounds.minX) * M + 0.8;
  const depth = (bounds.maxY - bounds.minY) * M + 0.8;

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(36, width + 16), Math.max(36, depth + 16)),
    new THREE.MeshLambertMaterial({ color: "#d5e4d2" }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, -0.18, cz);
  root.add(ground);

  const grid = new THREE.GridHelper(Math.max(30, width + 8), 30, "#b7c9b4", "#e7f1e4");
  grid.position.set(cx, -0.17, cz);
  root.add(grid);

  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.12, depth),
    new THREE.MeshLambertMaterial({ color: "#c4b49f" }),
  );
  foundation.position.set(cx, -0.06, cz);
  structure.add(foundation);

  const elevationOf = new Map<number, number>();
  let cursor = 0;
  for (const floor of ordered) {
    elevationOf.set(floor.level, cursor);
    cursor += floor.storyHeight * M;
  }
  const seenLengths = new Set<string>();
  for (const floor of ordered) {
    if (floor.walls.length === 0) continue;
    const elevation = elevationOf.get(floor.level) ?? 0;
    if (isolate != null && floor.level > isolate) continue;
    if (isolate != null && floor.level < isolate) continue;
    if (isolate != null && elevation > 0.02) addSupportBase(structure, floor, elevation);
    addFloor(structure, floor, elevation, showDimensions, seenLengths);
  }
  root.add(structure);
  return root;
}

function addSupportBase(root: THREE.Group, floor: FloorPlan, top: number) {
  const pad = averageHalfThickness(floor.walls);
  const bounds = boundsOfWalls(floor.walls, pad);
  const width = Math.max(0.2, (bounds.maxX - bounds.minX) * M);
  const depth = Math.max(0.2, (bounds.maxY - bounds.minY) * M);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, top, depth),
    new THREE.MeshLambertMaterial({ color: "#cfc6b8" }),
  );
  mesh.position.set(((bounds.minX + bounds.maxX) / 2) * M, top / 2, ((bounds.minY + bounds.maxY) / 2) * M);
  root.add(mesh);
}

function addFloor(
  root: THREE.Group,
  floor: FloorPlan,
  elevation: number,
  showDimensions: boolean,
  seenLengths: Set<string>,
) {
  const rooms = findRooms(floor.walls);
  if (floor.level > 1) addStoryBelt(root, floor, rooms, elevation);
  const insetBy = averageHalfThickness(floor.walls);
  const brick = brickMaterial();
  for (const room of rooms) {
    const polygon = insetPolygon(room.polygon, insetBy) ?? room.polygon;
    addSlab(root, polygon, colorForKey(room.key, ROOM_COLORS), elevation);
  }

  for (const wall of floor.walls) {
    addWall(root, wall, floor, elevation, brick);
  }
  for (const balcony of floor.balconies ?? []) {
    addBalconyMesh(root, balcony, floor.walls, elevation);
  }
  for (const fixture of floor.fixtures ?? []) {
    addFixture(root, fixture, floor.storyHeight, elevation);
  }
  if (showDimensions) addFloorDimensions(root, floor, rooms, elevation, seenLengths);

  const bounds = boundsOfWalls(floor.walls, 0);
  const tag = makeSprite(floorLabel(floor.level));
  tag.position.set(bounds.minX * M, elevation + floor.storyHeight * M * 0.55, bounds.minY * M - 0.55);
  root.add(tag);
}

function addStoryBelt(root: THREE.Group, floor: FloorPlan, rooms: ReturnType<typeof findRooms>, elevation: number) {
  const bounds = boundsOfWalls(floor.walls, 0);
  const center = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  const material = new THREE.MeshLambertMaterial({ color: "#efe6d6" });
  const plate = new THREE.MeshLambertMaterial({ color: "#e7dccb" });
  for (const edge of exteriorSegments(floor.walls, rooms, center)) {
    const dx = edge.b.x - edge.a.x;
    const dy = edge.b.y - edge.a.y;
    const length = Math.hypot(dx, dy) || 1;
    let nx = -dy / length;
    let ny = dx / length;
    const mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 };
    if (nx * (center.x - mid.x) + ny * (center.y - mid.y) > 0) {
      nx = -nx;
      ny = -ny;
    }
    const inner = edge.thickness / 2 - 30;
    const outer = edge.thickness / 2 + 150;
    const overhang = 160;
    const at = (along: number, offset: number) => ({
      x: edge.a.x + (dx / length) * along + nx * offset,
      y: edge.a.y + (dy / length) * along + ny * offset,
    });
    addPlanExtrude(root, [at(-overhang, inner), at(length + overhang, inner), at(length + overhang, outer), at(-overhang, outer)], material, elevation, 0.18);
  }
  for (const room of rooms) {
    addPlanExtrude(root, room.polygon, plate, elevation, 0.12);
  }
}

function exteriorSegments(
  walls: Wall[],
  rooms: ReturnType<typeof findRooms>,
  center: Point,
): { a: Point; b: Point; thickness: number }[] {
  if (rooms.length === 0) {
    const bounds = boundsOfWalls(walls, 0);
    const thickness = walls[0]?.thickness ?? 240;
    return [
      { a: { x: bounds.minX, y: bounds.minY }, b: { x: bounds.maxX, y: bounds.minY }, thickness },
      { a: { x: bounds.maxX, y: bounds.minY }, b: { x: bounds.maxX, y: bounds.maxY }, thickness },
      { a: { x: bounds.maxX, y: bounds.maxY }, b: { x: bounds.minX, y: bounds.maxY }, thickness },
      { a: { x: bounds.minX, y: bounds.maxY }, b: { x: bounds.minX, y: bounds.minY }, thickness },
    ];
  }
  const counts = new Map<string, { a: Point; b: Point; count: number }>();
  for (const room of rooms) {
    for (let index = 0; index < room.polygon.length; index += 1) {
      const a = room.polygon[index];
      const b = room.polygon[(index + 1) % room.polygon.length];
      const left = `${Math.round(a.x)},${Math.round(a.y)}`;
      const right = `${Math.round(b.x)},${Math.round(b.y)}`;
      const key = left < right ? `${left}|${right}` : `${right}|${left}`;
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { a, b, count: 1 });
    }
  }
  const segments: { a: Point; b: Point; thickness: number }[] = [];
  for (const edge of counts.values()) {
    if (edge.count !== 1 || dist(edge.a, edge.b) < 80) continue;
    segments.push({ ...edge, thickness: thicknessNear(edge.a, edge.b, walls, center) });
  }
  return segments;
}

function thicknessNear(a: Point, b: Point, walls: Wall[], _center: Point): number {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let best = 240;
  let bestDistance = 400;
  for (const wall of walls) {
    const projected = projectPoint(mid, wall.a, wall.b);
    if (projected.t < -0.05 || projected.t > 1.05 || projected.dist >= bestDistance) continue;
    bestDistance = projected.dist;
    best = wall.thickness;
  }
  return best;
}

function addPlanExtrude(
  root: THREE.Group,
  polygon: Point[],
  material: THREE.Material,
  elevation: number,
  thick: number,
) {
  if (polygon.length < 3) return;
  const shape = new THREE.Shape();
  polygon.forEach((point, index) => {
    const x = point.x * M;
    const y = point.y * M;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
  geometry.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = elevation;
  root.add(mesh);
}

function addBalconyMesh(root: THREE.Group, balcony: Balcony, walls: Wall[], elevation: number) {
  const concrete = new THREE.MeshLambertMaterial({ color: "#e7dcc8" });
  const metal = new THREE.MeshStandardMaterial({ color: "#d9dde2", roughness: 0.45, metalness: 0.15 });
  addPlanExtrude(root, balconyQuad(balcony), concrete, elevation, 0.14);
  const rail = Math.max(0.6, balcony.railing * M);
  for (const [a, b] of balconyOpenEdges(balcony, walls)) {
    const length = dist(a, b) * M;
    if (length < 0.05) continue;
    const box = new THREE.Mesh(new THREE.BoxGeometry(length, rail, 0.045), metal);
    const group = new THREE.Group();
    group.position.set(((a.x + b.x) / 2) * M, elevation + rail / 2, ((a.y + b.y) / 2) * M);
    group.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    group.add(box);
    root.add(group);
  }
}

function addSlab(root: THREE.Group, polygon: Point[], color: string, elevation: number) {
  if (polygon.length < 3) return;
  const shape = new THREE.Shape();
  polygon.forEach((point, index) => {
    const x = point.x * M;
    const y = point.y * M;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false });
  geometry.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
  mesh.position.y = elevation - 0.002;
  root.add(mesh);
}

function addWall(root: THREE.Group, wall: Wall, floor: FloorPlan, elevation: number, material: THREE.Material) {
  const length = dist(wall.a, wall.b);
  if (length < 1) return;
  const angle = Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x);
  const range = solidRange(wall, floor.walls);
  const group = new THREE.Group();
  group.position.set(wall.a.x * M, elevation, wall.a.y * M);
  group.rotation.y = -angle;
  const openings = floor.openings
    .filter((opening) => opening.wallId === wall.id)
    .slice()
    .sort((a, b) => a.offset - b.offset);

  let cursor = range.u0;
  const story = floor.storyHeight;
  const commit = (u0: number, u1: number, y0: number, y1: number) => {
    if (u1 - u0 < 15 || y1 - y0 < 15) return;
    const sizeX = (u1 - u0) * M;
    const sizeY = (y1 - y0) * M;
    const sizeZ = wall.thickness * M;
    const box = new THREE.BoxGeometry(sizeX, sizeY, sizeZ);
    applyBrickUVs(box, sizeX, sizeY, sizeZ);
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(((u0 + u1) / 2) * M, ((y0 + y1) / 2) * M, 0);
    group.add(mesh);
  };

  for (const opening of openings) {
    const u0 = Math.max(range.u0, opening.offset - opening.width / 2);
    const u1 = Math.min(range.u1, opening.offset + opening.width / 2);
    if (u1 - u0 < 20) continue;
    if (u0 > cursor + 10) commit(cursor, u0, 0, story);
    if (opening.sill > 15) commit(u0, u1, 0, opening.sill);
    const head = opening.sill + opening.height;
    if (story - head > 15) commit(u0, u1, head, story);
    cursor = Math.max(cursor, u1);
    if (opening.kind === "door") addDoor(group, opening);
    else addGlass(group, opening);
  }
  if (range.u1 > cursor + 10) commit(cursor, range.u1, 0, story);
  root.add(group);
}

function addFixture(root: THREE.Group, fixture: Fixture, storyHeight: number, elevation: number) {
  const group = new THREE.Group();
  group.position.set(fixture.x * M, elevation + 0.01, fixture.y * M);
  group.rotation.y = -fixture.rotation;
  if (fixture.kind === "stair") addStair(group, fixture, storyHeight);
  else if (fixture.kind === "cabinet") addCabinet(group, fixture);
  else if (fixture.kind === "sofa") addSofa(group, fixture);
  else if (fixture.kind === "table") addTable(group, fixture);
  else if (fixture.kind === "stool") addStool(group, fixture);
  else addBed(group, fixture);
  root.add(group);
}

function addStair(group: THREE.Group, fixture: Fixture, storyHeight: number) {
  const layout = stairLayout({ ...fixture, height: Math.min(fixture.height, storyHeight) });
  const flightW = layout.flightWidth * M;
  const flightL = layout.flightLength * M;
  const landing = layout.landingDepth * M;
  const overallW = layout.overallWidth * M;
  const overallD = layout.overallDepth * M;
  const count = Math.max(1, layout.stepsPerFlight);
  const riser = (layout.riser * M);
  const tread = flightL / count;
  const material = new THREE.MeshStandardMaterial({ color: "#c4aa90", roughness: 0.86, metalness: 0 });
  const z0 = -overallD / 2;
  const leftX = -overallW / 2 + flightW / 2;
  const rightX = overallW / 2 - flightW / 2;
  for (let index = 0; index < count; index += 1) {
    const height = (index + 1) * riser;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(flightW * 0.96, height, Math.max(0.04, tread * 0.92)),
      material,
    );
    box.position.set(leftX, height / 2, z0 + index * tread + tread / 2);
    group.add(box);
  }
  const halfRise = count * riser;
  const slab = Math.max(riser, 0.12);
  const platform = new THREE.Mesh(
    new THREE.BoxGeometry(overallW * 0.98, slab, Math.max(0.08, landing * 0.96)),
    material,
  );
  platform.position.set(0, halfRise - slab / 2, z0 + flightL + landing / 2);
  group.add(platform);
  for (let index = 0; index < count; index += 1) {
    const height = halfRise + (index + 1) * riser;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(flightW * 0.96, height, Math.max(0.04, tread * 0.92)),
      material,
    );
    box.position.set(rightX, height / 2, z0 + flightL - index * tread - tread / 2);
    group.add(box);
  }
}

function addCabinet(group: THREE.Group, fixture: Fixture) {
  const width = fixture.width * M;
  const depth = fixture.depth * M;
  const height = fixture.height * M;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color: "#8a5a32", roughness: 0.72, metalness: 0 }),
  );
  body.position.y = height / 2;
  group.add(body);
  const front = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.9, height * 0.86, 0.02),
    new THREE.MeshStandardMaterial({ color: "#d7b48a", roughness: 0.6, metalness: 0 }),
  );
  front.position.set(0, height * 0.48, depth / 2 + 0.005);
  group.add(front);
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, height * 0.8, 0.03),
    new THREE.MeshStandardMaterial({ color: "#6d4526", roughness: 0.7, metalness: 0 }),
  );
  seam.position.set(0, height * 0.48, depth / 2 + 0.012);
  group.add(seam);
}

function addTable(group: THREE.Group, fixture: Fixture) {
  const width = fixture.width * M;
  const depth = fixture.depth * M;
  const height = fixture.height * M;
  const topThickness = Math.min(0.05, height * 0.12);
  const wood = new THREE.MeshStandardMaterial({ color: "#c4a574", roughness: 0.7, metalness: 0 });
  const legMat = new THREE.MeshStandardMaterial({ color: "#8a6239", roughness: 0.8, metalness: 0 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(width, topThickness, depth), wood);
  top.position.y = height - topThickness / 2;
  group.add(top);
  const legH = Math.max(0.05, height - topThickness);
  const leg = 0.06;
  const ix = width / 2 - 0.1;
  const iz = depth / 2 - 0.1;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(leg, legH, leg), legMat);
      mesh.position.set(sx * ix, legH / 2, sz * iz);
      group.add(mesh);
    }
  }
}

function addStool(group: THREE.Group, fixture: Fixture) {
  const width = fixture.width * M;
  const depth = fixture.depth * M;
  const height = fixture.height * M;
  const seatT = Math.min(0.05, height * 0.22);
  const wood = new THREE.MeshStandardMaterial({ color: "#b08968", roughness: 0.75, metalness: 0 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(width, seatT, depth), wood);
  seat.position.y = height - seatT / 2;
  group.add(seat);
  const legH = Math.max(0.05, height - seatT);
  const leg = Math.min(0.045, width * 0.12);
  const ix = Math.max(leg, width / 2 - leg * 1.4);
  const iz = Math.max(leg, depth / 2 - leg * 1.4);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(leg, legH, leg), wood);
      mesh.position.set(sx * ix, legH / 2, sz * iz);
      group.add(mesh);
    }
  }
}

function addBed(group: THREE.Group, fixture: Fixture) {
  const width = fixture.width * M;
  const depth = fixture.depth * M;
  const height = fixture.height * M;
  const frame = new THREE.MeshStandardMaterial({ color: "#8a5a32", roughness: 0.72, metalness: 0 });
  const linen = new THREE.MeshStandardMaterial({ color: "#f4efe6", roughness: 0.9, metalness: 0 });
  const baseH = height * 0.28;
  const base = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, baseH, depth * 0.96), frame);
  base.position.set(0, baseH / 2, depth * 0.02);
  group.add(base);
  const mattressH = height - baseH;
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(width * 0.9, mattressH, depth * 0.82), linen);
  mattress.position.set(0, baseH + mattressH / 2, depth * 0.06);
  group.add(mattress);
  const boardH = height + 0.42;
  const board = new THREE.Mesh(new THREE.BoxGeometry(width, boardH, 0.08), frame);
  board.position.set(0, boardH / 2, -depth / 2 + 0.04);
  group.add(board);
}

function addSofa(group: THREE.Group, fixture: Fixture) {
  const width = fixture.width * M;
  const depth = fixture.depth * M;
  const height = fixture.height * M;
  const fabric = new THREE.MeshStandardMaterial({ color: "#8d6248", roughness: 0.9, metalness: 0 });
  const seatHeight = Math.min(height * 0.48, 0.46);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, seatHeight, depth * 0.68), fabric);
  seat.position.set(0, seatHeight / 2, depth * 0.08);
  group.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(width, height, Math.max(0.1, depth * 0.2)), fabric);
  back.position.set(0, height / 2, -depth / 2 + depth * 0.1);
  group.add(back);
  const armHeight = seatHeight + 0.12;
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.08, width * 0.08), armHeight, depth * 0.7), fabric);
    arm.position.set(side * (width / 2 - width * 0.04), armHeight / 2, depth * 0.05);
    group.add(arm);
  }
}

function addDoor(group: THREE.Group, opening: Opening) {
  if (opening.double) {
    addDoorLeaf(group, opening, "a", opening.width / 2);
    addDoorLeaf(group, opening, "b", opening.width / 2);
    return;
  }
  addDoorLeaf(group, opening, opening.hinge, opening.width);
}

function addDoorLeaf(group: THREE.Group, opening: Opening, hingeSide: "a" | "b", leafMm: number) {
  const width = leafMm * M;
  const height = opening.height * M;
  const hingeAtStart = hingeSide === "a";
  const hingeU = (hingeAtStart ? opening.offset - opening.width / 2 : opening.offset + opening.width / 2) * M;
  const pivot = new THREE.Group();
  pivot.position.set(hingeU, opening.sill * M + height / 2, 0);
  const hingeSign = hingeAtStart ? 1 : -1;
  pivot.rotation.y = opening.swing * hingeSign * 0.8;
  const leaf = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.96, height * 0.98, 0.045),
    new THREE.MeshLambertMaterial({ color: "#a56b43" }),
  );
  leaf.position.x = hingeAtStart ? (width * 0.96) / 2 : -(width * 0.96) / 2;
  pivot.add(leaf);
  group.add(pivot);
}

function addGlass(group: THREE.Group, opening: Opening) {
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(0.12, opening.width * M - 0.08), Math.max(0.12, opening.height * M - 0.08)),
    new THREE.MeshBasicMaterial({
      color: "#8ebfd4",
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  glass.position.set(opening.offset * M, (opening.sill + opening.height / 2) * M, 0);
  group.add(glass);
}

function solidRange(wall: Wall, walls: Wall[]): { u0: number; u1: number } {
  const length = dist(wall.a, wall.b);
  const dirx = (wall.b.x - wall.a.x) / length;
  const diry = (wall.b.y - wall.a.y) / length;
  const horizontal = Math.abs(dirx) >= Math.abs(diry);
  let u0 = 0;
  let u1 = length;
  for (const end of [0, 1]) {
    const joint = end === 0 ? wall.a : wall.b;
    for (const other of walls) {
      if (other.id === wall.id) continue;
      if (dist(other.a, joint) > 2 && dist(other.b, joint) > 2) continue;
      const otherLength = dist(other.a, other.b);
      if (otherLength < 1) continue;
      const odx = (other.b.x - other.a.x) / otherLength;
      const ody = (other.b.y - other.a.y) / otherLength;
      const cross = Math.abs(dirx * ody - diry * odx);
      if (cross < 0.25) continue;
      const otherHorizontal = Math.abs(odx) >= Math.abs(ody);
      const yields = horizontal !== otherHorizontal ? horizontal && !otherHorizontal : wall.id > other.id;
      if (!yields) continue;
      const inset = other.thickness / 2 / cross;
      if (end === 0) u0 = Math.max(u0, inset);
      else u1 = Math.min(u1, length - inset);
    }
  }
  if (u1 - u0 < 80) return { u0: 0, u1: length };
  return { u0, u1 };
}

function averageHalfThickness(walls: Wall[]): number {
  if (walls.length === 0) return 120;
  const total = walls.reduce((sum, wall) => sum + wall.thickness, 0);
  return total / walls.length / 2;
}

function brickMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 136;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  if (ctx) paintBricks(ctx, canvas.width, canvas.height);
  texture.needsUpdate = true;
  return new THREE.MeshStandardMaterial({
    map: texture,
    color: "#ffffff",
    roughness: 0.94,
    metalness: 0,
  });
}

function paintBricks(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const course = height / 2;
  const joint = 9;
  ctx.fillStyle = "#d7c8b6";
  ctx.fillRect(0, 0, width, height);
  drawCourse(ctx, 0, course, width, joint, false);
  drawCourse(ctx, course, course, width, joint, true);
}

function drawCourse(
  ctx: CanvasRenderingContext2D,
  y: number,
  course: number,
  width: number,
  joint: number,
  offset: boolean,
) {
  const bricks = offset ? [-width / 2, width / 2] : [0];
  for (const [index, start] of bricks.entries()) {
    const tone = offset ? (index === 0 ? "#9a3428" : "#b44836") : "#a33b2c";
    ctx.fillStyle = tone;
    ctx.fillRect(start + joint / 2, y + joint / 2, width - joint, course - joint);
    ctx.fillStyle = "rgba(255,236,220,0.16)";
    ctx.fillRect(start + joint, y + joint, width - joint * 2, 3);
    ctx.fillStyle = "rgba(70,24,16,0.18)";
    for (let speck = 0; speck < 5; speck += 1) {
      const sx = start + 18 + ((speck * 47 + (offset ? 20 : 0)) % (width - 36));
      const sy = y + 16 + ((speck * 11) % (course - 28));
      ctx.fillRect(sx, sy, 7, 3);
    }
  }
}

function applyBrickUVs(geometry: THREE.BufferGeometry, sizeX: number, sizeY: number, sizeZ: number) {
  const uv = geometry.getAttribute("uv");
  if (!uv) return;
  const faces = [
    [sizeZ, sizeY],
    [sizeZ, sizeY],
    [sizeX, sizeZ],
    [sizeX, sizeZ],
    [sizeX, sizeY],
    [sizeX, sizeY],
  ];
  for (let face = 0; face < faces.length; face += 1) {
    const [spanU, spanV] = faces[face];
    const vertical = face !== 2 && face !== 3;
    for (let vertex = 0; vertex < 4; vertex += 1) {
      const index = face * 4 + vertex;
      uv.setXY(
        index,
        uv.getX(index) * (spanU / BRICK_LENGTH),
        uv.getY(index) * (spanV / (vertical ? BRICK_COURSES : BRICK_LENGTH)),
      );
    }
  }
  uv.needsUpdate = true;
}

function lengthKey(a: Point, b: Point, length: number): string {
  const mark = (point: Point) => `${Math.round(point.x / 50)},${Math.round(point.y / 50)}`;
  const left = mark(a);
  const right = mark(b);
  const ends = left < right ? `${left}|${right}` : `${right}|${left}`;
  return `${ends}:${Math.round(length / 20)}`;
}

function addFloorDimensions(
  root: THREE.Group,
  floor: FloorPlan,
  rooms: ReturnType<typeof findRooms>,
  elevation: number,
  seenLengths: Set<string>,
) {
  const bounds = boundsOfWalls(floor.walls, 0);
  const center = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  const top = elevation + floor.storyHeight * M;

  for (const wall of floor.walls) {
    const others = floor.walls.filter((item) => item.id !== wall.id);
    for (const span of wallSpans(wall, others)) {
      if (span.length < 250) continue;
      const key = lengthKey(span.a, span.b, span.length);
      if (seenLengths.has(key)) continue;
      seenLengths.add(key);
      addLengthLabel(root, span.a, span.b, wall.thickness, center, top);
    }
  }

  for (const corner of heightCorners(floor.walls)) {
    addHeightLabel(root, corner, center, elevation, floor.storyHeight);
  }

  for (const room of rooms) {
    const name = roomDisplayName(floor.labels, room.polygon).trim();
    const text = name ? `${name} 约 ${formatArea(room.area)}` : `约 ${formatArea(room.area)}`;
    const sprite = textSprite(text, name ? 2.1 : 1.55);
    sprite.position.set(room.centroid.x * M, elevation + 0.22, room.centroid.y * M);
    root.add(sprite);
  }
}

function addLengthLabel(
  root: THREE.Group,
  a: Point,
  b: Point,
  thickness: number,
  center: Point,
  top: number,
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const nx = -dy / length;
  const ny = dx / length;
  const towardCenter = nx * (center.x - mid.x) + ny * (center.y - mid.y);
  const sign = towardCenter > 0 ? -1 : 1;
  const shift = (thickness / 2 + 220) * sign;
  const lift = top + 0.12;
  const ax = (a.x + nx * shift) * M;
  const az = (a.y + ny * shift) * M;
  const bx = (b.x + nx * shift) * M;
  const bz = (b.y + ny * shift) * M;
  const inset = Math.min(0.12, length * M * 0.08);
  const ux = (bx - ax) / (length * M);
  const uz = (bz - az) / (length * M);
  addLine(root, [ax + ux * inset, lift, az + uz * inset], [bx - ux * inset, lift, bz - uz * inset]);
  addLine(root, [ax, lift - 0.08, az], [ax, lift + 0.05, az]);
  addLine(root, [bx, lift - 0.08, bz], [bx, lift + 0.05, bz]);
  const sprite = textSprite(formatMeters(length), Math.min(1.35, Math.max(0.85, length * M * 0.22)));
  sprite.position.set((ax + bx) / 2, lift + 0.22, (az + bz) / 2);
  root.add(sprite);
}

function addHeightLabel(root: THREE.Group, corner: Point, center: Point, elevation: number, story: number) {
  const awayX = corner.x - center.x;
  const awayZ = corner.y - center.y;
  const away = Math.hypot(awayX, awayZ) || 1;
  const ox = (awayX / away) * 0.42;
  const oz = (awayZ / away) * 0.42;
  const x = corner.x * M + ox;
  const z = corner.y * M + oz;
  const top = elevation + story * M;
  addLine(root, [x, elevation + 0.02, z], [x, top, z]);
  addLine(root, [x - ox * 0.35, elevation + 0.04, z - oz * 0.35], [x + ox * 0.15, elevation + 0.04, z + oz * 0.15]);
  addLine(root, [x - ox * 0.35, top, z - oz * 0.35], [x + ox * 0.15, top, z + oz * 0.15]);
  const sprite = textSprite(`层高 ${formatMeters(story)}`, 1.45);
  sprite.position.set(x + ox * 0.55, elevation + story * M * 0.5, z + oz * 0.55);
  root.add(sprite);
}

function heightCorners(walls: Wall[]): Point[] {
  const ends: Point[] = [];
  for (const wall of walls) {
    for (const point of [wall.a, wall.b]) {
      if (!ends.some((item) => dist(item, point) < 80)) ends.push(point);
    }
  }
  if (ends.length === 0) return [];
  const bounds = boundsOfWalls(walls, 0);
  const ranked = ends
    .map((point) => ({
      point,
      score: Math.min(Math.abs(point.x - bounds.minX), Math.abs(point.x - bounds.maxX))
        + Math.min(Math.abs(point.y - bounds.minY), Math.abs(point.y - bounds.maxY)),
    }))
    .sort((left, right) => left.score - right.score);
  const picks: Point[] = [];
  for (const item of ranked) {
    if (picks.some((point) => dist(point, item.point) < 1200)) continue;
    picks.push(item.point);
    if (picks.length === 2) break;
  }
  if (picks.length < 2) {
    for (const point of ends) {
      if (picks.some((item) => dist(item, point) < 400)) continue;
      picks.push(point);
      if (picks.length === 2) break;
    }
  }
  return picks;
}

function addLine(root: THREE.Group, from: [number, number, number], to: [number, number, number]) {
  const geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(...from),
    new THREE.Vector3(...to),
  ]);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: "#1d6a78" }));
  line.renderOrder = 4;
  root.add(line);
}

function textSprite(text: string, width: number): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    roundRect(ctx, 8, 16, canvas.width - 16, canvas.height - 32, 28);
    ctx.fillStyle = "rgba(255,253,248,0.92)";
    ctx.fill();
    ctx.fillStyle = "#1d4e59";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let size = 54;
    ctx.font = `700 ${size}px ${FONT}`;
    while (size > 28 && ctx.measureText(text).width > canvas.width - 56) {
      size -= 4;
      ctx.font = `700 ${size}px ${FONT}`;
    }
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }
  texture.needsUpdate = true;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true }));
  sprite.scale.set(width, width * (128 / 512), 1);
  sprite.renderOrder = 8;
  return sprite;
}

function makeSprite(title: string, subtitle?: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = subtitle ? 180 : 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.Sprite();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  roundRect(ctx, 16, 16, canvas.width - 32, canvas.height - 32, 28);
  ctx.fillStyle = "rgba(255,253,248,0.94)";
  ctx.fill();
  ctx.fillStyle = "#241f1b";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${subtitle ? 54 : 58}px ${FONT}`;
  ctx.fillText(title, canvas.width / 2, subtitle ? 72 : canvas.height / 2);
  if (subtitle) {
    ctx.font = `500 32px ${FONT}`;
    ctx.fillStyle = "#6f675f";
    ctx.fillText(subtitle, canvas.width / 2, 122);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(subtitle ? 2.15 : 1.8, subtitle ? 0.75 : 0.45, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

export function disposeObject(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((object) => {
    const withGeo = object as THREE.Mesh;
    if (withGeo.geometry) geometries.add(withGeo.geometry);
    const material = withGeo.material;
    if (!material) return;
    for (const item of Array.isArray(material) ? material : [material]) {
      materials.add(item);
      if ("map" in item && item.map instanceof THREE.Texture) item.map.dispose();
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}
