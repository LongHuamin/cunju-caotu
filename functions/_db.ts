import { looksLikeSyncPayload, normalizeSyncCode, payloadTooLarge } from "./_codec.ts";

type Statement = {
  bind: (...values: unknown[]) => Statement;
  all: () => Promise<{ results?: Array<Record<string, unknown>> }>;
  run: () => Promise<unknown>;
};

export type SyncDb = {
  prepare: (sql: string) => Statement;
};

export type SyncEnv = { DB: SyncDb };

const ROOM_SQL = `CREATE TABLE IF NOT EXISTS cunju_sync_rooms (
  code CHAR(6) NOT NULL PRIMARY KEY,
  payload MEDIUMTEXT NOT NULL,
  updated_at BIGINT NOT NULL,
  revision INT NOT NULL
)`;

const LIMIT_SQL = `CREATE TABLE IF NOT EXISTS cunju_sync_limits (
  bucket VARCHAR(96) NOT NULL PRIMARY KEY,
  hits INT NOT NULL,
  window_start BIGINT NOT NULL
)`;

let ready: Promise<void> | null = null;

export function ensureSchema(db: SyncDb): Promise<void> {
  ready ??= (async () => {
    await run(db, ROOM_SQL);
    await run(db, LIMIT_SQL);
    await run(db, "DELETE FROM cunju_sync_limits WHERE window_start < ?", Date.now() - 24 * 60 * 60 * 1000);
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

function statement(db: SyncDb, sql: string, params: unknown[]): Statement {
  const prepared = db.prepare(sql);
  if (params.length === 0) return prepared;
  const bound = prepared.bind(...params);
  return bound && typeof bound.all === "function" ? bound : prepared;
}

export async function all(db: SyncDb, sql: string, ...params: unknown[]): Promise<Array<Record<string, unknown>>> {
  const result = await statement(db, sql, params).all();
  return result.results ?? [];
}

export async function run(db: SyncDb, sql: string, ...params: unknown[]): Promise<void> {
  const stmt = statement(db, sql, params);
  if (typeof stmt.run === "function") {
    await stmt.run();
    return;
  }
  await stmt.all();
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("cf-connecting-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0]
    || "unknown";
  return forwarded.trim().slice(0, 48);
}

function limitKey(bucket: string, windowMs: number): string {
  const slot = Math.floor(Date.now() / windowMs);
  return `${bucket}:${slot}`.slice(0, 96);
}

export async function hits(db: SyncDb, bucket: string, windowMs: number): Promise<number> {
  const rows = await all(db, "SELECT hits FROM cunju_sync_limits WHERE bucket = ?", limitKey(bucket, windowMs));
  return Number(rows[0]?.hits ?? 0);
}

export async function bump(db: SyncDb, bucket: string, windowMs: number): Promise<number> {
  const key = limitKey(bucket, windowMs);
  await run(
    db,
    "INSERT INTO cunju_sync_limits (bucket, hits, window_start) VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE hits = hits + 1",
    key,
    Date.now(),
  );
  const rows = await all(db, "SELECT hits FROM cunju_sync_limits WHERE bucket = ?", key);
  return Number(rows[0]?.hits ?? 1);
}

export async function allow(db: SyncDb, bucket: string, limit: number, windowMs: number): Promise<boolean> {
  const count = await bump(db, bucket, windowMs);
  return count <= limit;
}

export function tooMany(): Response {
  return Response.json({ error: "试得太勤了，请稍后再试。" }, { status: 403 });
}

export function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

export async function readPayload(request: Request): Promise<{ ok: true; json: string; value: unknown } | { ok: false; response: Response }> {
  const text = await request.text();
  if (payloadTooLarge(text)) return { ok: false, response: jsonError("这份图纸太大了。", 413) };
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    return { ok: false, response: jsonError("这份图纸读不出来。", 400) };
  }
  const record = body && typeof body === "object" ? body as { payload?: unknown } : {};
  const payload = record.payload ?? body;
  const json = JSON.stringify(payload);
  if (payloadTooLarge(json)) return { ok: false, response: jsonError("这份图纸太大了。", 413) };
  if (!looksLikeSyncPayload(payload)) return { ok: false, response: jsonError("这份图纸读不出来。", 400) };
  return { ok: true, json, value: payload };
}

export function obviousCode(code: string): boolean {
  return /^(\d)\1{5}$/.test(code) || code === "123456" || code === "654321";
}

export function randomCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(bytes[0] % 1_000_000).padStart(6, "0");
}

export function codeFromParam(value: string | undefined): string | null {
  if (!value) return null;
  return normalizeSyncCode(decodeURIComponent(value));
}

export type RoomRow = { code: string; payload: string; updated_at: number; revision: number };

export function asRoom(row: Record<string, unknown> | undefined): RoomRow | null {
  if (!row) return null;
  const code = String(row.code ?? "");
  const payload = typeof row.payload === "string" ? row.payload : "";
  if (!normalizeSyncCode(code) || !payload) return null;
  return {
    code,
    payload,
    updated_at: Number(row.updated_at ?? 0),
    revision: Number(row.revision ?? 0),
  };
}

export function roomResponse(room: RoomRow, status = 200): Response {
  let payload: unknown = null;
  try {
    payload = JSON.parse(room.payload);
  } catch {
    return jsonError("这份图纸读不出来。", 500);
  }
  return Response.json({
    code: room.code,
    revision: room.revision,
    updatedAt: room.updated_at,
    payload,
  }, { status });
}
