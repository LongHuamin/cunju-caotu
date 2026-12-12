import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createExampleProject } from "@/lib/example";
import { findRooms } from "@/lib/rooms";
import {
  canAddFloor,
  changeWallLength,
  clampOpening,
  copyFloor,
  emptyFloor,
  floorIsEmpty,
  floorLabel,
  floorOf,
  overlaps,
  renameRoom,
  replaceFloor,
  setStoryHeight,
  uid,
  withWalls,
} from "@/lib/project";
import { emptySettings, loadFavorites, loadPersisted, parseProjectFile, replaceFavoriteProject, savePersisted, serializeProject, writeFavorites, type Favorite } from "@/lib/storage";
import { buildStairBox, stairLayout } from "@/lib/stair";
import { clampFixtureSize, snapAngle } from "@/lib/fixtures";
import { FIXTURE_DEFAULTS, LIMITS, MAX_FLOORS, type FixtureKind, type FloorPlan, type Mode, type Opening, type Project, type Selection, type Tool } from "@/lib/types";
import type { HouseViewApi } from "@/lib/view-api";
import { EditorContext, type ApplyOptions, type ConfirmState, type EditorContextValue } from "@/state/editor-context";
import { useFamilySync } from "@/state/useFamilySync";

type History = { project: Project; past: Project[]; future: Project[] };

