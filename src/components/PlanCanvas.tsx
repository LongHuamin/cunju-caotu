import { useEffect, useRef, useState } from "react";
import { drawPlan, type View } from "@/components/drawPlan";
import { boundsOfWalls, formatMeters, roundPoint, snapDimensionPoint, snapPlanPoint, snapPointer, snapValue, snapWallShift, type SnapKind } from "@/lib/geometry";
import { balconyDraft, balconyQuad, resizeBalcony } from "@/lib/balcony";
import { angleFromHandle, fixtureCorners, fixturePose, isFixtureKind, resizeFixture } from "@/lib/fixtures";
import { FIXTURE_LABEL } from "@/lib/types";
import { addSelectable, balconiesInRect, dimensionsInRect, fixturesInRect, hitDimension, hitTest, nearCorner, nearRotateHandle, toggleSelectable, wallsInRect } from "@/lib/hit";
import { addWall, clampOpening, floorLabel, floorOf, moveVertex, neighborFloor, overlaps, placeOpening, translateWall, uid, withWalls } from "@/lib/project";
import { lockedGestureEditsPlan, LOCKED_EDIT_TOAST } from "@/lib/view-lock";
import { wallIdForModifierClick } from "@/lib/keys";
import type { Balcony, Fixture, FixtureKind } from "@/lib/types";
import { findRooms } from "@/lib/rooms";
import type { FloorPlan, Point } from "@/lib/types";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";

type Drag =
  | { kind: "draw"; pointerId: number; start: Point }
  | { kind: "pan"; pointerId: number; x: number; y: number }
  | { kind: "wall"; pointerId: number; wallId: string; origin: Point; snapshot: FloorPlan }
  | { kind: "vertex"; pointerId: number; from: Point; wallId: string; snapshot: FloorPlan }
  | { kind: "opening"; pointerId: number; openingId: string; snapshot: FloorPlan }
  | { kind: "box"; pointerId: number; anchor: Point; current: Point; hit: ReturnType<typeof hitTest>; dimId: string | null }
  | { kind: "measure"; pointerId: number; origin: Point; moved: boolean; finishing: boolean }
  | { kind: "place"; pointerId: number; placeKind: FixtureKind }
  | { kind: "balcony"; pointerId: number; start: Point }
  | { kind: "shiftBalcony"; pointerId: number; id: string; origin: Point; snapshot: FloorPlan }
  | { kind: "fixture"; pointerId: number; id: string; origin: Point; snapshot: FloorPlan }
  | { kind: "spin"; pointerId: number; id: string; snapshot: FloorPlan }
  | { kind: "resizeFixture"; pointerId: number; id: string; corner: number; snapshot: FloorPlan }
  | { kind: "resizeBalcony"; pointerId: number; id: string; corner: number; snapshot: FloorPlan }
  | { kind: "pending"; pointerId: number; x: number; y: number; world: Point; hit: ReturnType<typeof hitTest>; dimId: string | null };

