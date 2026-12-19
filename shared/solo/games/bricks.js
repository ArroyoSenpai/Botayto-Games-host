// محطم الطوب (Brick Breaker) — حرّك المضرب واكسر كل الطوب. المدخل:
// بتات 0..10 = موضع المضرب المطلوب + 1 (0 = بدون) · 2048 إطلاق · 4096 يسار · 8192 يمين
import { hash32, ri } from '../rng.js';
export const meta = { id: 'solo-bricks', cat: 'arcade', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#f43f5e', maxFrames: 60 * 60 * 25,
  name: { ar: 'محطم الطوب', en: 'Brick Breaker' }, desc: { ar: 'اكسر الطوب بالكرة — مراحل متعددة', en: 'Smash every brick with the ball — many levels' },
  how: { ar: 'اسحب لتحريك المضرب أو استخدم الأسهم، واضغط للإطلاق. 3 أرواح', en: 'Drag or use arrows to move, tap to launch. 3 lives' } };
export const W = 400, H = 600, PY = 560, BR = 7, COLS = 8, BW = 46, BH = 18, TOP = 70;
const PWD = { easy: 92, normal: 78, hard: 66 }, SPD = { easy: 4.6, normal: 5.3, hard: 6 };
function layout(st) {
  const r = { rng: hash32(st.seed, st.level) }, rows = Math.min(8, 4 + st.level), pat = st.level % 4, bricks = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < COLS; x++) {
    const on = pat === 0 ? true : pat === 1 ? (x + y) % 2 === 0 || y < 2 : pat === 2 ? Math.abs(x - 3.5) <= y * 0.7 + 0.5 : ri(r, 100) < 75;
    if (on) bricks.push({ x: 8 + x * (BW + 2), y: TOP + y * (BH + 4), hp: Math.min(3, 1 + Math.floor((rows - 1 - y + st.level) / 4)) });
  }
  return bricks;
}
export function init(seed, diff = 'normal') {
  const st = { seed: seed >>> 0, diff, level: 0, levels: 0, px: 200, pw: PWD[diff] ?? 78, bx: 200, by: PY - BR - 1, vx: 0, vy: 0, stuck: true, lives: 3, score: 0, combo: 0, over: false, bricks: [], f: 0, pi: 0, hit: 0 };
  st.bricks = layout(st); return st;
}
function launch(st) { const s = SPD[st.diff] + st.level * 0.18; st.stuck = false; st.vx = s * 0.35; st.vy = -Math.sqrt(s * s - st.vx * st.vx); }
export function step(st, inp) {
  if (st.over) return;
  st.f++;
  const target = inp & 2047, press = inp & ~st.pi; st.pi = inp;
  if (target) st.px = Math.max(st.pw / 2, Math.min(W - st.pw / 2, target - 1));
  if (inp & 4096) st.px = Math.max(st.pw / 2, st.px - 7); if (inp & 8192) st.px = Math.min(W - st.pw / 2, st.px + 7);
  if (st.stuck) { st.bx = st.px; st.by = PY - BR - 1; if (press & 2048) launch(st); return; }
  for (let sub = 0; sub < 2; sub++) {
    st.bx += st.vx / 2; st.by += st.vy / 2;
    if (st.bx < BR) { st.bx = BR; st.vx = Math.abs(st.vx); } if (st.bx > W - BR) { st.bx = W - BR; st.vx = -Math.abs(st.vx); }
    if (st.by < BR + 30) { st.by = BR + 30; st.vy = Math.abs(st.vy); }
    // المضرب: زاوية الارتداد حسب مكان الضربة
    if (st.vy > 0 && st.by + BR >= PY && st.by + BR <= PY + 12 && st.bx >= st.px - st.pw / 2 - BR && st.bx <= st.px + st.pw / 2 + BR) {
      const s = Math.sqrt(st.vx * st.vx + st.vy * st.vy), off = Math.max(-1, Math.min(1, (st.bx - st.px) / (st.pw / 2)));
      st.vx = s * off * 0.82;
      if (Math.abs(st.vx) < s * 0.22) st.vx = (st.vx < 0 || (st.vx === 0 && st.f % 2) ? -1 : 1) * s * 0.22;   // بدون ارتداد عمودي تماماً (حلقة لا نهائية)
      st.vy = -Math.sqrt(Math.max(1, s * s - st.vx * st.vx)); st.by = PY - BR; st.combo = 0; st.hit = st.f;
    }
    for (const b of st.bricks) {
      if (b.hp <= 0) continue;
      if (st.bx + BR < b.x || st.bx - BR > b.x + BW || st.by + BR < b.y || st.by - BR > b.y + BH) continue;
      const ox = Math.min(st.bx + BR - b.x, b.x + BW - (st.bx - BR)), oy = Math.min(st.by + BR - b.y, b.y + BH - (st.by - BR));
      if (ox < oy) st.vx = -st.vx; else st.vy = -st.vy;
      b.hp--; st.combo++; st.score += 10 * Math.min(5, st.combo); st.hit = st.f;
      break;
    }
  }
  st.bricks = st.bricks.filter(b => b.hp > 0);
  if (!st.bricks.length) { st.level++; st.levels++; st.score += 100 * st.level + st.lives * 20; st.bricks = layout(st); st.stuck = true; st.combo = 0; }
  if (st.by > H + 20) { st.lives--; st.combo = 0; if (st.lives <= 0) st.over = true; else st.stuck = true; }
}
