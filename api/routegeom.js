import { db, readBody, sameOrigin, sendJson } from './_lib.js';
import { requireUser } from './_auth.js';
import { keyOf } from './_roads.js';
import { recordUsage, readUsage } from './_usage.js';

const PROFILE = process.env.ROAD_PROFILE || 'driving-hgv';
const ORS_URL = 'https://api.heigit.org/openrouteservice/v2/directions/' + PROFILE + '/geojson';
const MAX_WAYPOINTS = 50;

function validRoute(points) {
  return Array.isArray(points) && points.length >= 2 && points.length <= MAX_WAYPOINTS &&
    points.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
      p[0] >= 20 && p[0] <= 46 && p[1] >= 122 && p[1] <= 154);
}

async function ensureTable(sql) {
  await sql`CREATE TABLE IF NOT EXISTS route_cache (
    profile text NOT NULL, key text NOT NULL, coords jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile, key))`;
}

// POST { points: [[lat, lon], ...] } -> { coords: [[lon, lat], ...], cached, configured, usage }
export default async function handler(req, res) {
  if (!(await requireUser(req, res, db(), ['admin', 'dispatcher']))) return;
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
  if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
  const body = readBody(req);
  if (!body || !validRoute(body.points)) return sendJson(res, 400, { error: 'invalid points' });
  if (!process.env.ORS_API_KEY) return sendJson(res, 200, { configured: false });
  let sql = null;
  try { sql = db(); } catch (e) { sql = null; }
  const key = body.points.map(keyOf).join(';');
  try {
    if (sql) {
      try {
        await ensureTable(sql);
        const rows = await sql`SELECT coords FROM route_cache WHERE profile = ${PROFILE} AND key = ${key}`;
        if (rows.length) return sendJson(res, 200, { coords: rows[0].coords, cached: true, configured: true, usage: await readUsage(sql).catch(() => null) });
      } catch (e) { console.error('route cache read error', e && e.message); }
    }
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 20000);
    let coords;
    try {
      const r = await fetch(ORS_URL, {
        method: 'POST',
        signal: ctl.signal,
        headers: { Authorization: process.env.ORS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ coordinates: body.points.map((p) => [p[1], p[0]]), instructions: false, geometry_simplify: true }),
      });
      if (!r.ok) throw new Error('ors ' + r.status);
      const j = await r.json();
      coords = j.features && j.features[0] && j.features[0].geometry && j.features[0].geometry.coordinates;
      if (!Array.isArray(coords) || !coords.length) throw new Error('no geometry');
    } finally {
      clearTimeout(tm);
    }
    let usage = null;
    if (sql) {
      try {
        await sql`INSERT INTO route_cache (profile, key, coords) VALUES (${PROFILE}, ${key}, ${JSON.stringify(coords)}::jsonb)
          ON CONFLICT (profile, key) DO UPDATE SET coords = EXCLUDED.coords, updated_at = now()`;
        await recordUsage(sql, 'directions', 1);
        usage = await readUsage(sql);
      } catch (e) { console.error('route cache write error', e && e.message); }
    }
    return sendJson(res, 200, { coords, cached: false, configured: true, usage });
  } catch (e) {
    console.error('routegeom api error', e && e.message);
    return sendJson(res, 502, { error: 'route service error', configured: true });
  }
}
