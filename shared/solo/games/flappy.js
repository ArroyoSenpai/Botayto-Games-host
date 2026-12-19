// الطائر الطائر (Flappy Style) — اضغط لترفرف وتجاوز الأنابيب. المدخل: 4 = رفرفة (عند الضغط)
import { rnd } from '../rng.js';
export const meta = { id: 'solo-flappy', cat: 'arcade', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#38bdf8', maxFrames: 60 * 60 * 30,
  name: { ar: 'الطائر الطائر', en: 'Flappy Flight' }, desc: { ar: 'رفرف بين الأنابيب وسجّل رقمك القياسي', en: 'Flap through the pipes and set a record' },
  how: { ar: 'اضغط الشاشة أو مسافة أو ↑ للرفرفة', en: 'Tap, Space or ↑ to flap' } };
export const W = 400, H = 600, GROUND = 560, BX = 110, R = 14, PW = 70;
const CFG = { easy: { sp: 2.4, gap: 175, dist: 230 }, normal: { sp: 2.9, gap: 155, dist: 215 }, hard: { sp: 3.4, gap: 138, dist: 200 } };
export function init(seed, diff = 'normal') {
  const c = CFG[diff] ?? CFG.normal;
  return { rng: seed >>> 0, c, y: 280, vy: 0, started: false, pipes: [], next: W + 80, score: 0, levels: 0, over: false, pi: 0, f: 0, flap: 0 };
}
function hitRect(x, y, rx, ry, rw, rh) { const cx = Math.max(rx, Math.min(x, rx + rw)), cy = Math.max(ry, Math.min(y, ry + rh)); const dx = x - cx, dy = y - cy; return dx * dx + dy * dy < R * R; }
export function step(st, inp) {
  if (st.over) return;
  st.f++;
  const press = inp & 4 & ~st.pi; st.pi = inp;
  if (press) { st.vy = -7.4; st.started = true; st.flap = st.f; }
  if (!st.started) { st.y = 280 + ((st.f % 60) < 30 ? (st.f % 30) / 6 : 5 - (st.f % 30) / 6); return; }
  st.vy = Math.min(10, st.vy + 0.42); st.y += st.vy;
  if (st.y < R) { st.y = R; st.vy = 0; }
  const sp = st.c.sp + Math.min(1.6, st.score * 0.03);
  for (const p of st.pipes) p.x -= sp;
  st.next -= sp;
  if (st.next <= W) { const gap = Math.max(118, st.c.gap - st.score * 0.6); st.pipes.push({ x: W + 10, gy: 110 + rnd(st) * (GROUND - 220 - gap) + gap / 2, gap, done: false }); st.next += st.c.dist; }
  st.pipes = st.pipes.filter(p => p.x > -PW - 10);
  for (const p of st.pipes) {
    if (!p.done && p.x + PW < BX - R) { p.done = true; st.score++; st.levels = Math.floor(st.score / 10); }
    const top = p.gy - p.gap / 2, bot = p.gy + p.gap / 2;
    if (hitRect(BX, st.y, p.x, -50, PW, top + 50) || hitRect(BX, st.y, p.x, bot, PW, GROUND - bot)) st.over = true;
  }
  if (st.y + R >= GROUND) { st.y = GROUND - R; st.over = true; }
}
