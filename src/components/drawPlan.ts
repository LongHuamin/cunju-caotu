import { balconyOpenEdges, balconyQuad } from "@/lib/balcony";
import { fixtureAxes, fixtureCorners, rotateHandlePoint } from "@/lib/fixtures";
import { stairLayout } from "@/lib/stair";
import { colorForKey, dimensionDisplay, formatArea, formatMeters, parallelOffsets, wallSpans, type OffsetDim } from "@/lib/geometry";
import { roomDisplayName } from "@/lib/project";
import { FIXTURE_LABEL, ROOM_COLORS, type Balcony, type Fixture, type FloorPlan, type Opening, type Point, type Selection, type Wall } from "@/lib/types";
import type { SnapKind } from "@/lib/geometry";
import type { RoomFace } from "@/lib/types";

const FONT = '"PingFang SC","Hiragino Sans GB","Noto Sans SC","Microsoft YaHei","WenQuanYi Micro Hei",sans-serif';
const PAPER = "#f3eee6";
const INK = "#2b2724";
const BRICK = "#a33b24";

export type View = { scale: number; x: number; y: number };

export type PlanDrawInput = {
  floor: FloorPlan;
  ghost: Wall[];
  rooms: RoomFace[];
  selection: Selection;
  draft: { a: Point; b: Point; kind: SnapKind } | null;
  measure: { a: Point; b: Point; kind: SnapKind } | null;
  box: { a: Point; b: Point } | null;
  hover: Point | null;
  cursor: { point: Point; kind: SnapKind } | null;
  snapMark: boolean;
  fixtureGhost: Omit<Fixture, "id"> | null;
  balconyGhost: Omit<Balcony, "id"> | null;
  grid: number;
  view: View;
};

