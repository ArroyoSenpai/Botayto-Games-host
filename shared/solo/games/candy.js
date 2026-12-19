// مطابقة الحلوى (Match-3) — بدّل قطعتين متجاورتين لتكوين 3 أو أكثر. 4 = حلوى خطية، 5 = قنبلة.
// كل مرحلة لها هدف (نقاط أو جمع لون) وعدد حركات. حركة = [i, j] (فهرسان متجاوران)
import { ri, hash32 } from '../rng.js';
export const meta = { id: 'solo-candy', cat: 'more', kind: 'turn', diffs: ['easy', 'normal', 'hard'], color: '#d946ef', levels: true,
  name: { ar: 'مطابقة الحلوى', en: 'Candy Match' }, desc: { ar: 'طابق 3 أو أكثر وحقق هدف كل مرحلة', en: 'Match 3 or more and beat each level’s goal' },
  how: { ar: 'اسحب حلوى إلى جارتها (أو اضغط الاثنتين). 4 متتالية = حلوى خطية، 5 = قنبلة', en: 'Swipe a candy into its neighbor (or tap both). 4 in a row = line candy, 5 = bomb' } };
export const N = 8;
const COLORS = { easy: 5, normal: 6, hard: 6 }, MOVES = { easy: 22, normal: 18, hard: 15 };
// القطعة: { c: لون 1..6, s: 0 عادي | 1 خط أفقي | 2 خط عمودي | 3 قنبلة }
export function init(seed, diff = 'normal') {
  const st = { seed: seed >>> 0, rng: seed >>> 0, diff, nc: COLORS[diff] ?? 6, g: [], level: 0, levels: 0, score: 0, lvScore: 0, moves: 0, goal: null, collected: 0, over: false, last: null };
  newLevel(st); return st;
}
function goalFor(st) {
  const L = st.level, m = MOVES[st.diff] ?? 18;
  if (L % 2 === 1) return { t: 'collect', c: 1 + (hash32(st.seed, L) % st.nc), n: 14 + L * 3, moves: m };
  return { t: 'score', n: 900 + L * 500, moves: m };
}
function newLevel(st) {
  st.goal = goalFor(st); st.moves = st.goal.moves; st.lvScore = 0; st.collected = 0;
  st.rng = hash32(st.seed, st.level, 77);
  do { st.g = Array.from({ length: N * N }, () => ({ c: 1 + ri(st, st.nc), s: 0 })); fixStart(st); } while (!hasMove(st));
}
function fixStart(st) { for (let i = 0; i < N * N; i++) { let guard = 0; while (guard++ < 10 && makesMatchAt(st.g, i)) st.g[i] = { c: 1 + ri(st, st.nc), s: 0 }; } }
function makesMatchAt(g, i) {
  const x = i % N, y = Math.floor(i / N), c = g[i].c;
  return (x >= 2 && g[i - 1].c === c && g[i - 2].c === c) || (y >= 2 && g[i - N].c === c && g[i - 2 * N].c === c);
}
export const adj = (i, j) => Number.isInteger(i) && Number.isInteger(j) && i >= 0 && j >= 0 && i < N * N && j < N * N && ((Math.abs(i - j) === 1 && Math.floor(i / N) === Math.floor(j / N)) || Math.abs(i - j) === N);
function runs(g) {
  const out = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N;) { const c = g[y * N + x]?.c; let k = x + 1; while (c && k < N && g[y * N + k]?.c === c) k++; if (c && k - x >= 3) out.push({ cells: Array.from({ length: k - x }, (_, j) => y * N + x + j), h: true }); x = k; }
  for (let x = 0; x < N; x++) for (let y = 0; y < N;) { const c = g[y * N + x]?.c; let k = y + 1; while (c && k < N && g[k * N + x]?.c === c) k++; if (c && k - y >= 3) out.push({ cells: Array.from({ length: k - y }, (_, j) => (y + j) * N + x), h: false }); y = k; }
  return out;
}
export function hasMove(st) {
  const g = st.g;
  for (let i = 0; i < N * N; i++) for (const j of [i + 1, i + N]) {
    if (!adj(i, j)) continue;
    [g[i], g[j]] = [g[j], g[i]]; const ok = runs(g).length > 0; [g[i], g[j]] = [g[j], g[i]];
    if (ok) return true;
  }
  return false;
}
function blast(st, i, set) {
  if (set.has(i) || !st.g[i]) return; set.add(i);
  const p = st.g[i], x = i % N, y = Math.floor(i / N);
  if (p.s === 1) for (let k = 0; k < N; k++) blast(st, y * N + k, set);
  if (p.s === 2) for (let k = 0; k < N; k++) blast(st, k * N + x, set);
  if (p.s === 3) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < N && Y < N) blast(st, Y * N + X, set); }
}
function resolve(st, swapAt) {
  let chain = 0;
  for (;;) {
    const rs = runs(st.g); if (!rs.length) break;
    chain++;
    const kill = new Set(), make = [];
    for (const r of rs) {
      for (const c of r.cells) blast(st, c, kill);
      if (r.cells.length >= 4) { const at = chain === 1 && r.cells.includes(swapAt) ? swapAt : r.cells[Math.floor(r.cells.length / 2)]; make.push({ at, c: st.g[r.cells[0]].c, s: r.cells.length >= 5 ? 3 : r.h ? 2 : 1 }); }
    }
    for (const i of kill) { if (st.goal.t === 'collect' && st.g[i]?.c === st.goal.c) st.collected++; st.g[i] = null; }
    const pts = kill.size * 10 * chain; st.score += pts; st.lvScore += pts;
    for (const m of make) st.g[m.at] = { c: m.c, s: m.s };
    // الجاذبية + تعبئة من الأعلى
    for (let x = 0; x < N; x++) {
      const col = []; for (let y = N - 1; y >= 0; y--) if (st.g[y * N + x]) col.push(st.g[y * N + x]);
      for (let y = N - 1, k = 0; y >= 0; y--, k++) st.g[y * N + x] = col[k] ?? { c: 1 + ri(st, st.nc), s: 0 };
    }
  }
  return chain;
}
export function act(st, a) {
  if (st.over || !Array.isArray(a) || a.length !== 2 || !adj(a[0], a[1])) return false;
  const [i, j] = a, g = st.g;
  [g[i], g[j]] = [g[j], g[i]];
  if (!runs(g).length) { [g[i], g[j]] = [g[j], g[i]]; return false; }   // تبديل بدون مطابقة = مرفوض
  st.moves--;
  st.last = resolve(st, j);
  const done = st.goal.t === 'score' ? st.lvScore >= st.goal.n : st.collected >= st.goal.n;
  if (done) { st.score += st.moves * 50; st.levels++; st.level++; newLevel(st); return true; }
  if (st.moves <= 0) { st.over = true; return true; }
  if (!hasMove(st)) { let guard = 0; do { for (let k = N * N - 1; k > 0; k--) { const r = ri(st, k + 1); [g[k], g[r]] = [g[r], g[k]]; } } while ((runs(g).length || !hasMove(st)) && guard++ < 50); }
  return true;
}
