// 保存の前後を比べて、「何を変えたか」を日本語の行にする（操作記録と、承認の取り消しに使う）。
const PLAN_FIELDS = { date: '日付', cust: '荷主', route: '区間', cargo: '貨物', kg: '数量(kg)', slot: '時間帯', st: '状態', veh: '担当車両', until: '仮押さえの期限' };
const ORDER_NAMES = { P: '協力会社', O: '受発注', VH: '車両台帳', DR: 'ドライバー台帳', BK: '帰り荷', RT: '荷主別運賃', gp: '粗利の前提', me: '自社名' };
const MAX_LINES = 60;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const show = (v) => (v === undefined || v === null || v === '' ? '（なし）' : typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v).slice(0, 60));
const cap = (lines) => (lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), 'ほか ' + (lines.length - MAX_LINES) + '件'] : lines);
const byId = (list) => new Map((Array.isArray(list) ? list : []).map((x) => [x.id, x]));

export function diffPlan(prev, next) {
  if (!prev) return ['先の受注を初めて保存'];
  const custs = byId(next.C);
  const custName = (id) => (custs.get(id) || byId(prev.C).get(id) || {}).n || '荷主' + id;
  const label = (j) => '案件' + j.id + '（' + j.date + ' ' + custName(j.cust) + ' ' + (j.route || '') + '）';
  const val = (f, v) => (f === 'cust' ? custName(v) : f === 'veh' ? (v ? v + '号車' : '未定') : show(v));
  const a = byId(prev.J), b = byId(next.J), lines = [];
  for (const [id, j] of b) {
    const old = a.get(id);
    if (!old) { lines.push(label(j) + 'を追加'); continue; }
    const ch = Object.keys(PLAN_FIELDS).filter((f) => !same(old[f], j[f])).map((f) => PLAN_FIELDS[f] + ' ' + val(f, old[f]) + ' → ' + val(f, j[f]));
    if (ch.length) lines.push(label(j) + '：' + ch.join('、'));
  }
  for (const [id, j] of a) if (!b.has(id)) lines.push(label(j) + 'を削除');
  if (!same(prev.C, next.C)) lines.push('荷主の情報を変更');
  if (!same((prev.L || []).map((x) => x.sent), (next.L || []).map((x) => x.sent)) && (prev.L || []).length === (next.L || []).length) lines.push('「連絡済み」の印を変更');
  if (prev.fleet !== next.fleet) lines.push('車両の枠 ' + prev.fleet + ' → ' + next.fleet);
  return cap(lines);
}

export function diffOrder(prev, next) {
  if (!prev) return ['受発注・協力会社の台帳を初めて保存'];
  const lines = [];
  for (const key of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    const x = prev[key], y = next[key];
    if (same(x, y)) continue;
    const title = ORDER_NAMES[key] || key;
    if (!Array.isArray(y) || !y.every((r) => r && r.id !== undefined)) { lines.push(title + 'を変更'); continue; }
    const a = byId(x), b = byId(y);
    for (const [id, r] of b) {
      const old = a.get(id);
      if (!old) lines.push(title + '：番号' + id + 'を追加');
      else if (!same(old, r)) lines.push(title + ' 番号' + id + '：' + Object.keys({ ...old, ...r }).filter((f) => !same(old[f], r[f])).map((f) => f + ' ' + show(old[f]) + ' → ' + show(r[f])).join('、'));
    }
    for (const id of a.keys()) if (!b.has(id)) lines.push(title + '：番号' + id + 'を削除');
  }
  return cap(lines);
}

// 配車の保存内容を「日ごと」に分ける。サンプルは 'sample'、先の受注から組んだ日は日付。
export function dispatchDays(rec) {
  const out = new Map();
  if (!rec) return out;
  if (rec.kind === 'plans' || rec.kind === 'import') for (const d of rec.days || []) out.set(d.date, d);
  else out.set(rec.kind === 'plan' ? rec.date : 'sample', rec);
  return out;
}

// 承認の対象になる内容。これが変わったら承認は無効。
export function daySignature(rec, day, mode) {
  const d = dispatchDays(rec).get(day);
  if (!d || !d[mode]) return null;
  return JSON.stringify([d[mode].routes, d.names || [d.ns], d.usable, d.nights, rec.st]);
}

function places(plan) {
  const at = new Map();
  plan.routes.forEach((r, v) => r.filter((id) => id !== 0).forEach((id, i) => at.set(id, { v, i })));
  for (const id of plan.un || []) at.set(id, { v: -1, i: 0 });
  return at;
}

function diffPlanRoutes(d, a, b, lines, head) {
  const name = (id) => (d.names && d.names[id]) || '配送先' + id;
  const veh = (v) => (v < 0 ? '未割当' : v + 1 + '号車');
  const x = places(a), y = places(b), reordered = new Set();
  for (const [id, p] of y) {
    const q = x.get(id);
    if (q && q.v !== p.v) lines.push(head + name(id) + '：担当 ' + veh(q.v) + ' → ' + veh(p.v));
  }
  b.routes.forEach((r, v) => {
    const keep = (list) => list.filter((id) => id !== 0 && x.get(id)?.v === v && y.get(id)?.v === v);
    if (!same(keep(a.routes[v] || []), keep(r))) reordered.add(v);
  });
  for (const v of reordered) lines.push(head + veh(v) + 'の順番：' + b.routes[v].filter((id) => id !== 0).map(name).join(' → '));
}

// 日報は、画面を開いただけで空の行ができる。入力のある行だけを比べる。
const entered = (rep) => Object.entries(rep || {}).filter(([, p]) => p && (p.at || p.m || p.note || p.st === 1 || p.st === 2) &&
  !(p.drv && p.st === p.drvSt && !p.note)); // ドライバーの報告を取り込んだだけの行は、報告側で記録済み

export function diffDispatch(prev, next) {
  const a = dispatchDays(prev), b = dispatchDays(next), lines = [];
  for (const [day, d] of b) {
    const head = day === 'sample' ? '' : day + ' ';
    const old = a.get(day);
    if (!old || old.ns !== d.ns || old.nv !== d.nv || old.sc !== d.sc || old.seed !== d.seed) { lines.push((day === 'sample' ? 'サンプル' : day) + 'の配車を作成'); continue; }
    for (const mode of ['auto', 'man']) {
      if (old[mode] && d[mode]) diffPlanRoutes(d, old[mode], d[mode], lines, head + (mode === 'man' ? '（手組み）' : ''));
    }
    if (!same(old.usable, d.usable)) lines.push(head + '使用する車両を変更');
    if (!same(old.nights, d.nights)) lines.push(head + '泊まり運行の設定を変更');
    if (!same(old.locks, d.locks)) lines.push(head + '担当の固定を変更');
    if (!same(entered(old.rep), entered(d.rep))) lines.push(head + '日報の実績を変更');
  }
  if (prev && next && (prev.st !== next.st || prev.md !== next.md)) lines.push('出発時刻か拘束時間の上限を変更');
  return cap(lines);
}