export function drawPlan(canvas: HTMLCanvasElement, input: PlanDrawInput) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 2 || height < 2) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const bufferW = Math.round(width * dpr);
  const bufferH = Math.round(height * dpr);
  if (canvas.width !== bufferW || canvas.height !== bufferH) {
    canvas.width = bufferW;
    canvas.height = bufferH;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);

  const { view } = input;
  const toScreen = (p: Point) => ({ x: p.x * view.scale + view.x, y: p.y * view.scale + view.y });
  drawGrid(ctx, width, height, view, input.grid);
  for (const wall of input.ghost) drawWall(ctx, wall, view, "rgba(35,72,59,0.28)", false);
  for (const room of input.rooms) drawRoom(ctx, room, input.floor, input.selection, toScreen);
  for (const wall of input.floor.walls) {
    const selected = wallIsSelected(input.selection, wall.id);
    drawWall(ctx, wall, view, selected ? BRICK : INK, selected);
  }
  for (const opening of input.floor.openings) {
    const wall = input.floor.walls.find((item) => item.id === opening.wallId);
    if (!wall) continue;
    punchOpening(ctx, wall, opening, view);
  }
  for (const opening of input.floor.openings) {
    const wall = input.floor.walls.find((item) => item.id === opening.wallId);
    if (!wall) continue;
    const selected = input.selection?.type === "opening" && input.selection.id === opening.id;
    drawOpeningSymbol(ctx, wall, opening, view, selected);
  }
  const draftGuide = input.draft && Math.hypot(input.draft.b.x - input.draft.a.x, input.draft.b.y - input.draft.a.y) >= 80
    ? [input.draft]
    : [];
  for (const wall of input.floor.walls) {
    const others = [...input.floor.walls.filter((item) => item.id !== wall.id), ...draftGuide];
    const spans = wallSpans(wall, others);
    const force = wallIsSelected(input.selection, wall.id) || spans.length > 1;
    const side = labelSide(wall, view, input.rooms);
    for (const span of spans) {
      drawWallLabel(ctx, { ...wall, a: span.a, b: span.b }, view, side, force, INK);
    }
  }
  for (const balcony of input.floor.balconies ?? []) {
    drawBalcony(ctx, balcony, view, balconyIsSelected(input.selection, balcony.id), input.floor.walls, false);
  }
  if (input.balconyGhost) drawBalcony(ctx, { ...input.balconyGhost, id: "ghost" }, view, false, input.floor.walls, true);
  for (const fixture of input.floor.fixtures ?? []) {
    drawFixture(ctx, fixture, view, fixtureIsSelected(input.selection, fixture.id), false);
  }
  if (input.fixtureGhost) drawFixture(ctx, { ...input.fixtureGhost, id: "ghost" }, view, false, true);
  const singleFixtureId = input.selection?.type === "fixture" && input.selection.ids.length === 1 ? input.selection.ids[0] : null;
  const singleFixture = singleFixtureId ? (input.floor.fixtures ?? []).find((item) => item.id === singleFixtureId) ?? null : null;
  const singleBalconyId = input.selection?.type === "balcony" && input.selection.ids.length === 1 ? input.selection.ids[0] : null;
  const singleBalcony = singleBalconyId ? (input.floor.balconies ?? []).find((item) => item.id === singleBalconyId) ?? null : null;
  if (singleBalcony) {
    for (const corner of balconyQuad(singleBalcony)) drawCornerHandle(ctx, toScreen(corner));
  }
  if (singleFixture) {
    for (const corner of fixtureCorners(singleFixture)) drawCornerHandle(ctx, toScreen(corner));
    drawRotateHandle(ctx, singleFixture, view);
  }
  for (const dimension of input.floor.dimensions) {
    drawDimension(ctx, dimension.a, dimension.b, view, dimensionIsSelected(input.selection, dimension.id), false);
  }
  if (input.draft) drawDraft(ctx, input.draft, view);
  if (input.measure) drawDimension(ctx, input.measure.a, input.measure.b, view, false, true);
  if (input.draft && Math.hypot(input.draft.b.x - input.draft.a.x, input.draft.b.y - input.draft.a.y) >= 200) {
    const side = labelSide({ a: input.draft.a, b: input.draft.b, thickness: 240 }, view, input.rooms);
    for (const span of wallSpans(input.draft, input.floor.walls)) {
      drawWallLabel(ctx, { id: "draft", a: span.a, b: span.b, thickness: 240 }, view, side, true, BRICK);
    }
  }
  const singleId = input.selection?.type === "wall" && input.selection.ids.length === 1 ? input.selection.ids[0] : null;
  if (singleId && !input.draft) {
    const wall = input.floor.walls.find((item) => item.id === singleId);
    if (wall) {
      drawHandle(ctx, toScreen(wall.a));
      drawHandle(ctx, toScreen(wall.b));
    }
  }
  if (input.hover) {
    const screen = toScreen(input.hover);
    drawHandle(ctx, screen);
    drawEndpointMark(ctx, screen.x, screen.y);
  }
  const draftLength = input.draft ? Math.hypot(input.draft.b.x - input.draft.a.x, input.draft.b.y - input.draft.a.y) : 0;
  const focus = draftLength >= 150
    ? input.draft
    : singleId
      ? input.floor.walls.find((item) => item.id === singleId) ?? null
      : null;
  if (focus) {
    drawOffsets(ctx, parallelOffsets({ id: "id" in focus ? focus.id : undefined, a: focus.a, b: focus.b }, input.floor.walls), view);
  }
  if (input.cursor && draftLength < 150) {
    if (input.snapMark) drawSnapMark(ctx, input.cursor, view);
    else drawCursorPreview(ctx, input.cursor, input.floor.walls, view);
  }
  if (input.box) drawBox(ctx, input.box, view);
  drawScaleBar(ctx, height, view.scale);
}

function fixtureIsSelected(selection: Selection, id: string): boolean {
  if (selection?.type === "fixture") return selection.ids.includes(id);
  if (selection?.type === "group") return selection.fixtures.includes(id);
  return false;
}

function drawFixture(ctx: CanvasRenderingContext2D, fixture: Fixture, view: View, selected: boolean, ghost: boolean) {
  const width = fixture.width * view.scale;
  const depth = fixture.depth * view.scale;
  if (width < 2 || depth < 2) return;
  ctx.save();
  ctx.translate(fixture.x * view.scale + view.x, fixture.y * view.scale + view.y);
  ctx.rotate(fixture.rotation);
  ctx.globalAlpha = ghost ? 0.55 : 1;
  ctx.lineWidth = selected ? 2.5 : 1.5;
  ctx.strokeStyle = selected ? BRICK : "#5c4636";
  ctx.fillStyle = fixtureFill(fixture.kind);
  ctx.beginPath();
  ctx.rect(-width / 2, -depth / 2, width, depth);
  ctx.fill();
  ctx.stroke();
  if (fixture.kind === "stair") drawStairSymbol(ctx, fixture, width, depth);
  else if (fixture.kind === "cabinet") drawWardrobeSymbol(ctx, width, depth);
  else if (fixture.kind === "sofa") drawSofaSymbol(ctx, width, depth);
  else if (fixture.kind === "table") drawTableSymbol(ctx, width, depth);
  else if (fixture.kind === "stool") drawStoolSymbol(ctx, width, depth);
  else drawBedSymbol(ctx, width, depth);
  if (selected && width > 28) {
    ctx.fillStyle = INK;
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${formatMeters(fixture.width)} × ${formatMeters(fixture.depth)} × ${formatMeters(fixture.height)}`, 0, 0);
  } else if (Math.min(width, depth) > 22) {
    ctx.fillStyle = "#5c4636";
    ctx.font = `700 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(FIXTURE_LABEL[fixture.kind], 0, 0);
  }
  ctx.restore();
}

