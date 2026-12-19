// قفزة الإيقاع (Geometry Dash Style) — المكعب يركض تلقائياً، اقفز فوق الأشواك على الإيقاع.
// العوائق موضوعة على نبضات الموسيقى (كل 30 إطاراً = 120 BPM). المدخل: 4 = قفز (الضغط المستمر يقفز تلقائياً عند الهبوط)
import { ri, hash32 } from '../rng.js';
export const meta = { id: 'solo-dash', cat: 'runner', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#06b6d4', maxFrames: 60 * 60 * 20,
  name: { ar: 'قفزة الإيقاع', en: 'Rhythm Dash' }, desc: { ar: 'اقفز فوق الأشواك على الإيقاع وأكمل المراحل', en: 'Jump the spikes to the beat and clear the levels' },
  how: { ar: 'اضغط أو مسافة للقفز — العوائق على نبض الموسيقى. يمكنك الوقوف على الصناديق', en: 'Tap or Space to jump — obstacles sit on the beat. You can land on blocks' } };
export const GROUND = 440, PX = 110, PS = 30, BEAT = 30;
const SPD = { easy: 5.2, normal: 6, hard: 6.8 };
export function levelOf(st, L) {
  const r = { rng: hash32(st.seed, L) }, beats = 32 + L * 8, sp = st.base + L * 0.4, obs = [];
  let b = 6;
  while (b < beats - 2) {
    const x = 700 + b * BEAT * sp, p = ri(r, 10);
    if (p < 4) obs.push({ x, t: 's' });
    else if (p < 6) { obs.push({ x, t: 's' }); obs.push({ x: x + PS, t: 's' }); }
    else if (p < 8) obs.push({ x, t: 'b', h: 40 });
    else { obs.push({ x, t: 'b', h: 40 }); obs.push({ x: x + BEAT * sp, t: 's' }); b++; }
    b += 2 + ri(r, 2 + Math.max(0, 2 - Math.floor(L / 2)));
  }
  return { obs, end: 700 + beats * BEAT * sp, sp };
}
export function init(seed, diff = 'normal') {
  const st = { seed: seed >>> 0, diff, base: SPD[diff] ?? 6, level: 0, levels: 0, x: 0, y: GROUND - PS, vy: 0, ground: true, score: 0, prog: 0, over: false, f: 0, lf: 0, lv: null, att: 0 };
  st.lv = levelOf(st, 0); return st;
}
export function step(st, inp) {
  if (st.over) return;
  st.f++; st.lf++;
  st.x += st.lv.sp;
  if (inp & 4 && st.ground) { st.vy = -12.6; st.ground = false; }
  st.vy += 0.9; const prevY = st.y; st.y += st.vy;
  // الأرض والصناديق
  let floor = GROUND - PS;
  for (const o of st.lv.obs) {
    if (o.t !== 'b') continue;
    const ox = o.x - st.x + PX, top = GROUND - o.h;
    if (PX + PS > ox + 3 && PX < ox + PS - 3) {
      if (prevY + PS <= top + 2 && st.y + PS >= top) floor = Math.min(floor, top - PS);
      else if (st.y + PS > top + 6) { st.over = true; return; }        // اصطدام بجانب الصندوق
    }
  }
  if (st.y >= floor) { st.y = floor; st.vy = 0; st.ground = true; } else st.ground = false;
  for (const o of st.lv.obs) {
    if (o.t !== 's') continue;
    const ox = o.x - st.x + PX;
    if (PX + PS - 6 > ox + 8 && PX + 6 < ox + PS - 8 && st.y + PS > GROUND - PS + 12) { st.over = true; return; }
  }
  st.prog = Math.min(100, Math.floor((st.x / st.lv.end) * 100));
  st.score = st.levels * 100 + st.prog;
  if (st.x >= st.lv.end) { st.levels++; st.level++; st.score = st.levels * 100; st.lv = levelOf(st, st.level); st.x = 0; st.lf = 0; st.prog = 0; }
}
