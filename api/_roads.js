// 道路距離の行列を作る処理。保存済みの距離はそのまま使い、足りない分だけ外部の経路サービスに問い合わせる。
// 外部に送るのは座標だけ（地名・荷主名は送らない）。

export const MAX_POINTS = 60;
export const CHUNK_ELEMENTS = 2500; // 1回の問い合わせの 出発点数×到着点数 の上限
export const MAX_ELEMENTS_PER_REQUEST = 7500; // 1回の画面操作で外部に頼む量の上限（無料枠を守る）

export const keyOf = (p) => p[0].toFixed(4) + ',' + p[1].toFixed(4);

export function validPoints(points) {
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_POINTS) return false;
  return points.every(
    (p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
      p[0] >= 20 && p[0] <= 46 && p[1] >= 122 && p[1] <= 154, // 日本の範囲だけ受け付ける
  );
}

/**
 * io: { orsReady, getCache(keys) -> Map('a|b' -> km), putCache(rows[{a,b,km}]), fetchMatrix(locs, srcIdx, dstIdx) -> km[][] }
 * 戻り値: { km: (number|null)[][], stats: { cache, ors, missing } }
 */
export async function buildMatrix(points, io) {
  const keys = points.map(keyOf);
  const uniq = [];
  const idx = new Map();
  points.forEach((p, i) => {
    if (!idx.has(keys[i])) { idx.set(keys[i], uniq.length); uniq.push({ key: keys[i], lat: p[0], lon: p[1] }); }
  });
  const m = uniq.length;
  const U = Array.from({ length: m }, () => Array(m).fill(null));
  for (let i = 0; i < m; i++) U[i][i] = 0;

  let cache = new Map();
  try { cache = await io.getCache(uniq.map((u) => u.key)); } catch (e) { cache = new Map(); }
  let fromCache = 0;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    if (i === j) continue;
    const c = cache.get(uniq[i].key + '|' + uniq[j].key);
    if (c != null) { U[i][j] = c; fromCache++; }
  }

  let fromOrs = 0;
  let calls = 0;
  const missingBefore = () => { let n = 0; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) if (i !== j && U[i][j] == null) n++; return n; };
  if (io.orsReady && missingBefore() > 0) {
    const src = [];
    const dstSet = new Set();
    for (let i = 0; i < m; i++) {
      let need = false;
      for (let j = 0; j < m; j++) if (i !== j && U[i][j] == null) { need = true; dstSet.add(j); }
      if (need) src.push(i);
    }
    const dst = [...dstSet].sort((a, b) => a - b);
    const per = Math.max(1, Math.floor(CHUNK_ELEMENTS / dst.length));
    let budget = MAX_ELEMENTS_PER_REQUEST;
    const locs = uniq.map((u) => [u.lon, u.lat]);
    const rows = [];
    for (let s = 0; s < src.length; s += per) {
      const part = src.slice(s, s + per);
      if (part.length * dst.length > budget) break;
      budget -= part.length * dst.length;
      calls++;
      const r = await io.fetchMatrix(locs, part, dst); // 失敗したら例外のまま上に返す
      part.forEach((si, a) => dst.forEach((dj, b) => {
        const v = r[a] && r[a][b];
        if (si !== dj && typeof v === 'number' && Number.isFinite(v) && U[si][dj] == null) {
          U[si][dj] = Math.round(v * 100) / 100; fromOrs++;
          rows.push({ a: uniq[si].key, b: uniq[dj].key, km: U[si][dj] });
        }
      }));
    }
    if (rows.length) { try { await io.putCache(rows); } catch (e) { /* 保存に失敗しても計算結果は返す */ } }
  }

  const km = points.map((_, i) => points.map((__, j) => U[idx.get(keys[i])][idx.get(keys[j])]));
  let missing = 0;
  km.forEach((row, i) => row.forEach((v, j) => { if (i !== j && v == null) missing++; }));
  return { km, stats: { cache: fromCache, ors: fromOrs, missing, calls } };
}