function drawStairSymbol(ctx: CanvasRenderingContext2D, fixture: Fixture, width: number, depth: number) {
  const layout = stairLayout(fixture);
  const land = depth * (layout.landingDepth / layout.overallDepth);
  const flight = depth - land;
  const gap = width * (layout.gap / layout.overallWidth);
  const flightW = (width - gap) / 2;
  const y0 = -depth / 2;
  const left = -width / 2;
  const right = width / 2 - flightW;
  ctx.strokeStyle = "#5c4636";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let index = 1; index < layout.stepsPerFlight; index += 1) {
    const y = y0 + (flight * index) / layout.stepsPerFlight;
    ctx.moveTo(left + 2, y);
    ctx.lineTo(left + flightW - 2, y);
    ctx.moveTo(right + 2, y);
    ctx.lineTo(right + flightW - 2, y);
  }
  ctx.stroke();
  ctx.strokeRect(left + 2, y0 + flight, width - 4, Math.max(4, land - 3));
  ctx.beginPath();
  ctx.moveTo(left + flightW / 2, y0 + 8);
  ctx.lineTo(left + flightW / 2, y0 + flight - 4);
  ctx.lineTo(right + flightW / 2, y0 + flight - 4);
  ctx.lineTo(right + flightW / 2, y0 + 16);
  ctx.stroke();
  const tipX = right + flightW / 2;
  const tipY = y0 + 6;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - 6, tipY + 10);
  ctx.lineTo(tipX + 6, tipY + 10);
  ctx.closePath();
  ctx.fillStyle = "#5c4636";
  ctx.fill();
}

function drawWardrobeSymbol(ctx: CanvasRenderingContext2D, width: number, depth: number) {
  ctx.beginPath();
  ctx.strokeStyle = "#6b4b2a";
  ctx.lineWidth = 1.5;
  ctx.moveTo(-width / 2 + 4, depth / 2 - 7);
  ctx.lineTo(width / 2 - 4, depth / 2 - 7);
  ctx.moveTo(0, -depth / 2 + 4);
  ctx.lineTo(0, depth / 2 - 7);
  ctx.stroke();
}

function balconyIsSelected(selection: Selection, id: string): boolean {
  if (selection?.type === "balcony") return selection.ids.includes(id);
  if (selection?.type === "group") return selection.balconies.includes(id);
  return false;
}

function drawBalcony(
  ctx: CanvasRenderingContext2D,
  balcony: Balcony,
  view: View,
  selected: boolean,
  walls: Wall[],
  ghost: boolean,
) {
  const quad = balconyQuad(balcony).map((point) => ({ x: point.x * view.scale + view.x, y: point.y * view.scale + view.y }));
  ctx.save();
  ctx.globalAlpha = ghost ? 0.55 : 0.9;
  ctx.beginPath();
  quad.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.fillStyle = "#d5ebe4";
  ctx.fill();
  ctx.strokeStyle = selected ? BRICK : "#1d6a78";
  ctx.lineWidth = selected ? 2.5 : 1.5;
  ctx.setLineDash([7, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const [a, b] of balconyOpenEdges(balcony, walls)) {
    ctx.beginPath();
    ctx.moveTo(a.x * view.scale + view.x, a.y * view.scale + view.y);
    ctx.lineTo(b.x * view.scale + view.x, b.y * view.scale + view.y);
    ctx.strokeStyle = "#241f1b";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  const mid = quad.reduce((sum, point) => ({ x: sum.x + point.x / quad.length, y: sum.y + point.y / quad.length }), { x: 0, y: 0 });
  ctx.fillStyle = "#1d4e59";
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("阳台", mid.x, mid.y);
  ctx.restore();
}

function fixtureFill(kind: Fixture["kind"]): string {
  if (kind === "sofa") return "#e7d3c0";
  if (kind === "cabinet") return "#f4e7d4";
  if (kind === "table") return "#f6efe2";
  if (kind === "stool") return "#efe2d0";
  if (kind === "bed") return "#f7f4ee";
  return "#f7f1e8";
}

function drawTableSymbol(ctx: CanvasRenderingContext2D, width: number, depth: number) {
  const insetX = Math.max(6, width * 0.12);
  const insetY = Math.max(6, depth * 0.16);
  ctx.strokeStyle = "#8a6239";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-width / 2 + insetX, -depth / 2 + insetY, width - insetX * 2, depth - insetY * 2);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    ctx.fillStyle = "#8a6239";
    ctx.fillRect(sx * (width / 2 - 7) - 2, sy * (depth / 2 - 7) - 2, 4, 4);
  }
}

