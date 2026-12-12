import { createContext, useContext, type MutableRefObject } from "react";
import type { HouseViewApi } from "@/lib/view-api";
import type { Favorite } from "@/lib/storage";
import type { Balcony, Fixture, FixtureKind, FloorId, FloorPlan, Mode, Opening, OpeningKind, Project, Selection, Tool } from "@/lib/types";

export type OpeningSize = { width: number; height: number; sill: number; double?: boolean };
export type FixtureSize = {
  width: number;
  depth: number;
  height: number;
  flightWidth?: number;
  flightLength?: number;
  landingDepth?: number;
};

export type ConfirmState = {
  title: string;
  body: string;
  confirmLabel: string;
  destructive?: boolean;
  action: () => void;
};

export type ApplyOptions = {
  selection?: Selection;
  coalesce?: string;
  toast?: string;
};

export type EditorContextValue = {
  project: Project;
  tool: Tool;
  mode: Mode;
  selection: Selection;
  grid: number;
  ortho: boolean;
  defaultThickness: number;
  showGhost: boolean;
  showDimensions3d: boolean;
  viewLocked: boolean;
  doorSize: OpeningSize;
  windowSize: OpeningSize;
  fixtureSize: Record<FixtureKind, FixtureSize>;
  coachSeen: boolean;
  moreOpen: boolean;
  toast: string | null;
  canUndo: boolean;
  canRedo: boolean;
  fitToken: number;
  toolEpoch: number;
  confirm: ConfirmState | null;
  viewFloors: "all" | number;
  viewApi: MutableRefObject<HouseViewApi | null>;
  syncCode: string | null;
  syncError: string | null;
  syncBusy: boolean;
  setTool: (tool: Tool) => void;
  setMode: (mode: Mode) => void;
  setFloor: (level: FloorId) => void;
  addFloor: () => void;
  removeActiveFloor: () => void;
  favorites: Favorite[];
  editingFavoriteId: string | null;
  saveFavorite: (name: string) => void;
  overwriteFavorite: (id: string) => void;
  renameFavorite: (id: string, name: string) => void;
  deleteFavorite: (id: string) => void;
  openFavorite: (id: string) => void;
  undo: () => void;
  redo: () => void;
  select: (selection: Selection) => void;
  toggleWall: (id: string) => void;
  addWalls: (ids: string[]) => void;
  applyFloor: (floor: FloorPlan, options?: ApplyOptions) => void;
  replaceProject: (project: Project, toast?: string) => void;
  nudgeStory: (delta: number) => void;
  deleteSelection: () => void;
  setRoomName: (key: string, name: string) => void;
  patchOpening: (id: string, recipe: (opening: Opening) => Partial<Opening>, coalesce: string) => void;
  nudgeWallThickness: (id: string, delta: number) => void;
  nudgeWallLength: (id: string, delta: number) => void;
  setGrid: (grid: number) => void;
  setOrtho: (ortho: boolean) => void;
  setDefaultThickness: (thickness: number) => void;
  applyThicknessToFloor: () => void;
  setShowGhost: (show: boolean) => void;
  setShowDimensions3d: (show: boolean) => void;
  setViewLocked: (locked: boolean) => void;
  setOpeningSize: (kind: OpeningKind, patch: Partial<OpeningSize>) => void;
  setFixtureSize: (kind: FixtureKind, patch: Partial<FixtureSize>) => void;
  patchFixture: (id: string, patch: Partial<Pick<Fixture, "width" | "depth" | "height" | "rotation" | "flightWidth" | "flightLength" | "landingDepth">>) => void;
  patchBalcony: (id: string, patch: Partial<Pick<Balcony, "depth" | "railing">>) => void;
  setMoreOpen: (open: boolean) => void;
  dismissCoach: () => void;
  loadExample: () => void;
  copyActiveFloor: () => void;
  clearActiveFloor: () => void;
  clearAll: () => void;
  exportFile: () => void;
  copyShareText: () => Promise<void>;
  importText: (text: string) => void;
  requestFit: () => void;
  showToast: (text: string) => void;
  askConfirm: (confirm: ConfirmState) => void;
  closeConfirm: () => void;
  setViewFloors: (mode: "all" | number) => void;
  ensureShare: () => void;
  joinSync: (code: string) => void;
  stopSync: () => void;
};

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error("编辑器还没有准备好");
  return value;
}
