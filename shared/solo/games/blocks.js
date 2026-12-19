// مكعبات الانفجار (Block Blast Style) — ضع القطع على لوحة 8×8، والصفوف والأعمدة الكاملة تنفجر.
// حركة = { p: رقم القطعة 0..2, x, y } (أعلى يسار القطعة).
import { ri } from '../rng.js';
export const meta = { id: 'solo-blocks', cat: 'puzzle', kind: 'turn', diffs: ['easy', 'normal', 'hard'], color: '#8b5cf6',
  name: { ar: 'مكعبات الانفجار', en: 'Block Blast' }, desc: { ar: 'ركّب القطع وأكمل الصفوف والأعمدة لتنفجر', en: 'Fit the pieces and fill rows & columns to blast them' },
  how: { ar: 'اسحب القطعة إلى اللوحة. صف أو عمود كامل = انفجار ونقاط', en: 'Drag a piece onto the board. A full row or column blasts for points' } };
export const N = 8;
const P = (...c) => c.map(([x, y]) => [x, y]);
export const PIECES = [
  P([0, 0]), P([0, 0], [1, 0]), P([0, 0], [0, 1]), P([0, 0], [1, 0], [2, 0]), P([0, 0], [0, 1], [0, 2]),
  P([0, 0], [1, 0], [0, 1], [1, 1]), P([0, 0], [1, 0], [0, 1]), P([0, 0], [1, 0], [1, 1]), P([0, 1], [1, 1], [1, 0]), P([0, 0], [0, 1], [1, 1]),
  P([0, 0], [1, 0], [2, 0], [3, 0]), P([0, 0], [0, 1], [0, 2], [0, 3]), P([0, 0], [1, 0], [2, 0], [1, 1]), P([0, 0], [0, 1], [0, 2], [1, 2]), P([0, 0], [1, 0], [2, 0], [2, 1]),
  P([0, 0], [1, 0], [1, 1], [2, 1]), P([1, 0], [2, 0], [0, 1], [1, 1]),
  P([0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]), P([0, 0], [1, 0], [2, 0], [3, 0], [4, 0]), P([0, 0], [0, 1], [0, 2], [0, 3], [0, 4]), P([0, 0], [0, 1], [0, 2], [1, 2], [2, 2]),
];
// المستوى يحدد القطع الممكنة (الصعب فيه قطع أكبر أكثر)
const POOL = { easy: PIECES.slice(0, 17), normal: PIECES, hard: [...PIECES, ...PIECES.slice(10)] };
export function init(seed, diff = 'normal') {
  const st = { rng: seed >>> 0, diff, g: Array(N * N).fill(0), offer: [], score: 0, combo: 0, lines: 0, over: false, levels: 0, placed: 0 };
  deal(st); return st;
}
function deal(st) { const pool = POOL[st.diff] ?? PIECES; st.offer = [0, 1, 2].map(() => { const i = PIECES.indexOf(pool[ri(st, pool.length)]); return { s: i, c: 1 + ri(st, 6) }; }); }
export function fits(st, s, x, y) { return PIECES[s].every(([dx, dy]) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < N && Y < N && !st.g[Y * N + X]; }); }
export function anyFit(st, s) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (fits(st, s, x, y)) return true; return false; }
export function act(st, a) {
  if (st.over || !a || typeof a !== 'object') return false;
  const p = a.p, x = a.x, y = a.y;
  if (![0, 1, 2].includes(p) || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  const o = st.offer[p]; if (!o || !fits(st, o.s, x, y)) return false;
  for (const [dx, dy] of PIECES[o.s]) st.g[(y + dy) * N + x + dx] = o.c;
  st.score += PIECES[o.s].length; st.placed++;
  st.offer[p] = null;
  // الصفوف والأعمدة الكاملة
  const rows = [], cols = [];
  for (let i = 0; i < N; i++) { let r = true, c = true; for (let j = 0; j < N; j++) { if (!st.g[i * N + j]) r = false; if (!st.g[j * N + i]) c = false; } if (r) rows.push(i); if (c) cols.push(i); }
  for (const r of rows) for (let j = 0; j < N; j++) st.g[r * N + j] = 0;
  for (const c of cols) for (let j = 0; j < N; j++) st.g[j * N + c] = 0;
  const L = rows.length + cols.length;
  if (L) { st.combo++; st.lines += L; st.score += 10 * L * L * st.combo; st.levels = Math.floor(st.lines / 10); } else st.combo = 0;
  st.last = { rows, cols };
  if (st.offer.every(v => !v)) deal(st);
  if (!st.offer.some(v => v && anyFit(st, v.s))) st.over = true;
  return true;
}
