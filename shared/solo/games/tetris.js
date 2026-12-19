// تتريس — 60 إطاراً بالثانية بخطوات ثابتة. المدخل لكل إطار رقم بتّات:
// 1 يسار · 2 يمين · 4 تدوير · 8 نزول سريع · 16 إسقاط فوري
import { ri } from '../rng.js';
export const meta = { id: 'solo-tetris', cat: 'puzzle', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#06b6d4', maxFrames: 60 * 60 * 20,
  name: { ar: 'تتريس', en: 'Tetris' }, desc: { ar: 'رتّب القطع الساقطة وامسح الصفوف — السرعة تزيد', en: 'Arrange falling pieces and clear lines — it keeps speeding up' },
  how: { ar: 'الأسهم: تحريك · ↑ تدوير · ↓ نزول · مسافة: إسقاط. بالجوال: اسحب يمين/يسار، اضغط للتدوير، اسحب لتحت للإسقاط', en: 'Arrows move · ↑ rotate · ↓ soft drop · Space hard drop. Mobile: swipe left/right, tap to rotate, swipe down to drop' } };
export const W = 10, H = 22, HIDDEN = 2;
const BASE = {
  I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]], S: [[1, 0], [2, 0], [0, 1], [1, 1]],
  Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]],
};
export const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
// الدورانات الأربعة محسوبة بأعداد صحيحة (بدون مثلثات)
export const ROT = Object.fromEntries(TYPES.map(t => {
  const n = t === 'I' || t === 'O' ? 4 : 3, out = [BASE[t]];
  for (let r = 1; r < 4; r++) out.push(out[r - 1].map(([x, y]) => [n - 1 - y, x]));
  if (t === 'O') return [t, [BASE.O, BASE.O, BASE.O, BASE.O]];
  return [t, out];
}));
const GRAV = [48, 43, 38, 33, 28, 23, 18, 13, 8, 6, 5, 5, 5, 4, 4, 4, 3, 3, 3, 2];
const START = { easy: 1, normal: 3, hard: 7 };
export function init(seed, diff = 'normal') {
  const st = { rng: seed >>> 0, b: Array(W * H).fill(0), bag: [], next: [], cur: null, pi: 0, das: 0, g: 0, lock: 0, resets: 0,
    score: 0, lines: 0, start: START[diff] ?? 3, level: START[diff] ?? 3, levels: 0, over: false, f: 0, cleared: null };
  for (let i = 0; i < 3; i++) st.next.push(draw(st));
  spawn(st); return st;
}
function draw(st) { if (!st.bag.length) { const b = [...TYPES]; for (let i = b.length - 1; i > 0; i--) { const j = ri(st, i + 1); [b[i], b[j]] = [b[j], b[i]]; } st.bag = b; } return st.bag.pop(); }
export const cells = (p) => ROT[p.t][p.r].map(([x, y]) => [p.x + x, p.y + y]);
export function collide(st, p) { return cells(p).some(([x, y]) => x < 0 || x >= W || y >= H || (y >= 0 && st.b[y * W + x])); }
function spawn(st) {
  st.cur = { t: st.next.shift(), r: 0, x: 3, y: 0 }; st.next.push(draw(st));
  st.lock = 0; st.resets = 0; st.g = 0;
  if (collide(st, st.cur)) st.over = true;
}
function tryMove(st, dx, dy, dr = 0) {
  const p = { ...st.cur, x: st.cur.x + dx, y: st.cur.y + dy, r: (st.cur.r + dr + 4) % 4 };
  const kicks = dr ? [0, -1, 1, -2, 2] : [0];
  for (const k of kicks) { const q = { ...p, x: p.x + k }; if (!collide(st, q)) { st.cur = q; if (st.lock && st.resets < 15) { st.lock = 0; st.resets++; } return true; } }
  return false;
}
export const ghostY = (st) => { let y = st.cur.y; while (!collide(st, { ...st.cur, y: y + 1 })) y++; return y; };
function lockPiece(st) {
  for (const [x, y] of cells(st.cur)) if (y >= 0) st.b[y * W + x] = TYPES.indexOf(st.cur.t) + 1;
  if (cells(st.cur).every(([, y]) => y < HIDDEN)) { st.over = true; return; }
  const full = [];
  for (let y = 0; y < H; y++) { let f = true; for (let x = 0; x < W; x++) if (!st.b[y * W + x]) { f = false; break; } if (f) full.push(y); }
  if (full.length) {
    for (const y of full) { st.b.splice(y * W, W); st.b.unshift(...Array(W).fill(0)); }
    st.score += [0, 100, 300, 500, 800][full.length] * st.level;
    st.lines += full.length;
    st.level = st.start + Math.floor(st.lines / 10); st.levels = st.level - st.start;
    st.cleared = { rows: full, f: st.f };
  }
  spawn(st);
}
export function step(st, inp) {
  if (st.over) return;
  st.f++;
  const press = inp & ~st.pi;
  // يسار/يمين مع تكرار عند الضغط المطوّل (DAS 10 إطارات ثم كل إطارين)
  const dir = (inp & 1 ? -1 : 0) + (inp & 2 ? 1 : 0);
  if (press & 3) { if (dir) tryMove(st, dir, 0); st.das = 0; }
  else if (dir) { st.das++; if (st.das >= 10 && (st.das - 10) % 2 === 0) tryMove(st, dir, 0); }
  else st.das = 0;
  if (press & 4) tryMove(st, 0, 0, 1);
  if (press & 16) { const gy = ghostY(st); st.score += 2 * (gy - st.cur.y); st.cur.y = gy; st.pi = inp; lockPiece(st); return; }
  const grav = inp & 8 ? 1 : GRAV[Math.min(st.level, GRAV.length - 1)];
  st.g++;
  if (st.g >= grav) {
    st.g = 0;
    if (tryMove(st, 0, 1)) { if (inp & 8) st.score += 1; }
  }
  if (collide(st, { ...st.cur, y: st.cur.y + 1 })) { st.lock++; if (st.lock >= 30) lockPiece(st); } else st.lock = 0;
  st.pi = inp;
}
