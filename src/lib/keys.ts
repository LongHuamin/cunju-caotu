import type { Tool } from "@/lib/types";

/** Space swaps 画墙 and 移动. Any other tool returns to 画墙. */
export function toolAfterSpace(tool: Tool): Tool {
  return tool === "wall" ? "select" : "wall";
}

export function wallIdForModifierClick(hit: { type: string; id?: string; wallId?: string } | null): string | null {
  if (!hit) return null;
  if (hit.type === "wall" && hit.id) return hit.id;
  if (hit.type === "vertex" && hit.wallId) return hit.wallId;
  return null;
}
