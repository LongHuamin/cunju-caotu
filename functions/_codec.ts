/** Worker copy of the checks in src/lib/sync-codec.ts. Kept local so functions/ can publish without the Vite bundle. */

const SYNC_CODE_LENGTH = 6;
const SYNC_PAYLOAD_LIMIT = 1_500_000;

export function normalizeSyncCode(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length !== SYNC_CODE_LENGTH) return null;
  return digits;
}

export function payloadTooLarge(json: string): boolean {
  return json.length > SYNC_PAYLOAD_LIMIT;
}

export function looksLikeSyncPayload(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const record = data as { settings?: unknown; favorites?: unknown; updatedAt?: unknown };
  if (!record.settings || typeof record.settings !== "object") return false;
  const settings = record.settings as { project?: unknown };
  if (!settings.project || typeof settings.project !== "object") return false;
  const project = settings.project as { floors?: unknown };
  if (!Array.isArray(project.floors) || project.floors.length < 1 || project.floors.length > 12) return false;
  for (const floor of project.floors) {
    if (!floor || typeof floor !== "object") return false;
    if (!Array.isArray((floor as { walls?: unknown }).walls)) return false;
  }
  if (record.favorites !== undefined && !Array.isArray(record.favorites)) return false;
  if (Array.isArray(record.favorites) && record.favorites.length > 40) return false;
  if (record.updatedAt !== undefined && typeof record.updatedAt !== "number") return false;
  return true;
}