function drawStoolSymbol(ctx: CanvasRenderingContext2D, width: number, depth: number) {
  ctx.beginPath();
  ctx.strokeStyle = "#8a6239";
  ctx.lineWidth = 1.5;
  ctx.ellipse(0, 0, Math.max(4, width * 0.28), Math.max(4, depth * 0.28), 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawBedSymbol(ctx: CanvasRenderingContext2D, width: number, depth: number) {
  const head = Math.max(7, depth * 0.12);
  ctx.fillStyle = "#8a5a32";
  ctx.fillRect(-width / 2, -depth / 2, width, head);
  ctx.strokeRect(-width / 2, -depth / 2, width, head);
  ctx.strokeStyle = "#c9b59a";
  ctx.lineWidth = 1;
  ctx.strokeRect(-width / 2 + 5, -depth / 2 + head + 4, width - 10, Math.max(6, depth * 0.22));
}

function drawSofaSymbol(ctx: CanvasRenderingContext2D, width: number, depth: number) {
  const back = Math.max(6, depth * 0.22);
  ctx.fillStyle = "#8b6248";
  ctx.fillRect(-width / 2, -depth / 2, width, back);
  ctx.strokeRect(-width / 2, -depth / 2, width, back);
  ctx.fillStyle = "#c9aa90";
  ctx.fillRect(-width / 2 + 4, -depth / 2 + back, 5, depth - back - 4);
  ctx.fillRect(width / 2 - 9, -depth / 2 + back, 5, depth - back - 4);
}

function drawRotateHandle(ctx: CanvasRenderingContext2D, fixture: Fixture, view: View) {
  const handle = rotateHandlePoint(fixture);
  const center = { x: fixture.x * view.scale + view.x, y: fixture.y * view.scale + view.y };
  const screen = { x: handle.x * view.scale + view.x, y: handle.y * view.scale + view.y };
  const axis = fixtureAxes(fixture.rotation);
  const edge = {
    x: center.x + axis.y.x * (fixture.depth / 2) * view.scale,
    y: center.y + axis.y.y * (fixture.depth / 2) * view.scale,
  };
  ctx.beginPath();
  ctx.moveTo(edge.x, edge.y);
  ctx.lineTo(screen.x, screen.y);
  ctx.strokeStyle = BRICK;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(screen.x, screen.y, 9, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.stroke();
  paintText(ctx, "转", screen.x, screen.y - 18, 0, BRICK, 12);
}

function wallIsSelected(selection: Selection, id: string): boolean {
  return selection?.type === "wall" && selection.ids.includes(id);
}

function dimensionIsSelected(selection: Selection, id: string): boolean {
  if (selection?.type === "dimension") return selection.ids.includes(id);
  if (selection?.type === "group") return selection.dimensions.includes(id);
  return false;
}

function drawDimension(
  ctx: CanvasRenderingContext2D,
  a: Point,
  b: Point,
  view: View,
  selected: boolean,
  preview: boolean,
) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 40) {
    const start = { x: a.x * view.scale + view.x, y: a.y * view.scale + view.y };
    drawSnapMark(ctx, { point: a, kind: "endpoint" }, view);
    drawHandle(ctx, start);
    return;
  }
  const shown = dimensionDisplay(a, b, view.scale);
  const sa = { x: a.x * view.scale + view.x, y: a.y * view.scale + view.y };
  const sb = { x: b.x * view.scale + view.x, y: b.y * view.scale + view.y };
  const da = { x: shown.a.x * view.scale + view.x, y: shown.a.y * view.scale + view.y };
  const db = { x: shown.b.x * view.scale + view.x, y: shown.b.y * view.scale + view.y };
  const dx = db.x - da.x;
  const dy = db.y - da.y;
  const span = Math.hypot(dx, dy) || 1;
  const ux = dx / span;
  const uy = dy / span;
  const px = -uy;
  const py = ux;
  const color = selected ? BRICK : "#1d6a78";
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = selected ? 2.25 : 1.5;
  if (preview) ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(sa.x, sa.y);
  ctx.lineTo(da.x, da.y);
  ctx.moveTo(sb.x, sb.y);
  ctx.lineTo(db.x, db.y);
  ctx.moveTo(da.x - ux * 7, da.y - uy * 7);
  ctx.lineTo(db.x + ux * 7, db.y + uy * 7);
  ctx.moveTo(da.x - px * 6, da.y - py * 6);
  ctx.lineTo(da.x + px * 6, da.y + py * 6);
  ctx.moveTo(db.x - px * 6, db.y - py * 6);
  ctx.lineTo(db.x + px * 6, db.y + py * 6);
  ctx.stroke();
  ctx.restore();
  paintText(ctx, formatMeters(length), (da.x + db.x) / 2 + px * 12, (da.y + db.y) / 2 + py * 12, Math.atan2(dy, dx), color, selected || preview ? 15 : 14);
}

function drawSnapMark(ctx: CanvasRenderingContext2D, cursor: { point: Point; kind: SnapKind }, view: View) {
  const screen = { x: cursor.point.x * view.scale + view.x, y: cursor.point.y * view.scale + view.y };
  if (cursor.kind === "endpoint") {
    drawEndpointMark(ctx, screen.x, screen.y);
    return;
  }
  ctx.beginPath();
  ctx.arc(screen.x, screen.y, cursor.kind === "wall" ? 11 : 5, 0, Math.PI * 2);
  ctx.strokeStyle = "#1d6a78";
  ctx.lineWidth = 2;
  ctx.stroke();
  if (cursor.kind === "wall") paintText(ctx, "墙上", screen.x, screen.y - 22, 0, "#1d6a78", 13);
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: View,
  grid: number,
) {
  const x0 = (0 - view.x) / view.scale;
  const y0 = (0 - view.y) / view.scale;
  const x1 = (width - view.x) / view.scale;
  const y1 = (height - view.y) / view.scale;
  const start = (value: number, step: number) => Math.floor(value / step) * step;

  if (grid * view.scale >= 12) {
    ctx.beginPath();
    ctx.strokeStyle = "#e6dfd2";
    ctx.lineWidth = 1;
    for (let x = start(x0, grid); x <= x1; x += grid) {
      const sx = x * view.scale + view.x;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = start(y0, grid); y <= y1; y += grid) {
      const sy = y * view.scale + view.y;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.strokeStyle = "#d2c6b4";
  ctx.lineWidth = 1.25;
  for (let x = start(x0, 1000); x <= x1; x += 1000) {
    const sx = x * view.scale + view.x;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let y = start(y0, 1000); y <= y1; y += 1000) {
    const sy = y * view.scale + view.y;
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();

  ctx.font = `500 11px ${FONT}`;
  ctx.fillStyle = "#8a8178";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const labelStep = 1000 * view.scale >= 42 ? 1000 : 2000;
  for (let x = start(x0, labelStep); x <= x1; x += labelStep) {
    const sx = x * view.scale + view.x;
    if (sx < 72 || sx > width - 16) continue;
    ctx.fillText(formatMeters(x), sx + 3, 6);
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (let y = start(y0, labelStep); y <= y1; y += labelStep) {
    const sy = y * view.scale + view.y;
    if (sy < 22 || sy > height - 28) continue;
    ctx.fillText(formatMeters(y), 6, sy);
  }
}

function drawRoom(
  ctx: CanvasRenderingContext2D,
  room: RoomFace,
  floor: FloorPlan,
  selection: Selection,
  toScreen: (p: Point) => Point,
) {
  ctx.beginPath();
  room.polygon.forEach((point, index) => {
    const screen = toScreen(point);
    if (index === 0) ctx.moveTo(screen.x, screen.y);
    else ctx.lineTo(screen.x, screen.y);
  });
  ctx.closePath();
  ctx.fillStyle = colorForKey(room.key, ROOM_COLORS);
  ctx.globalAlpha = 0.78;
  ctx.fill();
  ctx.globalAlpha = 1;
  const selected = selection?.type === "room" && selection.key === room.key;
  if (selected) {
    ctx.strokeStyle = BRICK;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const center = toScreen(room.centroid);
  const name = roomDisplayName(floor.labels, room.polygon) || "未命名";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 15px ${FONT}`;
  ctx.fillStyle = name === "未命名" ? "#8a8178" : INK;
  ctx.fillText(name, center.x, center.y - 8);
  ctx.font = `500 12px ${FONT}`;
  ctx.fillStyle = "#6f675f";
  ctx.fillText(`约 ${formatArea(room.area)}`, center.x, center.y + 10);
}

function drawWall(ctx: CanvasRenderingContext2D, wall: Wall, view: View, color: string, selected: boolean) {
  const a = { x: wall.a.x * view.scale + view.x, y: wall.a.y * view.scale + view.y };
  const b = { x: wall.b.x * view.scale + view.x, y: wall.b.y * view.scale + view.y };
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(selected ? 3 : 2, wall.thickness * view.scale);
  ctx.lineCap = "square";
  ctx.stroke();
}

function punchOpening(ctx: CanvasRenderingContext2D, wall: Wall, opening: Opening, view: View) {
  const quad = openingQuad(wall, opening, 2 / view.scale);
  ctx.beginPath();
  quad.forEach((point, index) => {
    const x = point.x * view.scale + view.x;
    const y = point.y * view.scale + view.y;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = PAPER;
  ctx.fill();
}

function drawOpeningSymbol(
  ctx: CanvasRenderingContext2D,
  wall: Wall,
  opening: Opening,
  view: View,
  selected: boolean,
) {
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
  if (length < 1) return;
  const dir = { x: (wall.b.x - wall.a.x) / length, y: (wall.b.y - wall.a.y) / length };
  const left = { x: dir.y, y: -dir.x };
  const center = {
    x: wall.a.x + dir.x * opening.offset,
    y: wall.a.y + dir.y * opening.offset,
  };
  const color = opening.kind === "door" ? "#8a4b32" : "#2c6484";
  ctx.strokeStyle = selected ? BRICK : color;
  ctx.lineWidth = selected ? 2.4 : 1.6;
  ctx.lineCap = "butt";

  if (opening.kind === "window") {
    const inset = wall.thickness * 0.22;
    for (const sign of [-1, 1]) {
      const a = {
        x: center.x - dir.x * opening.width / 2 + left.x * inset * sign,
        y: center.y - dir.y * opening.width / 2 + left.y * inset * sign,
      };
      const b = {
        x: center.x + dir.x * opening.width / 2 + left.x * inset * sign,
        y: center.y + dir.y * opening.width / 2 + left.y * inset * sign,
      };
      line(ctx, a, b, view);
    }
  } else {
    const normal = opening.swing === 1 ? left : { x: -left.x, y: -left.y };
    const leaves: Array<"a" | "b"> = opening.double ? ["a", "b"] : [opening.hinge];
    const leaf = opening.double ? opening.width / 2 : opening.width;
    for (const hingeSide of leaves) drawDoorLeaf(ctx, wall, opening, view, dir, normal, hingeSide, leaf);
  }

  if (selected) {
    const quad = openingQuad(wall, opening, 0);
    ctx.beginPath();
    quad.forEach((point, index) => {
      const x = point.x * view.scale + view.x;
      const y = point.y * view.scale + view.y;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = BRICK;
    ctx.lineWidth = 2;
    ctx.stroke();
    const label = {
      x: center.x * view.scale + view.x + left.x * (wall.thickness * view.scale * 0.5 + 16),
      y: center.y * view.scale + view.y + left.y * (wall.thickness * view.scale * 0.5 + 16),
    };
    paintText(ctx, formatMeters(opening.width), label.x, label.y, Math.atan2(dir.y, dir.x), BRICK, 12);
  }
}

function drawDoorLeaf(
  ctx: CanvasRenderingContext2D,
  wall: Wall,
  opening: Opening,
  view: View,
  dir: Point,
  normal: Point,
  hingeSide: "a" | "b",
  leaf: number,
) {
  const hingeU = hingeSide === "a" ? opening.offset - opening.width / 2 : opening.offset + opening.width / 2;
  const hinge = { x: wall.a.x + dir.x * hingeU, y: wall.a.y + dir.y * hingeU };
  const along = hingeSide === "a" ? dir : { x: -dir.x, y: -dir.y };
  const closed = { x: hinge.x + along.x * leaf, y: hinge.y + along.y * leaf };
  const open = { x: hinge.x + normal.x * leaf, y: hinge.y + normal.y * leaf };
  line(ctx, hinge, open, view);
  const hs = { x: hinge.x * view.scale + view.x, y: hinge.y * view.scale + view.y };
  const a0 = Math.atan2((closed.y - hinge.y) * view.scale, (closed.x - hinge.x) * view.scale);
  const a1 = Math.atan2((open.y - hinge.y) * view.scale, (open.x - hinge.x) * view.scale);
  let delta = a1 - a0;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  ctx.beginPath();
  ctx.arc(hs.x, hs.y, leaf * view.scale, a0, a0 + delta, delta < 0);
  ctx.stroke();
}

function labelSide(wall: { a: Point; b: Point; thickness: number }, view: View, rooms: RoomFace[]): 1 | -1 {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1 || rooms.length === 0) return 1;
  const mid = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
  const nx = dy / length;
  const ny = -dx / length;
  const pad = wall.thickness / 2 + 22 / view.scale;
  const plus = { x: (mid.x + nx * pad) * view.scale + view.x, y: (mid.y + ny * pad) * view.scale + view.y };
  const minus = { x: (mid.x - nx * pad) * view.scale + view.x, y: (mid.y - ny * pad) * view.scale + view.y };
  const centers = rooms.map((room) => ({
    x: room.centroid.x * view.scale + view.x,
    y: room.centroid.y * view.scale + view.y,
  }));
  const clearance = (point: { x: number; y: number }) =>
    Math.min(...centers.map((center) => Math.hypot(center.x - point.x, center.y - point.y)));
  return clearance(plus) >= clearance(minus) ? 1 : -1;
}

function drawWallLabel(
  ctx: CanvasRenderingContext2D,
  wall: Wall,
  view: View,
  side: 1 | -1,
  force: boolean,
  color: string,
) {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const length = Math.hypot(dx, dy);
  if (!force && length * view.scale < 42) return;
  const mid = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
  const nx = (dy / length) * side;
  const ny = (-dx / length) * side;
  const pad = wall.thickness / 2 + 22 / view.scale;
  const spot = { x: (mid.x + nx * pad) * view.scale + view.x, y: (mid.y + ny * pad) * view.scale + view.y };
  paintText(ctx, formatMeters(length), spot.x, spot.y, Math.atan2(dy, dx), color, 13);
}

function drawDraft(
  ctx: CanvasRenderingContext2D,
  draft: { a: Point; b: Point; kind: SnapKind },
  view: View,
) {
  const length = Math.hypot(draft.b.x - draft.a.x, draft.b.y - draft.a.y);
  const a = { x: draft.a.x * view.scale + view.x, y: draft.a.y * view.scale + view.y };
  const b = { x: draft.b.x * view.scale + view.x, y: draft.b.y * view.scale + view.y };
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = length < 200 ? "#b08979" : BRICK;
  ctx.lineWidth = Math.max(3, 240 * view.scale);
  ctx.lineCap = "square";
  ctx.stroke();
  drawHandle(ctx, a);
  if (draft.kind === "endpoint") {
    drawEndpointMark(ctx, b.x, b.y);
  } else if (draft.kind === "wall") {
    ctx.beginPath();
    ctx.arc(b.x, b.y, 14, 0, Math.PI * 2);
    ctx.strokeStyle = BRICK;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  drawHandle(ctx, b);
  if (length >= 40 && length < 200) {
    paintText(ctx, "太短", (a.x + b.x) / 2, (a.y + b.y) / 2 - 18, 0, BRICK, 16);
  }
}

function drawCursorPreview(
  ctx: CanvasRenderingContext2D,
  cursor: { point: Point; kind: SnapKind },
  walls: Wall[],
  view: View,
) {
  const screen = { x: cursor.point.x * view.scale + view.x, y: cursor.point.y * view.scale + view.y };
  if (cursor.kind === "endpoint") drawEndpointMark(ctx, screen.x, screen.y);
  else {
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#1d6a78";
    ctx.fill();
  }
  const reach = 700;
  const vertical = {
    a: { x: cursor.point.x, y: cursor.point.y - reach },
    b: { x: cursor.point.x, y: cursor.point.y + reach },
  };
  const horizontal = {
    a: { x: cursor.point.x - reach, y: cursor.point.y },
    b: { x: cursor.point.x + reach, y: cursor.point.y },
  };
  drawOffsets(ctx, parallelOffsets(vertical, walls), view);
  drawOffsets(ctx, parallelOffsets(horizontal, walls), view);
}

function drawEndpointMark(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.beginPath();
  ctx.arc(x, y, 18, 0, Math.PI * 2);
  ctx.strokeStyle = BRICK;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 12, y);
  ctx.lineTo(x + 12, y);
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x, y + 12);
  ctx.stroke();
  paintText(ctx, "端点", x, y - 28, 0, BRICK, 14);
}

function drawOffsets(ctx: CanvasRenderingContext2D, dims: OffsetDim[], view: View) {
  for (const dim of dims) {
    const a = { x: dim.from.x * view.scale + view.x, y: dim.from.y * view.scale + view.y };
    const b = { x: dim.to.x * view.scale + view.x, y: dim.to.y * view.scale + view.y };
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const span = Math.hypot(dx, dy) || 1;
    const ux = dx / span;
    const uy = dy / span;
    const px = -uy;
    const py = ux;
    ctx.save();
    ctx.strokeStyle = "#1d6a78";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(a.x - ux * 7, a.y - uy * 7);
    ctx.lineTo(b.x + ux * 7, b.y + uy * 7);
    ctx.moveTo(a.x - px * 5, a.y - py * 5);
    ctx.lineTo(a.x + px * 5, a.y + py * 5);
    ctx.moveTo(b.x - px * 5, b.y - py * 5);
    ctx.lineTo(b.x + px * 5, b.y + py * 5);
    ctx.stroke();
    ctx.restore();
    paintText(ctx, formatMeters(dim.distance), (a.x + b.x) / 2 + px * 11, (a.y + b.y) / 2 + py * 11, Math.atan2(dy, dx), "#1d6a78", 14);
  }
}

function drawBox(ctx: CanvasRenderingContext2D, box: { a: Point; b: Point }, view: View) {
  const a = { x: box.a.x * view.scale + view.x, y: box.a.y * view.scale + view.y };
  const b = { x: box.b.x * view.scale + view.x, y: box.b.y * view.scale + view.y };
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  ctx.save();
  ctx.fillStyle = "rgba(163,59,36,0.12)";
  ctx.strokeStyle = BRICK;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.fillRect(x, y, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  ctx.strokeRect(x, y, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  ctx.restore();
}

function drawCornerHandle(ctx: CanvasRenderingContext2D, point: Point) {
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.fillStyle = "#fffdf8";
  ctx.strokeStyle = BRICK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.rect(-9, -9, 18, 18);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawHandle(ctx: CanvasRenderingContext2D, point: Point) {
  ctx.beginPath();
  ctx.arc(point.x, point.y, 13, 0, Math.PI * 2);
  ctx.fillStyle = "#fffdf8";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = BRICK;
  ctx.stroke();
}

function drawScaleBar(ctx: CanvasRenderingContext2D, height: number, scale: number) {
  const choices = [500, 1000, 2000, 5000];
  let chosen = 1000;
  let best = Infinity;
  for (const choice of choices) {
    const px = choice * scale;
    const score = Math.abs(px - 96);
    if (px >= 48 && px <= 180 && score < best) {
      best = score;
      chosen = choice;
    }
  }
  const bar = chosen * scale;
  const x = 16;
  const y = height - 18;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + bar, y);
  ctx.moveTo(x, y - 5);
  ctx.lineTo(x, y + 1);
  ctx.moveTo(x + bar, y - 5);
  ctx.lineTo(x + bar, y + 1);
  ctx.stroke();
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(formatMeters(chosen), x, y - 6);
}

function openingQuad(wall: Wall, opening: Opening, pad: number): Point[] {
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
  const dir = { x: (wall.b.x - wall.a.x) / length, y: (wall.b.y - wall.a.y) / length };
  const normal = { x: -dir.y, y: dir.x };
  const half = wall.thickness / 2 + pad;
  const u0 = opening.offset - opening.width / 2;
  const u1 = opening.offset + opening.width / 2;
  const p0 = { x: wall.a.x + dir.x * u0, y: wall.a.y + dir.y * u0 };
  const p1 = { x: wall.a.x + dir.x * u1, y: wall.a.y + dir.y * u1 };
  return [
    { x: p0.x + normal.x * half, y: p0.y + normal.y * half },
    { x: p1.x + normal.x * half, y: p1.y + normal.y * half },
    { x: p1.x - normal.x * half, y: p1.y - normal.y * half },
    { x: p0.x - normal.x * half, y: p0.y - normal.y * half },
  ];
}

function line(ctx: CanvasRenderingContext2D, a: Point, b: Point, view: View) {
  ctx.beginPath();
  ctx.moveTo(a.x * view.scale + view.x, a.y * view.scale + view.y);
  ctx.lineTo(b.x * view.scale + view.x, b.y * view.scale + view.y);
  ctx.stroke();
}

function paintText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  angle: number,
  color: string,
  size: number,
) {
  let rot = angle;
  if (rot > Math.PI / 2 || rot < -Math.PI / 2) rot += Math.PI;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(243,238,230,0.94)";
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
