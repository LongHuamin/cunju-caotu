import type { Tool } from "@/lib/types";

export const LOCKED_EDIT_TOAST = "已锁定，画好的线不会被误改；仍可缩放和转动查看。要改图请先解锁";

const PLACE_TOOLS = new Set<Tool>([
  "wall",
  "door",
  "window",
  "stair",
  "cabinet",
  "sofa",
  "table",
  "stool",
  "bed",
  "balcony",
  "dimension",
  "multi",
]);

/** True when this canvas gesture would draw or move geometry. Panning empty space is false. */
export function lockedGestureEditsPlan(tool: Tool, hitType: string | null, onHandle: boolean): boolean {
  if (PLACE_TOOLS.has(tool) || onHandle) return true;
  if (tool !== "select" || !hitType) return false;
  return hitType === "wall" || hitType === "vertex" || hitType === "opening" || hitType === "fixture" || hitType === "balcony";
}