export function PlanCanvas() {
  const editor = useEditor();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View>({ scale: 0.04, x: 40, y: 40 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; scale: number; midX: number; midY: number; ox: number; oy: number } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const draftRef = useRef<{ a: Point; b: Point; kind: SnapKind } | null>(null);
  const measureRef = useRef<{ a: Point; b: Point; kind: SnapKind } | null>(null);
  const fixtureGhostRef = useRef<Omit<Fixture, "id"> | null>(null);
  const balconyGhostRef = useRef<Omit<Balcony, "id"> | null>(null);
  const measureAnchorRef = useRef<Point | null>(null);
  const epochSeen = useRef(editor.toolEpoch);
  const [measureStep, setMeasureStep] = useState<1 | 2>(1);
  const boxRef = useRef<{ a: Point; b: Point } | null>(null);
  const hoverRef = useRef<Point | null>(null);
  const cursorRef = useRef<{ point: Point; kind: SnapKind } | null>(null);
  const snapKindRef = useRef<SnapKind | null>(null);
  const shiftRef = useRef(false);
  const lastWorldRef = useRef<Point | null>(null);
  const resnapRef = useRef<() => void>(() => {});
  const previewRef = useRef<FloorPlan | null>(null);
  const editorRef = useRef(editor);

  const redraw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const current = editorRef.current;
    const project = current.project;
    const real = floorOf(project);
    const floor = previewRef.current ?? real;
    const other = neighborFloor(project);
    drawPlan(canvas, {
      floor,
      ghost: current.showGhost && other ? other.walls : [],
      rooms: findRooms(floor.walls),
      selection: current.selection,
      draft: draftRef.current,
      measure: measureRef.current,
      box: boxRef.current,
      hover: hoverRef.current,
      cursor: cursorRef.current,
      snapMark: current.tool === "dimension",
      fixtureGhost: fixtureGhostRef.current,
      balconyGhost: balconyGhostRef.current,
      grid: current.grid,
      view: viewRef.current,
    });
  };

  const fit = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const walls = floorOf(editorRef.current.project).walls;
    const bounds = boundsOfWalls(walls, walls.length ? 900 : 0);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 2 || height < 2) return;
    const worldW = Math.max(1000, bounds.maxX - bounds.minX);
    const worldH = Math.max(1000, bounds.maxY - bounds.minY);
    const scale = Math.min((width - 72) / worldW, (height - 88) / worldH);
    viewRef.current.scale = Math.min(0.35, Math.max(0.004, scale));
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    viewRef.current.x = width / 2 - cx * viewRef.current.scale;
    viewRef.current.y = height / 2 - cy * viewRef.current.scale;
    redraw();
  };

  const zoomAt = (sx: number, sy: number, factor: number) => {
    const view = viewRef.current;
    const next = Math.min(0.35, Math.max(0.004, view.scale * factor));
    const worldX = (sx - view.x) / view.scale;
    const worldY = (sy - view.y) / view.scale;
    view.scale = next;
    view.x = sx - worldX * next;
    view.y = sy - worldY * next;
    redraw();
  };

  const axisLock = (shiftKey: boolean) => editorRef.current.ortho || shiftRef.current || shiftKey;

  resnapRef.current = () => {
    const drag = dragRef.current;
    const world = lastWorldRef.current;
    if (!drag || !world) return;
    const current = editorRef.current;
    const floor = floorOf(current.project);
    if (drag.kind === "draw") {
      const snapped = axisLock(false)
        ? snapPointer(world, current.grid, viewRef.current.scale, guidesOf(floor), drag.start)
        : snapPlanPoint(world, floor.walls, current.grid, viewRef.current.scale, drag.start);
      draftRef.current = { a: drag.start, b: snapped.point, kind: snapped.kind };
      redraw();
    } else if (drag.kind === "vertex") {
      const snapped = axisLock(false)
        ? snapPointer(
            world,
            current.grid,
            viewRef.current.scale,
            drag.snapshot.walls.map((wall) => ({ a: wall.a, b: wall.b })),
            drag.from,
            drag.from,
          )
        : snapPlanPoint(world, drag.snapshot.walls, current.grid, viewRef.current.scale, drag.from);
      previewRef.current = withWalls(drag.snapshot, moveVertex(drag.snapshot.walls, drag.from, snapped.point, drag.wallId));
      redraw();
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Shift") return;
      shiftRef.current = event.type === "keydown";
      resnapRef.current();
    };
    const onBlur = () => {
      shiftRef.current = false;
      resnapRef.current();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    editorRef.current = editor;
    redraw();
  });

  useEffect(() => {
    fit();
    // fit when the editor asks, or the first time a floor's contents are replaced
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor.fitToken]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let lastWidth = 0;
    const observer = new ResizeObserver(() => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.clientWidth < 2) return;
      if (Math.abs(canvas.clientWidth - lastWidth) > 80) {
        lastWidth = canvas.clientWidth;
        fit();
        return;
      }
      redraw();
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomAt(event.clientX - rect.left, event.clientY - rect.top, event.deltaY < 0 ? 1.08 : 0.92);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const worldFromEvent = (event: { clientX: number; clientY: number }): Point => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const view = viewRef.current;
    return {
      x: (event.clientX - rect.left - view.x) / view.scale,
      y: (event.clientY - rect.top - view.y) / view.scale,
    };
  };

  const guidesOf = (floor: FloorPlan) => floor.walls.map((wall) => ({ a: wall.a, b: wall.b }));

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button === 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2) {
      beginPinch();
      return;
    }
    if (event.button === 1) {
      dragRef.current = { kind: "pan", pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    const current = editorRef.current;
    if ((event.altKey || event.metaKey) && !current.viewLocked && (current.tool === "wall" || current.tool === "select")) {
      const floor = floorOf(current.project);
      const world = worldFromEvent(event);
      const hit = hitTest(world, floor, findRooms(floor.walls), viewRef.current.scale, { vertices: true });
      const wallId = wallIdForModifierClick(hit);
      dragRef.current = null;
      if (wallId) current.toggleWall(wallId);
      else dragRef.current = { kind: "pan", pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      redraw();
      return;
    }
    if (current.viewLocked) {
      const floor = floorOf(current.project);
      const world = worldFromEvent(event);
      const selectedId = current.selection?.type === "fixture" && current.selection.ids.length === 1 ? current.selection.ids[0] : null;
      const selectedFixture = selectedId ? floor.fixtures.find((item) => item.id === selectedId) ?? null : null;
      const selectedBalconyId = current.selection?.type === "balcony" && current.selection.ids.length === 1 ? current.selection.ids[0] : null;
      const selectedBalcony = selectedBalconyId ? (floor.balconies ?? []).find((item) => item.id === selectedBalconyId) ?? null : null;
      const onHandle = Boolean(
        (selectedFixture && (nearCorner(world, fixtureCorners(selectedFixture), viewRef.current.scale) !== null || nearRotateHandle(world, selectedFixture, viewRef.current.scale)))
        || (selectedBalcony && nearCorner(world, balconyQuad(selectedBalcony), viewRef.current.scale) !== null),
      );
      const hit = hitTest(world, floor, findRooms(floor.walls), viewRef.current.scale, { vertices: true });
      if (lockedGestureEditsPlan(current.tool, hit?.type ?? null, onHandle)) current.showToast(LOCKED_EDIT_TOAST);
      dragRef.current = { kind: "pan", pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    const floor = floorOf(current.project);
    const world = worldFromEvent(event);
    if (current.tool === "dimension") {
      const anchor = measureAnchorRef.current;
      const snapped = snapDimensionPoint(world, floor.walls, current.grid, viewRef.current.scale, anchor);
      cursorRef.current = snapped;
      if (!anchor) {
        measureAnchorRef.current = snapped.point;
        measureRef.current = { a: snapped.point, b: snapped.point, kind: snapped.kind };
        dragRef.current = { kind: "measure", pointerId: event.pointerId, origin: snapped.point, moved: false, finishing: false };
        setMeasureStep(2);
      } else {
        measureRef.current = { a: anchor, b: snapped.point, kind: snapped.kind };
        dragRef.current = { kind: "measure", pointerId: event.pointerId, origin: anchor, moved: false, finishing: true };
      }
      if (snapped.kind === "endpoint") navigator.vibrate?.(10);
      redraw();
      return;
    }
    if (current.tool === "balcony") {
      if (floor.level < 2) {
        current.showToast("阳台用在二层及以上。");
        return;
      }
      dragRef.current = { kind: "balcony", pointerId: event.pointerId, start: world };
      balconyGhostRef.current = null;
      redraw();
      return;
    }
    if (isFixtureKind(current.tool)) {
      const pose = fixturePose(current.tool, world, floor.walls, current.grid, current.fixtureSize[current.tool]);
      fixtureGhostRef.current = { kind: current.tool, ...pose };
      dragRef.current = { kind: "place", pointerId: event.pointerId, placeKind: current.tool };
      redraw();
      return;
    }
    if (current.tool === "wall") {
      shiftRef.current = event.shiftKey;
      const snapped = snapPlanPoint(world, floor.walls, current.grid, viewRef.current.scale);
      cursorRef.current = snapped;
      draftRef.current = { a: snapped.point, b: snapped.point, kind: snapped.kind };
      dragRef.current = { kind: "draw", pointerId: event.pointerId, start: snapped.point };
      redraw();
      return;
    }
    const selectedId = current.selection?.type === "fixture" && current.selection.ids.length === 1 ? current.selection.ids[0] : null;
    const selectedFixture = selectedId ? floor.fixtures.find((item) => item.id === selectedId) ?? null : null;
    const selectedBalconyId = current.selection?.type === "balcony" && current.selection.ids.length === 1 ? current.selection.ids[0] : null;
    const selectedBalcony = selectedBalconyId ? (floor.balconies ?? []).find((item) => item.id === selectedBalconyId) ?? null : null;
    if (current.tool === "select" && selectedFixture) {
      const corner = nearCorner(world, fixtureCorners(selectedFixture), viewRef.current.scale);
      if (corner !== null) {
        dragRef.current = { kind: "resizeFixture", pointerId: event.pointerId, id: selectedFixture.id, corner, snapshot: floor };
        redraw();
        return;
      }
    }
    if (current.tool === "select" && selectedBalcony) {
      const corner = nearCorner(world, balconyQuad(selectedBalcony), viewRef.current.scale);
      if (corner !== null) {
        dragRef.current = { kind: "resizeBalcony", pointerId: event.pointerId, id: selectedBalcony.id, corner, snapshot: floor };
        redraw();
        return;
      }
    }
    if (current.tool === "select" && selectedFixture && nearRotateHandle(world, selectedFixture, viewRef.current.scale)) {
      dragRef.current = { kind: "spin", pointerId: event.pointerId, id: selectedFixture.id, snapshot: floor };
      redraw();
      return;
    }
    const rooms = findRooms(floor.walls);
    const dimId = current.tool === "select" || current.tool === "multi"
      ? hitDimension(world, floor.dimensions, viewRef.current.scale)
      : null;
    const selectedWall = current.selection?.type === "wall" && current.selection.ids.length === 1
      ? current.selection.ids[0]
      : null;
    dragRef.current = {
      kind: "pending",
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      world,
      hit: hitTest(world, floor, rooms, viewRef.current.scale, {
        vertices: current.tool === "select" || current.tool === "multi",
        preferWallId: current.tool === "select" ? selectedWall : null,
      }),
      dimId,
    };
  };

  const updateHover = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const current = editorRef.current;
    if (current.mode !== "2d") return;
    const floor = floorOf(current.project);
    const world = worldFromEvent(event);
    if (current.tool === "dimension") {
      const snapped = snapDimensionPoint(world, floor.walls, current.grid, viewRef.current.scale, measureAnchorRef.current);
      const prev = cursorRef.current;
      cursorRef.current = snapped;
      if (measureAnchorRef.current) {
        measureRef.current = { a: measureAnchorRef.current, b: snapped.point, kind: snapped.kind };
      }
      if (!prev || prev.kind !== snapped.kind || prev.point.x !== snapped.point.x || prev.point.y !== snapped.point.y) redraw();
      return;
    }
    if (current.tool === "wall") {
      const snapped = snapPlanPoint(world, floor.walls, current.grid, viewRef.current.scale);
      const prev = cursorRef.current;
      cursorRef.current = snapped;
      if (!prev || prev.kind !== snapped.kind || prev.point.x !== snapped.point.x || prev.point.y !== snapped.point.y) redraw();
      return;
    }
    if (cursorRef.current) {
      cursorRef.current = null;
      redraw();
    }
    if (current.tool !== "select") {
      if (hoverRef.current) {
        hoverRef.current = null;
        redraw();
      }
      return;
    }
    const selectedWall = current.selection?.type === "wall" && current.selection.ids.length === 1
      ? current.selection.ids[0]
      : null;
    const hit = hitTest(world, floor, findRooms(floor.walls), viewRef.current.scale, {
      vertices: true,
      preferWallId: selectedWall,
    });
    const next = hit?.type === "vertex" ? hit.point : null;
    const prev = hoverRef.current;
    if ((prev && next && prev.x === next.x && prev.y === next.y) || (!prev && !next)) return;
    hoverRef.current = next;
    redraw();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(event.pointerId)) {
      updateHover(event);
      return;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2) {
      movePinch();
      return;
    }
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const current = editorRef.current;
    const floor = floorOf(current.project);
    const world = worldFromEvent(event);

    if (drag.kind === "pan") {
      viewRef.current.x += event.clientX - drag.x;
      viewRef.current.y += event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      redraw();
      return;
    }

    if (drag.kind === "measure") {
      const snapped = snapDimensionPoint(world, floor.walls, current.grid, viewRef.current.scale, drag.origin);
      if (Math.hypot(snapped.point.x - drag.origin.x, snapped.point.y - drag.origin.y) * viewRef.current.scale > 8) drag.moved = true;
      if (snapped.kind === "endpoint" && snapKindRef.current !== "endpoint") navigator.vibrate?.(10);
      snapKindRef.current = snapped.kind;
      cursorRef.current = snapped;
      measureRef.current = { a: drag.origin, b: snapped.point, kind: snapped.kind };
      redraw();
      return;
    }

    if (drag.kind === "balcony") {
      balconyGhostRef.current = balconyDraft(drag.start, world, floor.walls);
      redraw();
      return;
    }

    if (drag.kind === "place") {
      const pose = fixturePose(drag.placeKind, world, floor.walls, current.grid, current.fixtureSize[drag.placeKind]);
      fixtureGhostRef.current = { kind: drag.placeKind, ...pose };
      redraw();
      return;
    }

    if (drag.kind === "draw") {
      lastWorldRef.current = world;
      shiftRef.current = event.shiftKey;
      const locked = axisLock(event.shiftKey);
      const snapped = locked
        ? snapPointer(world, current.grid, viewRef.current.scale, guidesOf(floor), drag.start)
        : snapPlanPoint(world, floor.walls, current.grid, viewRef.current.scale, drag.start);
      if (snapped.kind === "endpoint" && snapKindRef.current !== "endpoint") navigator.vibrate?.(10);
      snapKindRef.current = snapped.kind;
      draftRef.current = { a: drag.start, b: snapped.point, kind: snapped.kind };
      redraw();
      return;
    }

    if (drag.kind === "box") {
      drag.current = world;
      boxRef.current = { a: drag.anchor, b: world };
      redraw();
      return;
    }

    if (drag.kind === "pending") {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 10) return;
      const hit = drag.hit;
      if (current.tool === "multi") {
        dragRef.current = { kind: "box", pointerId: drag.pointerId, anchor: drag.world, current: world, hit: drag.hit, dimId: drag.dimId };
        boxRef.current = { a: drag.world, b: world };
        redraw();
        return;
      }
      if (current.tool === "select" && drag.dimId) {
        dragRef.current = { kind: "pan", pointerId: drag.pointerId, x: event.clientX, y: event.clientY };
        return;
      }
      if (current.tool === "select" && hit?.type === "balcony") {
        dragRef.current = { kind: "shiftBalcony", pointerId: drag.pointerId, id: hit.id, origin: drag.world, snapshot: floor };
        current.select({ type: "balcony", ids: [hit.id] });
      } else if (current.tool === "select" && hit?.type === "fixture") {
        dragRef.current = { kind: "fixture", pointerId: drag.pointerId, id: hit.id, origin: drag.world, snapshot: floor };
        current.select({ type: "fixture", ids: [hit.id] });
        hoverRef.current = null;
      } else if (current.tool === "select" && hit?.type === "vertex") {
        dragRef.current = { kind: "vertex", pointerId: drag.pointerId, from: hit.point, wallId: hit.wallId, snapshot: floor };
        const selected = current.selection?.type === "wall" ? current.selection.ids : [];
        if (selected.length !== 1 || selected[0] !== hit.wallId) current.select({ type: "wall", ids: [hit.wallId] });
        hoverRef.current = null;
      } else if (current.tool === "select" && hit?.type === "opening") {
        dragRef.current = { kind: "opening", pointerId: drag.pointerId, openingId: hit.id, snapshot: floor };
      } else if (current.tool === "select" && hit?.type === "wall") {
        dragRef.current = { kind: "wall", pointerId: drag.pointerId, wallId: hit.id, origin: drag.world, snapshot: floor };
      } else {
        dragRef.current = { kind: "pan", pointerId: drag.pointerId, x: event.clientX, y: event.clientY };
      }
      onPointerMove(event);
      return;
    }

    if (drag.kind === "wall") {
      const wall = drag.snapshot.walls.find((item) => item.id === drag.wallId);
      if (!wall) return;
      const delta = { x: world.x - drag.origin.x, y: world.y - drag.origin.y };
      const shift = snapWallShift(wall, drag.snapshot.walls, delta, current.grid);
      const moved = translateWall(drag.snapshot.walls, drag.wallId, shift);
      previewRef.current = moved ? withWalls(drag.snapshot, moved) : drag.snapshot;
      redraw();
      return;
    }

    if (drag.kind === "vertex") {
      lastWorldRef.current = world;
      shiftRef.current = event.shiftKey;
      const locked = axisLock(event.shiftKey);
      const snapped = locked
        ? snapPointer(
            world,
            current.grid,
            viewRef.current.scale,
            drag.snapshot.walls.map((item) => ({ a: item.a, b: item.b })),
            drag.from,
            drag.from,
          )
        : snapPlanPoint(world, drag.snapshot.walls, current.grid, viewRef.current.scale, drag.from);
      cursorRef.current = snapped.kind === "endpoint" ? snapped : null;
      const moved = moveVertex(drag.snapshot.walls, drag.from, snapped.point, drag.wallId);
      previewRef.current = withWalls(drag.snapshot, moved);
      redraw();
      return;
    }

    if (drag.kind === "shiftBalcony") {
      const item = drag.snapshot.balconies.find((balcony) => balcony.id === drag.id);
      if (!item) return;
      const dx = world.x - drag.origin.x;
      const dy = world.y - drag.origin.y;
      previewRef.current = {
        ...drag.snapshot,
        balconies: drag.snapshot.balconies.map((balcony) => balcony.id === item.id
          ? { ...balcony, a: { x: item.a.x + dx, y: item.a.y + dy }, b: { x: item.b.x + dx, y: item.b.y + dy } }
          : balcony),
      };
      redraw();
      return;
    }

    if (drag.kind === "fixture") {
      const item = drag.snapshot.fixtures.find((fixture) => fixture.id === drag.id);
      if (!item) return;
      const x = snapValue(item.x + world.x - drag.origin.x, current.grid);
      const y = snapValue(item.y + world.y - drag.origin.y, current.grid);
      previewRef.current = {
        ...drag.snapshot,
        fixtures: drag.snapshot.fixtures.map((fixture) => (fixture.id === item.id ? { ...fixture, x, y } : fixture)),
      };
      redraw();
      return;
    }

    if (drag.kind === "resizeFixture") {
      const item = drag.snapshot.fixtures.find((fixture) => fixture.id === drag.id);
      if (!item) return;
      const next = resizeFixture(item, drag.corner, world, current.grid);
      previewRef.current = {
        ...drag.snapshot,
        fixtures: drag.snapshot.fixtures.map((fixture) => (fixture.id === item.id ? next : fixture)),
      };
      redraw();
      return;
    }

    if (drag.kind === "resizeBalcony") {
      const item = drag.snapshot.balconies.find((balcony) => balcony.id === drag.id);
      if (!item) return;
      const next = resizeBalcony(item, drag.corner, world, current.grid, drag.snapshot.walls);
      previewRef.current = {
        ...drag.snapshot,
        balconies: drag.snapshot.balconies.map((balcony) => (balcony.id === item.id ? next : balcony)),
      };
      redraw();
      return;
    }

    if (drag.kind === "spin") {
      const item = drag.snapshot.fixtures.find((fixture) => fixture.id === drag.id);
      if (!item) return;
      const rotation = angleFromHandle({ x: item.x, y: item.y }, world);
      previewRef.current = {
        ...drag.snapshot,
        fixtures: drag.snapshot.fixtures.map((fixture) => (fixture.id === item.id ? { ...fixture, rotation } : fixture)),
      };
      redraw();
      return;
    }

    if (drag.kind === "opening") {
      const opening = drag.snapshot.openings.find((item) => item.id === drag.openingId);
      const wall = drag.snapshot.walls.find((item) => item.id === opening?.wallId);
      if (!opening || !wall) return;
      const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
      const abx = wall.b.x - wall.a.x;
      const aby = wall.b.y - wall.a.y;
      const t = ((world.x - wall.a.x) * abx + (world.y - wall.a.y) * aby) / (length * length);
      const offset = snapValue(t * length, current.grid);
      const fitted = clampOpening({ ...opening, offset }, wall, drag.snapshot.storyHeight);
      if (fitted && !overlaps(fitted, drag.snapshot.openings)) {
        previewRef.current = {
          ...drag.snapshot,
          openings: drag.snapshot.openings.map((item) => (item.id === opening.id ? fitted : item)),
        };
      }
      redraw();
    }
  };

  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const current = editorRef.current;
    const floor = floorOf(current.project);

    if (drag.kind === "measure") {
      const preview = measureRef.current;
      snapKindRef.current = null;
      const commit = drag.finishing || drag.moved;
      if (!commit || !preview) {
        redraw();
        return;
      }
      const length = Math.hypot(preview.b.x - preview.a.x, preview.b.y - preview.a.y);
      if (length < 80) {
        current.showToast("两点太近了，请再点远一点。");
        measureAnchorRef.current = drag.origin;
        measureRef.current = { a: drag.origin, b: preview.b, kind: preview.kind };
        redraw();
        return;
      }
      const id = uid("dim");
      measureAnchorRef.current = null;
      measureRef.current = null;
      cursorRef.current = null;
      setMeasureStep(1);
      current.applyFloor(
        {
          ...floor,
          dimensions: [...floor.dimensions, { id, a: roundPoint(preview.a), b: roundPoint(preview.b) }],
        },
        { selection: { type: "dimension", ids: [id] }, toast: `已标上 ${formatMeters(length)}。` },
      );
      navigator.vibrate?.(8);
      redraw();
      return;
    }

    if (drag.kind === "balcony") {
      const draft = balconyGhostRef.current;
      balconyGhostRef.current = null;
      if (draft) {
        const id = uid("bal");
        current.applyFloor(
          { ...floor, balconies: [...(floor.balconies ?? []), { ...draft, id }] },
          { selection: { type: "balcony", ids: [id] }, toast: "已放下阳台。" },
        );
        current.setTool("select");
        navigator.vibrate?.(8);
      }
      redraw();
      return;
    }

    if (drag.kind === "place") {
      const ghost = fixtureGhostRef.current;
      fixtureGhostRef.current = null;
      if (ghost && isFixtureKind(ghost.kind)) {
        const id = uid(ghost.kind);
        current.applyFloor(
          { ...floor, fixtures: [...floor.fixtures, { ...ghost, id }] },
          { selection: { type: "fixture", ids: [id] }, toast: `已放下${FIXTURE_LABEL[ghost.kind]}。` },
        );
        current.setTool("select");
        navigator.vibrate?.(8);
      }
      redraw();
      return;
    }

    if (drag.kind === "draw") {
      const draft = draftRef.current;
      draftRef.current = null;
      snapKindRef.current = null;
      if (draft) {
        const result = addWall(floor, draft.a, draft.b, current.defaultThickness);
        if (typeof result === "string") {
          const length = Math.hypot(draft.b.x - draft.a.x, draft.b.y - draft.a.y);
          if (length > 12) current.showToast(result);
        } else {
          current.applyFloor(result);
          navigator.vibrate?.(8);
        }
      }
      redraw();
      return;
    }

    if (drag.kind === "box") {
      boxRef.current = null;
      const moved = Math.hypot(drag.current.x - drag.anchor.x, drag.current.y - drag.anchor.y) * viewRef.current.scale;
      if (moved < 28) {
        if (drag.hit?.type === "balcony") current.select(toggleSelectable(current.selection, "balcony", drag.hit.id));
        else if (drag.hit?.type === "fixture") current.select(toggleSelectable(current.selection, "fixture", drag.hit.id));
        else if (drag.dimId) current.select(toggleSelectable(current.selection, "dimension", drag.dimId));
        else {
          const wallId = drag.hit?.type === "wall" ? drag.hit.id : drag.hit?.type === "vertex" ? drag.hit.wallId : null;
          if (wallId) current.select(toggleSelectable(current.selection, "wall", wallId));
        }
      } else {
        const ids = wallsInRect(floor.walls, drag.anchor, drag.current);
        const dimIds = dimensionsInRect(floor.dimensions, drag.anchor, drag.current, viewRef.current.scale);
        const fixtureIds = fixturesInRect(floor.fixtures, drag.anchor, drag.current);
        const balconyIds = balconiesInRect(floor.balconies ?? [], drag.anchor, drag.current);
        if (ids.length > 0 || dimIds.length > 0 || fixtureIds.length > 0 || balconyIds.length > 0) {
          current.select(addSelectable(current.selection, ids, dimIds, fixtureIds, balconyIds));
        }
      }
      redraw();
      return;
    }

    if (drag.kind === "pending") {
      const hit = drag.hit;
      if (current.tool === "multi") {
        if (hit?.type === "balcony") current.select(toggleSelectable(current.selection, "balcony", hit.id));
        else if (hit?.type === "fixture") current.select(toggleSelectable(current.selection, "fixture", hit.id));
        else if (drag.dimId) current.select(toggleSelectable(current.selection, "dimension", drag.dimId));
        else {
          const wallId = hit?.type === "wall" ? hit.id : hit?.type === "vertex" ? hit.wallId : null;
          if (wallId) current.select(toggleSelectable(current.selection, "wall", wallId));
        }
        redraw();
        return;
      }
      if (hit?.type === "balcony" && current.tool === "select") {
        current.select({ type: "balcony", ids: [hit.id] });
        redraw();
        return;
      }
      if (hit?.type === "fixture" && current.tool === "select") {
        current.select({ type: "fixture", ids: [hit.id] });
        redraw();
        return;
      }
      if (drag.dimId && current.tool === "select") {
        current.select({ type: "dimension", ids: [drag.dimId] });
        redraw();
        return;
      }
      if (current.tool === "door" || current.tool === "window") {
        if (hit?.type === "opening") current.select({ type: "opening", id: hit.id });
        else if (hit?.type === "wall") {
          const result = placeOpening(
            floor,
            hit.id,
            hit.offset,
            current.tool,
            current.tool === "door" ? current.doorSize : current.windowSize,
          );
          if (typeof result === "string") current.showToast(result);
          else {
            current.applyFloor(result.floor, { selection: { type: "opening", id: result.id } });
            current.setTool("select");
          }
        } else current.showToast("请点在墙身上。");
      } else if (hit?.type === "vertex") current.select({ type: "wall", ids: [hit.wallId] });
      else if (hit?.type === "opening") current.select({ type: "opening", id: hit.id });
      else if (hit?.type === "wall") current.select({ type: "wall", ids: [hit.id] });
      else if (hit?.type === "room") current.select({ type: "room", key: hit.key });
      else current.select(null);
      redraw();
      return;
    }

    if (drag.kind === "wall" || drag.kind === "vertex" || drag.kind === "opening" || drag.kind === "fixture" || drag.kind === "spin" || drag.kind === "shiftBalcony" || drag.kind === "resizeFixture" || drag.kind === "resizeBalcony") {
      const preview = previewRef.current;
      previewRef.current = null;
      if (preview && JSON.stringify(preview) !== JSON.stringify(drag.snapshot)) {
        const keep = drag.kind === "opening"
          ? { type: "opening" as const, id: drag.openingId }
          : drag.kind === "wall"
            ? { type: "wall" as const, ids: [drag.wallId] }
            : drag.kind === "fixture" || drag.kind === "spin" || drag.kind === "resizeFixture"
              ? { type: "fixture" as const, ids: [drag.id] }
              : drag.kind === "shiftBalcony" || drag.kind === "resizeBalcony"
                ? { type: "balcony" as const, ids: [drag.id] }
                : current.selection;
        current.applyFloor(preview, { selection: keep });
      }
      redraw();
    }
  };

  const beginPinch = () => {
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return;
    draftRef.current = null;
    fixtureGhostRef.current = null;
    balconyGhostRef.current = null;
    measureRef.current = null;
    measureAnchorRef.current = null;
    setMeasureStep(1);
    previewRef.current = null;
    boxRef.current = null;
    dragRef.current = null;
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const view = viewRef.current;
    pinchRef.current = {
      dist: Math.max(dist, 1),
      scale: view.scale,
      midX: (pts[0].x + pts[1].x) / 2,
      midY: (pts[0].y + pts[1].y) / 2,
      ox: view.x,
      oy: view.y,
    };
  };

  const movePinch = () => {
    const pinch = pinchRef.current;
    const canvas = canvasRef.current;
    if (!pinch || !canvas) return;
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return;
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;
    const rect = canvas.getBoundingClientRect();
    const localMidX = pinch.midX - rect.left;
    const localMidY = pinch.midY - rect.top;
    const nextScale = Math.min(0.35, Math.max(0.004, pinch.scale * (dist / pinch.dist)));
    const worldX = (localMidX - pinch.ox) / pinch.scale;
    const worldY = (localMidY - pinch.oy) / pinch.scale;
    const nowX = midX - rect.left;
    const nowY = midY - rect.top;
    viewRef.current.scale = nextScale;
    viewRef.current.x = nowX - worldX * nextScale;
    viewRef.current.y = nowY - worldY * nextScale;
    redraw();
  };

  const active = floorOf(editor.project);
  const bounds = boundsOfWalls(active.walls, 0);
  const hasWalls = active.walls.length > 0;
  const below = editor.project.floors.find((item) => item.level === active.level - 1) ?? null;
  const otherHasWalls = Boolean(below && below.walls.length > 0);
  const showCoach = !editor.coachSeen && editor.project.floors.every((floor) => floor.walls.length === 0);
  const selectedCount = editor.selection?.type === "wall"
    ? editor.selection.ids.length
    : editor.selection?.type === "dimension"
      ? editor.selection.ids.length
      : editor.selection?.type === "fixture"
      ? editor.selection.ids.length
      : editor.selection?.type === "group"
        ? editor.selection.walls.length + editor.selection.dimensions.length + editor.selection.fixtures.length
        : 0;
  if (epochSeen.current !== editor.toolEpoch) {
    epochSeen.current = editor.toolEpoch;
    measureAnchorRef.current = null;
    measureRef.current = null;
    fixtureGhostRef.current = null;
    balconyGhostRef.current = null;
    cursorRef.current = null;
    if (measureStep !== 1) setMeasureStep(1);
  }

  return (
    <div ref={wrapRef} className="plan-stage absolute inset-0">
      <canvas
        ref={canvasRef}
        className="h-full w-full touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          if (measureAnchorRef.current) return;
          cursorRef.current = null;
          hoverRef.current = null;
          redraw();
        }}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div className="pointer-events-none absolute inset-0">
        {hasWalls ? (
          <div className="absolute top-3 left-16 text-sm font-bold text-[#241f1b] [text-shadow:0_0_6px_#f3eee6,0_0_2px_#f3eee6] md:left-3">
            面宽 {meters(bounds.maxX - bounds.minX)} · 进深 {meters(bounds.maxY - bounds.minY)}
          </div>
        ) : null}
        <div className="absolute top-3 right-3 flex h-12 w-12 flex-col items-center justify-center rounded-full bg-white/92 text-xs font-bold shadow-sm ring-1 ring-black/5">
          <span className="text-base leading-none">北</span>
          <span className="-mt-0.5 text-[10px]">↑</span>
        </div>
        <div className="pointer-events-auto absolute right-3 bottom-3 hidden flex-col gap-2 md:flex">
          <Button type="button" variant="outline" className="step-btn bg-white" onClick={() => zoomAt(centerOf(canvasRef.current).x, centerOf(canvasRef.current).y, 1.2)} aria-label="放大">＋</Button>
          <Button type="button" variant="outline" className="step-btn bg-white" onClick={() => zoomAt(centerOf(canvasRef.current).x, centerOf(canvasRef.current).y, 1 / 1.2)} aria-label="缩小">－</Button>
          <Button type="button" variant="outline" className="h-11 rounded-xl bg-white px-3 font-bold" onClick={fit}>适应</Button>
        </div>

        {editor.tool === "dimension" ? (
          <div className="pointer-events-none absolute inset-x-3 top-16 flex justify-center">
            <div className="rounded-full bg-white/95 px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5">
              {measureStep === 2 ? "再点第二个点，长度会跟着移动" : "点第一个点。会吸到墙角、交点和墙上"}
            </div>
          </div>
        ) : null}

        {editor.tool === "balcony" ? (
          <div className="pointer-events-none absolute inset-x-3 top-16 flex justify-center">
            <div className="rounded-full bg-white/95 px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5">
              贴着外墙按住，向外拖出阳台
            </div>
          </div>
        ) : null}

        {isFixtureKind(editor.tool) ? (
          <div className="pointer-events-none absolute inset-x-3 top-16 flex justify-center">
            <div className="rounded-full bg-white/95 px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5">
              点在地面上放下{FIXTURE_LABEL[editor.tool]}
            </div>
          </div>
        ) : null}

        {editor.tool === "multi" && selectedCount === 0 ? (
          <div className="pointer-events-none absolute inset-x-3 top-16 flex justify-center">
            <div className="rounded-full bg-white/95 px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5">
              点墙、尺寸或家具加入或去掉，按住拖动可框选
            </div>
          </div>
        ) : null}

        {showCoach ? (
          <div className="pointer-events-auto absolute inset-x-3 top-20 rounded-3xl bg-white p-4 shadow-lg ring-1 ring-black/5">
            <div className="text-lg font-bold">从一面墙开始</div>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              点下面的「画墙」，按住起点拖到终点。可以画斜墙；要横平竖直，打开「更多」里的直角，或在电脑上按住 Shift。围成一圈，中间就是房间。
            </p>
            <div className="mt-3 flex gap-2">
              <Button type="button" className="tool-btn flex-1" onClick={editor.loadExample}>先看示例房子</Button>
              <Button type="button" variant="outline" className="tool-btn flex-1 bg-white" onClick={editor.dismissCoach}>我来画</Button>
            </div>
          </div>
        ) : null}

        {!hasWalls && !showCoach ? (
          <div className="pointer-events-none absolute inset-x-4 top-20 rounded-2xl bg-white/92 px-4 py-3 text-sm leading-6 shadow-sm ring-1 ring-black/5">
            {otherHasWalls ? (
              editor.showGhost ? (
                `${floorLabel(active.level)}还是空的。绿色淡影是${floorLabel(below!.level)}，可以照着描，也可以在「更多」里把下面那一层复制上来。`
              ) : (
                <div>
                  <p>
                    {floorLabel(active.level)}还是空的。{floorLabel(below!.level)}的墙线淡影关着，所以这里看不见。打开「更多」，把「显示另一层淡影」打开，就能照着描。也可以在「更多」里把下面那一层复制上来。
                  </p>
                  <button
                    type="button"
                    className="pointer-events-auto mt-2 h-10 rounded-xl bg-[#241f1b] px-3 text-sm font-bold text-white"
                    onClick={() => editor.setShowGhost(true)}
                  >
                    打开淡影
                  </button>
                </div>
              )
            ) : (
              "这一层还没有墙。点「画墙」，在格子上按住拖动。"
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function meters(mm: number): string {
  return `${(mm / 1000).toFixed(2)}m`;
}

function centerOf(canvas: HTMLCanvasElement | null): Point {
  if (!canvas) return { x: 0, y: 0 };
  return { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
}