export function EditorProvider({ children }: { children: ReactNode }) {
  const [boot] = useState(() => loadPersisted() ?? emptySettings());
  const [history, setHistory] = useState<History>({ project: boot.project, past: [], future: [] });
  const [tool, setToolState] = useState<Tool>(floorOf(boot.project).walls.length ? "select" : "wall");
  const [toolEpoch, setToolEpoch] = useState(0);
  const [mode, setModeState] = useState<Mode>("2d");
  const [selection, setSelection] = useState<Selection>(null);
  const [grid, setGrid] = useState(boot.grid);
  const [ortho, setOrtho] = useState(boot.ortho);
  const [defaultThickness, setDefaultThicknessState] = useState(boot.defaultThickness);
  const [showGhost, setShowGhost] = useState(boot.showGhost);
  const [showDimensions3d, setShowDimensions3d] = useState(boot.showDimensions3d);
  const [viewLocked, setViewLockedState] = useState(() => {
    try {
      return localStorage.getItem("cunju-caotu-view-lock") === "1";
    } catch {
      return false;
    }
  });
  const [doorSize, setDoorSize] = useState({ width: 900, height: 2100, sill: 0 });
  const [windowSize, setWindowSize] = useState({ width: 1500, height: 1500, sill: 900 });
  const [fixtureSize, setFixtureSizeState] = useState({ ...FIXTURE_DEFAULTS });
  const [favorites, setFavorites] = useState<Favorite[]>(() => loadFavorites());
  const [editingFavoriteId, setEditingFavoriteId] = useState<string | null>(null);
  const [coachSeen, setCoachSeen] = useState(boot.coachSeen);
  const [moreOpen, setMoreOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [fitToken, setFitToken] = useState(0);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [viewFloors, setViewFloors] = useState<"all" | number>("all");
  const viewApi = useRef<HouseViewApi | null>(null);
  const coalesceRef = useRef<{ key: string; at: number } | null>(null);
  const toastTimer = useRef<number>(0);
  const project = history.project;

  useEffect(() => {
    const setHeight = () => {
      const height = window.visualViewport?.height ?? window.innerHeight;
      document.documentElement.style.setProperty("--app-h", `${height}px`);
    };
    setHeight();
    window.addEventListener("resize", setHeight);
    window.visualViewport?.addEventListener("resize", setHeight);
    return () => {
      window.removeEventListener("resize", setHeight);
      window.visualViewport?.removeEventListener("resize", setHeight);
    };
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const setViewLocked = useCallback((locked: boolean) => {
    setViewLockedState(locked);
    try {
      localStorage.setItem("cunju-caotu-view-lock", locked ? "1" : "0");
    } catch {
      // Drawing still works if this browser refuses storage.
    }
    if (locked) showToast("已锁定，画好的线不会被误改；仍可缩放和转动查看。要改图请先解锁");
  }, [showToast]);

  const historyRef = useRef(history);
  const favoritesRef = useRef(favorites);
  const settingsRef = useRef({ grid, ortho, defaultThickness });
  historyRef.current = history;
  favoritesRef.current = favorites;
  settingsRef.current = { grid, ortho, defaultThickness };

  const sync = useFamilySync({
    getSnapshot: () => ({
      project: historyRef.current.project,
      grid: settingsRef.current.grid,
      ortho: settingsRef.current.ortho,
      defaultThickness: settingsRef.current.defaultThickness,
      favorites: favoritesRef.current,
    }),
    applyRemote: (settings, nextFavorites) => {
      setHistory({ project: settings.project, past: [], future: [] });
      setGrid(settings.grid);
      setOrtho(settings.ortho);
      setDefaultThicknessState(settings.defaultThickness);
      setFavorites(nextFavorites);
      setSelection(null);
    },
    showToast,
    askConfirm: setConfirm,
  });

  useEffect(() => {
    savePersisted({ project, grid, ortho, defaultThickness, showGhost, showDimensions3d, coachSeen });
  }, [project, grid, ortho, defaultThickness, showGhost, showDimensions3d, coachSeen]);

  useEffect(() => {
    sync.noteSettings();
  }, [project, grid, ortho, defaultThickness, sync.noteSettings]);

  useEffect(() => {
    writeFavorites(favorites);
    sync.noteFavorites();
  }, [favorites, sync.noteFavorites]);

  const writeHistory = useCallback((next: Project, coalesce?: string) => {
    setHistory((current) => {
      const now = Date.now();
      const same = Boolean(coalesce && coalesceRef.current?.key === coalesce && now - coalesceRef.current.at < 800);
      coalesceRef.current = coalesce ? { key: coalesce, at: now } : null;
      if (same) return { ...current, project: next, future: [] };
      return { project: next, past: [...current.past, current.project].slice(-50), future: [] };
    });
  }, []);

  const updateActive = useCallback((recipe: (floor: FloorPlan, current: Project) => FloorPlan, options?: ApplyOptions) => {
    let nextProject: Project | null = null;
    setHistory((current) => {
      const floor = recipe(floorOf(current.project), current.project);
      if (floor === floorOf(current.project)) {
        nextProject = current.project;
        return current;
      }
      const next = replaceFloor(current.project, floor);
      nextProject = next;
      const coalesce = options?.coalesce;
      const now = Date.now();
      const same = Boolean(coalesce && coalesceRef.current?.key === coalesce && now - coalesceRef.current.at < 800);
      coalesceRef.current = coalesce ? { key: coalesce, at: now } : null;
      if (same) return { ...current, project: next, future: [] };
      return { project: next, past: [...current.past, current.project].slice(-50), future: [] };
    });
    if (!nextProject) return;
    const saved = nextProject;
    setSelection((currentSelection) => {
      const preferred = options?.selection === undefined ? currentSelection : options.selection;
      return validSelection(saved, preferred);
    });
    if (options?.toast) showToast(options.toast);
  }, [showToast]);

  const applyFloor = useCallback((floor: FloorPlan, options?: ApplyOptions) => {
    updateActive(() => floor, options);
  }, [updateActive]);

  const replaceProject = useCallback((next: Project, message?: string) => {
    writeHistory(next);
    setSelection(null);
    setModeState("2d");
    setFitToken((token) => token + 1);
    if (message) showToast(message);
  }, [showToast, writeHistory]);

  const undo = useCallback(() => {
    setHistory((current) => {
      const previous = current.past[current.past.length - 1];
      if (!previous) return current;
      return {
        project: previous,
        past: current.past.slice(0, -1),
        future: [current.project, ...current.future].slice(0, 50),
      };
    });
    setSelection(null);
    coalesceRef.current = null;
  }, []);

  const redo = useCallback(() => {
    setHistory((current) => {
      const next = current.future[0];
      if (!next) return current;
      return {
        project: next,
        past: [...current.past, current.project].slice(-50),
        future: current.future.slice(1),
      };
    });
    setSelection(null);
    coalesceRef.current = null;
  }, []);

  const setFloor = useCallback((level: number) => {
    const target = project.floors.find((floor) => floor.level === level);
    if (!target) return;
    setHistory((current) => ({ ...current, project: { ...current.project, activeFloor: level } }));
    setSelection(null);
    if (target.walls.length === 0) setToolState("wall");
  }, [project]);

  const setTool = useCallback((next: Tool) => {
    setToolState(next);
    setToolEpoch((epoch) => epoch + 1);
    if (next !== "select" && next !== "multi") setSelection(null);
  }, []);

  const setMode = useCallback((next: Mode) => {
    setModeState(next);
    if (next === "3d") setViewFloors("all");
  }, []);

  const value = useMemo<EditorContextValue>(() => ({
    project,
    tool,
    mode,
    selection,
    grid,
    ortho,
    defaultThickness,
    showGhost,
    showDimensions3d,
    viewLocked,
    doorSize,
    windowSize,
    fixtureSize,
    coachSeen,
    moreOpen,
    toast,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    fitToken,
    toolEpoch,
    confirm,
    viewFloors,
    viewApi,
    setTool,
    setMode,
    setFloor,
    undo,
    redo,
    select: setSelection,
    toggleWall: (id: string) => {
      setSelection((current) => {
        const ids = current?.type === "wall" ? [...current.ids] : [];
        const index = ids.indexOf(id);
        if (index >= 0) ids.splice(index, 1);
        else ids.push(id);
        return ids.length > 0 ? { type: "wall", ids } : null;
      });
    },
    addWalls: (ids: string[]) => {
      if (ids.length === 0) return;
      setSelection((current) => {
        const next = new Set(current?.type === "wall" ? current.ids : []);
        for (const id of ids) next.add(id);
        const list = [...next];
        return list.length > 0 ? { type: "wall", ids: list } : null;
      });
    },
    applyFloor,
    replaceProject,
    nudgeStory: (delta: number) => {
      updateActive((floor) => setStoryHeight(floor, floor.storyHeight + delta), { coalesce: "story" });
    },
    deleteSelection: () => {
      if (!selection) {
        showToast("先点一下要删除的墙、门、窗、尺寸或家具。");
        return;
      }
      if (selection.type === "room") {
        showToast("房间是墙围出来的。删掉一面墙，房间就会消失。");
        return;
      }
      if (selection.type === "dimension") {
        const ids = new Set(selection.ids);
        const count = ids.size;
        updateActive(
          (floor) => ({ ...floor, dimensions: floor.dimensions.filter((item) => !ids.has(item.id)) }),
          { selection: null, toast: count > 1 ? `已删除 ${count} 条尺寸。` : "已删除这条尺寸。" },
        );
        return;
      }
      if (selection.type === "fixture") {
        const ids = new Set(selection.ids);
        const count = ids.size;
        updateActive(
          (floor) => ({ ...floor, fixtures: floor.fixtures.filter((item) => !ids.has(item.id)) }),
          { selection: null, toast: count > 1 ? `已删除 ${count} 件。` : "已删除。" },
        );
        return;
      }
      if (selection.type === "balcony") {
        const ids = new Set(selection.ids);
        updateActive(
          (floor) => ({ ...floor, balconies: floor.balconies.filter((item) => !ids.has(item.id)) }),
          { selection: null, toast: ids.size > 1 ? `已删除 ${ids.size} 个阳台。` : "已删除阳台。" },
        );
        return;
      }
      if (selection.type === "group") {
        const walls = new Set(selection.walls);
        const dims = new Set(selection.dimensions);
        const fixtures = new Set(selection.fixtures);
        const balconies = new Set(selection.balconies);
        updateActive(
          (floor) => ({
            ...floor,
            walls: floor.walls.filter((wall) => !walls.has(wall.id)),
            openings: floor.openings.filter((opening) => !walls.has(opening.wallId)),
            dimensions: floor.dimensions.filter((item) => !dims.has(item.id)),
            balconies: floor.balconies.filter((item) => !balconies.has(item.id)),
            fixtures: floor.fixtures.filter((item) => !fixtures.has(item.id)),
          }),
          { selection: null, toast: "已删除选中的内容。" },
        );
        return;
      }
      if (selection.type === "wall") {
        const ids = new Set(selection.ids);
        const count = ids.size;
        updateActive(
          (floor) => ({
            ...floor,
            walls: floor.walls.filter((wall) => !ids.has(wall.id)),
            openings: floor.openings.filter((opening) => !ids.has(opening.wallId)),
          }),
          { selection: null, toast: count > 1 ? `已删除 ${count} 面墙。` : "已删除这面墙。" },
        );
        return;
      }
      const id = selection.id;
      updateActive(
        (floor) => ({ ...floor, openings: floor.openings.filter((opening) => opening.id !== id) }),
        { selection: null, toast: "已删除。" },
      );
    },
    setRoomName: (key: string, name: string) => {
      updateActive((floor) => renameRoom(floor, key, name), {
        coalesce: `room-${key}`,
        selection: { type: "room", key },
      });
    },
    patchOpening: (id: string, recipe: (opening: Opening) => Partial<Opening>, coalesce: string) => {
      let blocked = "";
      updateActive((floor) => {
        const opening = floor.openings.find((item) => item.id === id);
        const wall = floor.walls.find((item) => item.id === opening?.wallId);
        if (!opening || !wall) return floor;
        const patch = recipe(opening);
        const fitted = clampOpening(
          { ...opening, ...patch, id: opening.id, wallId: opening.wallId, kind: opening.kind },
          wall,
          floor.storyHeight,
        );
        if (!fitted) {
          blocked = "这个尺寸放不下。";
          return floor;
        }
        if (overlaps(fitted, floor.openings)) {
          blocked = "和旁边的门窗碰上了。";
          return floor;
        }
        blocked = "";
        return { ...floor, openings: floor.openings.map((item) => (item.id === id ? fitted : item)) };
      }, { coalesce, selection: { type: "opening", id } });
      if (blocked) showToast(blocked);
    },
    nudgeWallThickness: (id: string, delta: number) => {
      updateActive((floor) => ({
        ...floor,
        walls: floor.walls.map((wall) => {
          if (wall.id !== id) return wall;
          const thickness = Math.min(LIMITS.maxThickness, Math.max(LIMITS.minThickness, wall.thickness + delta));
          return { ...wall, thickness };
        }),
      }), { coalesce: `thick-${id}`, selection: { type: "wall", ids: [id] } });
    },
    nudgeWallLength: (id: string, delta: number) => {
      let blocked = false;
      updateActive((floor) => {
        const wall = floor.walls.find((item) => item.id === id);
        if (!wall) return floor;
        const moved = changeWallLength(floor.walls, id, Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y) + delta);
        if (!moved) {
          blocked = true;
          return floor;
        }
        blocked = false;
        return withWalls(floor, moved);
      }, { coalesce: `len-${id}`, selection: { type: "wall", ids: [id] } });
      if (blocked) showToast("这面墙不能再缩了。");
    },
    setGrid,
    setOrtho,
    setDefaultThickness: (thickness: number) => {
      setDefaultThicknessState(Math.min(LIMITS.maxThickness, Math.max(LIMITS.minThickness, Math.round(thickness))));
    },
    applyThicknessToFloor: () => {
      updateActive((floor) => {
        if (floor.walls.length === 0) return floor;
        return { ...floor, walls: floor.walls.map((wall) => ({ ...wall, thickness: defaultThickness })) };
      }, { toast: "这一层的墙已改成这个厚度。" });
    },
    setShowGhost,
    setShowDimensions3d,
    setViewLocked,
    setFixtureSize: (kind: FixtureKind, patch) => {
      setFixtureSizeState((current) => ({
        ...current,
        [kind]: kind === "stair"
          ? stairPlacementSize(current.stair, patch)
          : clampFixtureSize(kind, { ...current[kind], ...patch }),
      }));
    },
    patchFixture: (id, patch) => {
      updateActive((floor) => ({
        ...floor,
        fixtures: floor.fixtures.map((item) => {
          if (item.id !== id) return item;
          const rotation = patch.rotation === undefined ? item.rotation : snapAngle(patch.rotation);
          if (item.kind === "stair" && (patch.flightWidth != null || patch.flightLength != null || patch.landingDepth != null || patch.height != null)) {
            const laid = stairLayout(item);
            const box = buildStairBox({
              flightWidth: patch.flightWidth ?? laid.flightWidth,
              flightLength: patch.flightLength ?? laid.flightLength,
              landingDepth: patch.landingDepth ?? laid.landingDepth,
              height: patch.height ?? item.height,
            });
            return { ...item, ...box, rotation };
          }
          const size = clampFixtureSize(item.kind, {
            width: patch.width ?? item.width,
            depth: patch.depth ?? item.depth,
            height: patch.height ?? item.height,
          });
          return { ...item, ...size, rotation };
        }),
      }), { coalesce: `fix-${id}-${Object.keys(patch).join("")}`, selection: { type: "fixture", ids: [id] } });
    },
    patchBalcony: (id, patch) => {
      updateActive((floor) => ({
        ...floor,
        balconies: floor.balconies.map((item) => {
          if (item.id !== id) return item;
          const depth = patch.depth === undefined ? item.depth : Math.min(3000, Math.max(500, Math.round(patch.depth)));
          const railing = patch.railing === undefined ? item.railing : Math.min(1600, Math.max(600, Math.round(patch.railing)));
          return { ...item, depth, railing };
        }),
      }), { coalesce: `bal-${id}`, selection: { type: "balcony", ids: [id] } });
    },
    setOpeningSize: (kind, patch) => {
      const clampSize = (current: { width: number; height: number; sill: number; double?: boolean }) => ({
        width: Math.min(LIMITS.maxOpeningWidth, Math.max(LIMITS.minOpeningWidth, Math.round(patch.width ?? current.width))),
        height: Math.min(4000, Math.max(LIMITS.minOpeningHeight, Math.round(patch.height ?? current.height))),
        sill: Math.min(LIMITS.maxSill, Math.max(0, Math.round(patch.sill ?? current.sill))),
        ...(kind === "door" ? { double: patch.double ?? current.double ?? false } : {}),
      });
      if (kind === "door") setDoorSize(clampSize);
      else setWindowSize(clampSize);
    },
    setMoreOpen,
    addFloor: () => {
      if (!canAddFloor(project)) {
        showToast(`最多${MAX_FLOORS}层。`);
        return;
      }
      const story = floorOf(project).storyHeight;
      const level = project.floors.length + 1;
      const floors = [...project.floors, emptyFloor(level, story)];
      setHistory((current) => ({
        project: { ...current.project, floors, activeFloor: level },
        past: [...current.past, current.project].slice(-50),
        future: [],
      }));
      setSelection(null);
      setToolState("wall");
      showToast(`已加上${floorLabel(level)}。`);
    },
    removeActiveFloor: () => {
      if (project.floors.length <= 1) {
        showToast("至少留一层。");
        return;
      }
      const level = project.activeFloor;
      const run = () => {
        setHistory((current) => {
          const removed = current.project.activeFloor;
          const kept = current.project.floors.filter((floor) => floor.level !== removed);
          const floors = kept
            .sort((a, b) => a.level - b.level)
            .map((floor, index) => ({ ...floor, level: index + 1 }));
          const active = Math.min(removed, floors.length);
          return {
            project: { ...current.project, floors, activeFloor: active },
            past: [...current.past, current.project].slice(-50),
            future: [],
          };
        });
        setSelection(null);
        showToast("已去掉这一层。");
      };
      if (floorIsEmpty(floorOf(project))) run();
      else {
        setConfirm({
          title: `去掉${floorLabel(level)}？`,
          body: "这一层上的墙、门窗和家具会一起去掉。点撤销可以找回来。",
          confirmLabel: "去掉",
          destructive: true,
          action: run,
        });
      }
    },
    favorites,
    editingFavoriteId,
    saveFavorite: (name: string) => {
      const trimmed = name.trim().slice(0, 24);
      if (!trimmed) {
        showToast("先写一个名字，再点保存。");
        return;
      }
      sync.beforeFavorite();
      const snapshot = JSON.parse(JSON.stringify(project)) as Project;
      setFavorites((current) => [{ id: uid("fav"), name: trimmed, savedAt: Date.now(), project: snapshot }, ...current].slice(0, 40));
      showToast(`已收藏「${trimmed}」。`);
    },
    overwriteFavorite: (id: string) => {
      const favorite = favorites.find((item) => item.id === id);
      if (!favorite) return;
      const snapshot = JSON.parse(JSON.stringify(project)) as Project;
      setConfirm({
        title: `覆盖「${favorite.name}」？`,
        body: "会用现在画的图替换这份收藏。原来收藏的内容会被换掉。",
        confirmLabel: "覆盖保存",
        action: () => {
          sync.beforeFavorite();
          setFavorites((current) => replaceFavoriteProject(current, id, snapshot, Date.now()) ?? current);
          showToast(`已覆盖保存「${favorite.name}」。`);
        },
      });
    },
    renameFavorite: (id: string, name: string) => {
      const trimmed = name.trim().slice(0, 24);
      if (!trimmed) return;
      sync.beforeFavorite();
      setFavorites((current) => current.map((item) => (item.id === id ? { ...item, name: trimmed } : item)));
    },
    deleteFavorite: (id: string) => {
      sync.beforeFavorite();
      setFavorites((current) => current.filter((item) => item.id !== id));
      setEditingFavoriteId((current) => (current === id ? null : current));
      showToast("已删除这份收藏。");
    },
    openFavorite: (id: string) => {
      const favorite = favorites.find((item) => item.id === id);
      if (!favorite) return;
      const snapshot = JSON.parse(JSON.stringify(favorite.project)) as Project;
      const run = () => {
        replaceProject(snapshot, `已打开「${favorite.name}」。`);
        setEditingFavoriteId(favorite.id);
      };
      const same = JSON.stringify(project) === JSON.stringify(favorite.project);
      if (same || !project.floors.some((floor) => !floorIsEmpty(floor))) {
        run();
        return;
      }
      setConfirm({
        title: `打开「${favorite.name}」？`,
        body: "当前图纸会被换掉。点撤销可以找回来。",
        confirmLabel: "打开",
        action: run,
      });
    },
    dismissCoach: () => setCoachSeen(true),
    loadExample: () => {
      setMoreOpen(false);
      replaceProject(createExampleProject(), "已放上一栋示例房子，可以改，也可以清空重画。");
      setToolState("select");
    },
    copyActiveFloor: () => {
      const floors = [...project.floors].sort((a, b) => a.level - b.level);
      const index = floors.findIndex((floor) => floor.level === project.activeFloor);
      const target = floors[index + 1] ?? floors[index - 1];
      if (!target) {
        showToast("先点「+」加一层，再复制。");
        return;
      }
      if (floorOf(project).walls.length === 0) {
        showToast("这一层还没有墙，没法复制。");
        return;
      }
      const run = () => {
        setHistory((current) => {
          const ordered = [...current.project.floors].sort((a, b) => a.level - b.level);
          const here = ordered.findIndex((floor) => floor.level === current.project.activeFloor);
          const dest = ordered[here + 1] ?? ordered[here - 1];
          if (!dest) return current;
          const next = copyFloor(current.project, current.project.activeFloor, dest.level);
          return {
            project: { ...next, activeFloor: dest.level },
            past: [...current.past, current.project].slice(-50),
            future: [],
          };
        });
        setSelection(null);
        setMoreOpen(false);
        setFitToken((token) => token + 1);
        showToast(`已复制到${floorLabel(target.level)}。`);
      };
      if (!floorIsEmpty(target)) {
        setMoreOpen(false);
        setConfirm({
          title: `覆盖${floorLabel(target.level)}？`,
          body: "那一层现在的墙、门窗和家具会被换掉。换掉之后还可以点撤销。",
          confirmLabel: "覆盖",
          destructive: true,
          action: run,
        });
        return;
      }
      run();
    },
    clearActiveFloor: () => {
      setMoreOpen(false);
      const name = floorLabel(project.activeFloor);
      setConfirm({
        title: `清空${name}？`,
        body: "这一层的墙、门窗、家具和房间名都会去掉。点撤销可以找回来。",
        confirmLabel: "清空",
        destructive: true,
        action: () => {
          updateActive((floor) => emptyFloor(floor.level, floor.storyHeight), { selection: null, toast: "这一层已清空。" });
          setToolState("wall");
        },
      });
    },
    clearAll: () => {
      setMoreOpen(false);
      setConfirm({
        title: "整栋都清空？",
        body: "每一层的墙和家具都会去掉。点撤销可以找回来。",
        confirmLabel: "全部清空",
        destructive: true,
        action: () => {
          setHistory((current) => ({
            project: { ...current.project, floors: [emptyFloor(1), emptyFloor(2)], activeFloor: 1 },
            past: [...current.past, current.project].slice(-50),
            future: [],
          }));
          setSelection(null);
          setModeState("2d");
          setToolState("wall");
          showToast("已清空，可以重新画。");
        },
      });
    },
    exportFile: () => {
      const blob = new Blob([serializeProject(project)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "村居草图.json";
      link.click();
      URL.revokeObjectURL(url);
      showToast("已下载「村居草图.json」，可以发到微信。");
    },
    copyShareText: async () => {
      try {
        await navigator.clipboard.writeText(serializeProject(project));
        showToast("已复制图纸。粘贴到微信发给家人，对方再用「粘贴图纸」打开。");
      } catch {
        showToast("复制失败，请改用「导出图纸」。");
      }
    },
    importText: (text: string) => {
      try {
        const next = parseProjectFile(text);
        setMoreOpen(false);
        replaceProject(next, "图纸已打开。");
        setToolState(floorOf(next).walls.length ? "select" : "wall");
      } catch (error) {
        showToast(error instanceof Error ? error.message : "这份文件读不出来。");
      }
    },
    requestFit: () => setFitToken((token) => token + 1),
    showToast,
    askConfirm: setConfirm,
    closeConfirm: () => setConfirm(null),
    setViewFloors,
    syncCode: sync.syncCode,
    syncError: sync.syncError,
    syncBusy: sync.syncBusy,
    ensureShare: sync.ensureShare,
    joinSync: sync.joinSync,
    stopSync: sync.stopSync,
  }), [
    applyFloor,
    favorites,
    editingFavoriteId,
    coachSeen,
    confirm,
    defaultThickness,
    doorSize,
    windowSize,
    fixtureSize,
    fitToken,
    toolEpoch,
    grid,
    history.future.length,
    history.past.length,
    mode,
    moreOpen,
    ortho,
    project,
    redo,
    replaceProject,
    selection,
    setFloor,
    setMode,
    setTool,
    showGhost,
    showDimensions3d,
    viewLocked,
    setViewLocked,
    showToast,
    toast,
    tool,
    undo,
    updateActive,
    viewFloors,
    sync.syncCode,
    sync.syncError,
    sync.syncBusy,
    sync.ensureShare,
    sync.joinSync,
    sync.stopSync,
    sync.beforeFavorite,
  ]);

  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

function stairPlacementSize(
  prev: { width: number; depth: number; height: number; flightWidth?: number; flightLength?: number; landingDepth?: number },
  patch: { flightWidth?: number; flightLength?: number; landingDepth?: number; height?: number },
) {
  const laid = stairLayout(prev);
  return buildStairBox({
    flightWidth: patch.flightWidth ?? laid.flightWidth,
    flightLength: patch.flightLength ?? laid.flightLength,
    landingDepth: patch.landingDepth ?? laid.landingDepth,
    height: patch.height ?? prev.height,
  });
}

function validSelection(current: Project, selection: Selection): Selection {
  if (!selection) return null;
  const floor = floorOf(current);
  if (selection.type === "wall") {
    const ids = selection.ids.filter((id) => floor.walls.some((wall) => wall.id === id));
    return ids.length > 0 ? { type: "wall", ids } : null;
  }
  if (selection.type === "opening") return floor.openings.some((opening) => opening.id === selection.id) ? selection : null;
  if (selection.type === "dimension") {
    const ids = selection.ids.filter((id) => floor.dimensions.some((item) => item.id === id));
    return ids.length > 0 ? { type: "dimension", ids } : null;
  }
  if (selection.type === "fixture") {
    const ids = selection.ids.filter((id) => floor.fixtures.some((item) => item.id === id));
    return ids.length > 0 ? { type: "fixture", ids } : null;
  }
  if (selection.type === "balcony") {
    const ids = selection.ids.filter((id) => floor.balconies.some((item) => item.id === id));
    return ids.length > 0 ? { type: "balcony", ids } : null;
  }
  if (selection.type === "group") {
    const walls = selection.walls.filter((id) => floor.walls.some((wall) => wall.id === id));
    const dimensions = selection.dimensions.filter((id) => floor.dimensions.some((item) => item.id === id));
    const fixtures = selection.fixtures.filter((id) => floor.fixtures.some((item) => item.id === id));
    const balconies = selection.balconies.filter((id) => floor.balconies.some((item) => item.id === id));
    const filled = [walls, dimensions, fixtures, balconies].filter((list) => list.length > 0).length;
    if (filled > 1) return { type: "group", walls, dimensions, fixtures, balconies };
    if (walls.length > 0) return { type: "wall", ids: walls };
    if (dimensions.length > 0) return { type: "dimension", ids: dimensions };
    if (fixtures.length > 0) return { type: "fixture", ids: fixtures };
    if (balconies.length > 0) return { type: "balcony", ids: balconies };
    return null;
  }
  return findRooms(floor.walls).some((room) => room.key === selection.key) ? selection : null;
}
