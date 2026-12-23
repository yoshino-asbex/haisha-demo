import { db, readBody, sameOrigin, sendJson } from './_lib.js';
import { requireUser } from './_auth.js';
import { buildMatrix, validPoints } from './_roads.js';
import { recordUsage, readUsage } from './_usage.js';

const PROFILE = process.env.ROAD_PROFILE || 'driving-hgv'; // 大型トラック向け。普通車なら driving-car
// 旧アドレス(api.openrouteservice.org)は2026年11月末から410を返すため、HeiGITの新アドレスを使う
const ORS_URL = 'https://api.heigit.org/openrouteservice/v2/matrix/' + PROFILE;

async function ensureTable(sql) {
  await sql`CREATE TABLE IF NOT EXISTS road_cache (
    profile text NOT NULL, a text NOT NULL, b text NOT NULL, km real NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile, a, b))`;
}

function makeIo(sql) {
  return {
    orsReady: !!process.env.ORS_API_KEY,
    async getCache(keys) {
      const out = new Map();
      if (!sql) return out;
      await ensureTable(sql);
      const rows = await sql`SELECT a, b, km FROM road_cache WHERE profile = ${PROFILE} AND a = ANY(${keys}) AND b = ANY(${keys})`;
      for (const r of rows) out.set(r.a + '|' + r.b, Number(r.km));
      return out;
    },
    async putCache(rows) {
      if (!sql) return;
      for (let i = 0; i < rows.length; i += 500) {
        const part = rows.slice(i, i + 500);
        await sql`INSERT INTO road_cache (profile, a, b, km)
          SELECT ${PROFILE}, x.a, x.b, x.km FROM jsonb_to_recordset(${JSON.stringify(part)}::jsonb) AS x(a text, b text, km real)
          ON CONFLICT (profile, a, b) DO UPDATE SET km = EXCLUDED.km, updated_at = now()`;
      }
    },
    async fetchMatrix(locations, sources, destinations) {
      const ctl = new AbortController();
      const tm = setTimeout(() => ctl.abort(), 20000);
      try {
        const res = await fetch(ORS_URL, {
          method: 'POST',
          signal: ctl.signal,
          headers: { Authorization: process.env.ORS_API_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ locations, sources, destinations, metrics: ['distance'], units: 'km' }),
        });
        if (!res.ok) throw new Error('ors ' + res.status);
        const j = await res.json();
        return j.distances || [];
      } finally {
        clearTimeout(tm);
      }
    },
  };
}

// POST { points: [[lat, lon], ...] } -> { km: [[...]], stats: { cache, ors, missing }, configured }
export default async function handler(req, res) {
  if (!(await requireUser(req, res, db(), ['admin', 'dispatcher']))) return;
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
  if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
  const body = readBody(req);
  if (!body || !validPoints(body.points)) return sendJson(res, 400, { error: 'invalid points' });
  let sql = null;
  try { sql = db(); } catch (e) { sql = null; }
  try {
    const out = await buildMatrix(body.points, makeIo(sql));
    let usage = null;
    try {
      await recordUsage(sql, 'matrix', out.stats.calls);
      usage = await readUsage(sql);
    } catch (e) { console.error('usage error', e && e.message); }
    return sendJson(res, 200, { ...out, usage, configured: !!process.env.ORS_API_KEY });
  } catch (e) {
    console.error('roads api error', e && e.message);
    return sendJson(res, 502, { error: 'route service error', configured: !!process.env.ORS_API_KEY });
  }
}
