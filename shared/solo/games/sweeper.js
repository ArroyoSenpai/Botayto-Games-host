// كاسحة الألغام (Minesweeper) — الأرقام تخبرك كم لغماً حول المربع. أول ضغطة دائماً آمنة.
// حركة: ['r', i] كشف · ['f', i] علم · ['c', i] كشف ما حول رقم مكتمل الأعلام
import { ri } from '../rng.js';
export const meta = { id: 'solo-sweeper', cat: 'puzzle', kind: 'turn', diffs: ['easy', 'normal', 'hard'], color: '#64748b', timed: true,
  name: { ar: 'كاسحة الألغام', en: 'Minesweeper' }, desc: { ar: 'اكشف كل المربعات الآمنة وتجنب الألغام', en: 'Reveal every safe square and avoid the mines' },
  how: { ar: 'ضغطة: كشف · ضغطة مطوّلة أو زر 🚩: علم · اضغط رقماً مكتمل الأعلام لكشف ما حوله', en: 'Tap: reveal · long-press or 🚩 mode: flag · tap a completed number to clear around it' } };
export const SIZES = { easy: { w: 9, h: 9, m: 10 }, normal: { w: 12, h: 12, m: 24 }, hard: { w: 16, h: 16, m: 44 } };
const BASE = { easy: 300, normal: 800, hard: 1800 }, PAR = { easy: 120, normal: 300, hard: 600 };
export function init(seed, diff = 'normal') {
  const s = SIZES[diff] ?? SIZES.normal;
  return { rng: seed >>> 0, diff, w: s.w, h: s.h, m: s.m, mines: null, open: Array(s.w * s.h).fill(0), flag: Array(s.w * s.h).fill(0), opened: 0, over: false, won: false, score: 0, levels: 0, boom: -1 };
}
export function nbr(st, i) { const x = i % st.w, y = Math.floor(i / st.w), out = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < st.w && Y < st.h) out.push(Y * st.w + X); } return out; }
export const count = (st, i) => nbr(st, i).filter(j => st.mines[j]).length;
function place(st, first) {
  const safe = new Set([first, ...nbr(st, first)]), cand = [];
  for (let i = 0; i < st.w * st.h; i++) if (!safe.has(i)) cand.push(i);
  st.mines = Array(st.w * st.h).fill(0);
  for (let k = 0; k < st.m; k++) { const j = ri(st, cand.length); st.mines[cand[j]] = 1; cand.splice(j, 1); }
}
function reveal(st, i) {
  if (st.open[i] || st.flag[i]) return;
  if (st.mines[i]) { st.open[i] = 1; st.over = true; st.won = false; st.boom = i; return; }
  const stack = [i];
  while (stack.length) {
    const j = stack.pop(); if (st.open[j] || st.flag[j]) continue;
    st.open[j] = 1; st.opened++;
    if (count(st, j) === 0) for (const k of nbr(st, j)) if (!st.open[k] && !st.mines[k]) stack.push(k);
  }
}
export function act(st, a) {
  if (st.over || !Array.isArray(a) || a.length !== 2) return false;
  const [t, i] = a; if (!Number.isInteger(i) || i < 0 || i >= st.w * st.h) return false;
  if (t === 'f') { if (st.open[i]) return false; st.flag[i] = st.flag[i] ? 0 : 1; return true; }
  if (t === 'r') { if (st.open[i] || st.flag[i]) return false; if (!st.mines) place(st, i); reveal(st, i); }
  else if (t === 'c') {
    if (!st.open[i] || !st.mines) return false;
    const n = nbr(st, i); if (n.filter(j => st.flag[j]).length !== count(st, i)) return false;
    for (const j of n) if (!st.open[j] && !st.flag[j]) reveal(st, j);
  } else return false;
  st.score = st.opened;
  if (!st.over && st.opened === st.w * st.h - st.m) { st.over = true; st.won = true; st.levels = 1; }
  return true;
}
/** النتيجة النهائية: الفوز = أساس + مكافأة وقت (الوقت يقيسه الخادم، لا المتصفح) */
export function finalScore(st, elapsedMs) {
  if (!st.won) return st.opened;
  const sec = Math.max(1, Math.round(elapsedMs / 1000));
  return BASE[st.diff] + Math.max(0, PAR[st.diff] - sec) * 3;
}
