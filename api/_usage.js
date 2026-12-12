// 経路サービス(ORS)の無料枠の使い具合を、自分の呼び出し回数から数える（直近24時間の目安）。
export const LIMITS = { matrix: 500, directions: 2000 };

async function ensureTable(sql) {
  await sql`CREATE TABLE IF NOT EXISTS road_usage (
    id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), kind text NOT NULL, calls int NOT NULL)`;
}

export async function recordUsage(sql, kind, calls) {
  if (!sql || !calls) return;
  await ensureTable(sql);
  await sql`INSERT INTO road_usage (kind, calls) VALUES (${kind}, ${calls})`;
  await sql`DELETE FROM road_usage WHERE ts < now() - interval '3 days'`;
}

export async function readUsage(sql) {
  const out = { matrix: 0, directions: 0, limits: LIMITS };
  if (!sql) return out;
  await ensureTable(sql);
  const rows = await sql`SELECT kind, COALESCE(SUM(calls), 0)::int AS n FROM road_usage WHERE ts > now() - interval '24 hours' GROUP BY kind`;
  for (const r of rows) if (r.kind in LIMITS) out[r.kind] = r.n;
  return out;
}
