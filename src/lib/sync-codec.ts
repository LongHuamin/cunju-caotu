/** Pure helpers for the family sync code and shared document shape. */

export const SYNC_CODE_LENGTH = 6;
export const SYNC_PAYLOAD_LIMIT = 1_500_000;

export function normalizeSyncCode(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length !== SYNC_CODE_LENGTH) return null;
  return digits;
}

export function formatSyncCode(code: string): string {
  const digits = normalizeSyncCode(code) ?? code.replace(/\D/g, "");
  if (digits.length !== SYNC_CODE_LENGTH) return code.trim();
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

export function shareCodeFromUrl(href: string): string | null {
  const url = new URL(href, "https://cunju.local");
  const fromQuery = url.searchParams.get("s");
  if (fromQuery) {
    const code = normalizeSyncCode(fromQuery);
    if (code) return code;
  }
  const hash = decodeURIComponent(url.hash.replace(/^#/, ""));
  if (!hash) return null;
  if (hash.startsWith("s=")) return normalizeSyncCode(hash.slice(2));
  const params = new URLSearchParams(hash);
  const named = params.get("s");
  if (named) return normalizeSyncCode(named);
  return normalizeSyncCode(hash);
}

export function urlWithoutShareCode(href: string): string {
  const url = new URL(href, "https://cunju.local");
  url.searchParams.delete("s");
  const hash = decodeURIComponent(url.hash.replace(/^#/, ""));
  if (hash.startsWith("s=") || normalizeSyncCode(hash) || new URLSearchParams(hash).has("s")) url.hash = "";
  return `${url.pathname}${url.search}${url.hash}`;
}

export function shareLink(origin: string, pathname: string, code: string): string {
  const base = `${origin}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
  const url = new URL(base, origin);
  url.search = "";
  url.hash = "";
  url.searchParams.set("s", code);
  return url.toString();
}

/** Light shape check shared with the Worker. Full project parsing stays on the client. */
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

export function payloadTooLarge(json: string): boolean {
  return json.length > SYNC_PAYLOAD_LIMIT;
}
