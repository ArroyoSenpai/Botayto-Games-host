// 2048 — ادمج المربعات المتطابقة. حركة = 'U' | 'D' | 'L' | 'R' (الحركة التي لا تغيّر شيئاً مرفوضة).
import { rnd, ri } from '../rng.js';
export const meta = { id: 'solo-2048', cat: 'puzzle', kind: 'turn', diffs: ['easy', 'normal', 'hard'], color: '#f59e0b',
  name: { ar: '2048', en: '2048' }, desc: { ar: 'ادمج الأرقام المتشابهة ووصل لـ 2048 وأكثر', en: 'Merge matching numbers to reach 2048 and beyond' },
  how: { ar: 'اسحب أو استخدم الأسهم لتحريك كل المربعات', en: 'Swipe or use the arrow keys to move all tiles' } };
const SIZE = { easy: 5, normal: 4, hard: 4 };
export function init(seed, diff = 'normal') {
  const n = SIZE[diff] ?? 4;
  const st = { rng: seed >>> 0, n, g: Array(n * n).fill(0), score: 0, over: false, moves: 0, best: 0, levels: 0, four: diff === 'hard' ? 0.25 : 0.1 };
  spawn(st); spawn(st); st.best = Math.max(...st.g); return st;
}
function spawn(st) { const e = []; st.g.forEach((v, i) => { if (!v) e.push(i); }); if (e.length) st.g[e[ri(st, e.length)]] = rnd(st) < st.four ? 4 : 2; }
function slide(line) {
  const a = line.filter(v => v), out = []; let gain = 0;
  for (let i = 0; i < a.length; i++) { if (a[i] === a[i + 1]) { out.push(a[i] * 2); gain += a[i] * 2; i++; } else out.push(a[i]); }
  while (out.length < line.length) out.push(0);
  return [out, gain];
}
export function lineIdx(n, d, k) { const idx = []; for (let j = 0; j < n; j++) idx.push(d === 'L' ? k * n + j : d === 'R' ? k * n + (n - 1 - j) : d === 'U' ? j * n + k : (n - 1 - j) * n + k); return idx; }
export function act(st, d) {
  if (st.over || typeof d !== 'string' || !['U', 'D', 'L', 'R'].includes(d)) return false;
  const n = st.n; let moved = false, gain = 0;
  for (let k = 0; k < n; k++) {
    const idx = lineIdx(n, d, k), [out, gn] = slide(idx.map(i => st.g[i]));
    idx.forEach((i, j) => { if (st.g[i] !== out[j]) moved = true; st.g[i] = out[j]; }); gain += gn;
  }
  if (!moved) return false;
  st.score += gain; st.moves++; spawn(st);
  st.best = Math.max(...st.g);
  let lv = 0; for (let v = 512; v <= st.best; v *= 2) lv++;   // مراحل: 512، 1024، 2048…
  st.levels = lv;
  if (!canMove(st)) st.over = true;
  return true;
}
export function canMove(st) {
  const n = st.n;
  for (let i = 0; i < n * n; i++) {
    if (!st.g[i]) return true;
    if (i % n < n - 1 && st.g[i] === st.g[i + 1]) return true;
    if (i + n < n * n && st.g[i] === st.g[i + n]) return true;
  }
  return false;
}
