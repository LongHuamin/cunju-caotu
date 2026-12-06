import {
  all,
  allow,
  asRoom,
  bump,
  clientIp,
  codeFromParam,
  ensureSchema,
  hits,
  jsonError,
  readPayload,
  roomResponse,
  run,
  tooMany,
  type SyncEnv,
} from "../../_db.ts";

const MISS_WINDOW = 10 * 60 * 1000;
const WRITE_WINDOW = 60 * 1000;

export async function GET(request: Request, context: { env: SyncEnv; params: Record<string, string> }) {
  const db = context.env.DB;
  if (!db) return jsonError("同步还没准备好。", 503);
  const code = codeFromParam(context.params.code);
  if (!code) return jsonError("同步码是 6 位数字。", 400);
  await ensureSchema(db);
  const ip = clientIp(request);
  if (await hits(db, `miss:${ip}`, MISS_WINDOW) >= 10) return tooMany();
  if (await hits(db, `miss:${code}`, MISS_WINDOW) >= 20) return tooMany();
  const rows = await all(db, "SELECT code, payload, updated_at, revision FROM cunju_sync_rooms WHERE code = ?", code);
  const room = asRoom(rows[0]);
  if (!room) {
    await bump(db, `miss:${ip}`, MISS_WINDOW);
    await bump(db, `miss:${code}`, MISS_WINDOW);
    return jsonError("没有这间图纸。", 404);
  }
  return roomResponse(room);
}

export async function PUT(request: Request, context: { env: SyncEnv; params: Record<string, string> }) {
  const db = context.env.DB;
  if (!db) return jsonError("同步还没准备好。", 503);
  const code = codeFromParam(context.params.code);
  if (!code) return jsonError("同步码是 6 位数字。", 400);
  await ensureSchema(db);
  const ip = clientIp(request);
  if (!await allow(db, `write:${ip}`, 40, WRITE_WINDOW)) return tooMany();
  if (!await allow(db, `write:${code}`, 60, WRITE_WINDOW)) return tooMany();
  const incoming = await readPayload(request);
  if (!incoming.ok) return incoming.response;
  const existing = asRoom((await all(db, "SELECT code, payload, updated_at, revision FROM cunju_sync_rooms WHERE code = ?", code))[0]);
  if (!existing) return jsonError("没有这间图纸。", 404);
  const now = Date.now();
  const revision = existing.revision + 1;
  await run(
    db,
    "UPDATE cunju_sync_rooms SET payload = ?, updated_at = ?, revision = ? WHERE code = ?",
    incoming.json,
    now,
    revision,
    code,
  );
  return roomResponse({ code, payload: incoming.json, updated_at: now, revision });
}
