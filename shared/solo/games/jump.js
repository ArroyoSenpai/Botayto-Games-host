// القفز للأعلى (Doodle Style) — تقفز تلقائياً على المنصات. المدخل: 1 يسار · 2 يمين
import { rnd } from '../rng.js';
export const meta = { id: 'solo-jump', cat: 'arcade', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#a78bfa', maxFrames: 60 * 60 * 20,
  name: { ar: 'القفز للأعلى', en: 'Sky Jump' }, desc: { ar: 'اقفز بين المنصات واجمع العملات ولا تسقط', en: 'Hop between platforms, grab coins and never fall' },
  how: { ar: 'اضغط يسار/يمين الشاشة أو الأسهم للتحرك. النوابض تقفز أعلى، والبنية تتكسر', en: 'Hold left/right side or arrows to move. Springs launch you, brown ones break' } };
export const W = 400, H = 640, PW = 64;
const GAPS = { easy: [60, 115], normal: [70, 130], hard: [80, 145] };
export function init(seed, diff = 'normal') {
  const st = { rng: seed >>> 0, diff, x: 200, y: 560, vx: 0, vy: -11, cam: 0, top: 600, maxH: 0, coins: 0, score: 0, levels: 0, over: false, plats: [], items: [], f: 0, hit: 0 };
  st.plats.push({ x: 168, y: 600, t: 0, vx: 0, b: false });
  gen(st); return st;
}
function gen(st) {
  const [g0, g1] = GAPS[st.diff] ?? GAPS.normal;
  while (st.top > st.cam - 200) {
    const h = -st.top, k = Math.min(1, h / 12000);
    st.top -= g0 + rnd(st) * (g1 - g0) * (0.6 + k * 0.6);
    const r = rnd(st), t = r < 0.08 + k * 0.1 ? 1 : r < 0.18 + k * 0.15 ? 2 : r < 0.24 + k * 0.05 ? 3 : 0;  // 1 متحركة · 2 تنكسر · 3 نابض
    const x = rnd(st) * (W - PW);
    st.plats.push({ x, y: st.top, t, vx: t === 1 ? (rnd(st) < 0.5 ? -1 : 1) * (1 + k * 1.5) : 0, b: false });
    if (t === 2) { st.top -= 30; const x2 = rnd(st) * (W - PW); st.plats.push({ x: x2, y: st.top, t: 0, vx: 0, b: false }); }   // منصة آمنة بعد المكسورة
    if (rnd(st) < 0.18) st.items.push({ x: x + PW / 2, y: st.top - 30, got: false });
  }
  st.plats = st.plats.filter(p => p.y < st.cam + H + 60); st.items = st.items.filter(i => i.y < st.cam + H + 60 && !i.got);
}
export function step(st, inp) {
  if (st.over) return;
  st.f++;
  const dir = (inp & 1 ? -1 : 0) + (inp & 2 ? 1 : 0);
  st.vx = st.vx * 0.82 + dir * 1.25; if (st.vx > 7) st.vx = 7; if (st.vx < -7) st.vx = -7;
  st.x += st.vx; if (st.x < -15) st.x += W + 30; if (st.x > W + 15) st.x -= W + 30;
  st.vy = Math.min(14, st.vy + 0.36);
  const prev = st.y; st.y += st.vy;
  for (const p of st.plats) {
    if (p.t === 1) { p.x += p.vx; if (p.x < 0 || p.x > W - PW) p.vx = -p.vx; }
    if (p.t === 2 && p.b) p.y += 6;
  }
  if (st.vy > 0) for (const p of st.plats) {
    if (p.b) continue;
    if (prev + 18 <= p.y && st.y + 18 >= p.y && st.x + 14 > p.x && st.x - 14 < p.x + PW) {
      if (p.t === 2) { p.b = true; continue; }
      st.y = p.y - 18; st.vy = p.t === 3 ? -18 : -11.2; st.hit = st.f; break;
    }
  }
  for (const it of st.items) if (!it.got && Math.abs(it.x - st.x) < 24 && Math.abs(it.y - st.y) < 28) { it.got = true; st.coins++; }
  if (st.y < st.cam + 260) st.cam = st.y - 260;
  st.maxH = Math.max(st.maxH, Math.floor((600 - st.y) / 10));
  st.score = st.maxH + st.coins * 25; st.levels = Math.floor(st.maxH / 500);
  gen(st);
  if (st.y > st.cam + H + 30) st.over = true;
}
