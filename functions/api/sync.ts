import { all, allow, asRoom, clientIp, ensureSchema, jsonError, obviousCode, randomCode, readPayload, roomResponse, run, tooMany, type SyncEnv } from "../_db.ts";

const WINDOW = 10 * 60 * 1000;

export async function POST(request: Request, context: { env: SyncEnv }) {
  const db = context.env.DB;
  if (!db) return jsonError("同步还没准备好。", 503);
  await ensureSchema(db);
  if (!await allow(db, `create:${clientIp(request)}`, 8, WINDOW)) return tooMany();
  const incoming = await readPayload(request);
  if (!incoming.ok) return incoming.response;
  const now = Date.now();
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = randomCode();
    if (obviousCode(code)) continue;
    try {
      await run(
        db,
        "INSERT INTO cunju_sync_rooms (code, payload, updated_at, revision) VALUES (?, ?, ?, 1)",
        code,
        incoming.json,
        now,
      );
    } catch {
      continue;
    }
    const saved = asRoom((await all(db, "SELECT code, payload, updated_at, revision FROM cunju_sync_rooms WHERE code = ?", code))[0]);
    if (saved && saved.payload === incoming.json) return roomResponse(saved, 201);
  }
  return jsonError("同步码没生成出来，请再试一次。", 503);
}
