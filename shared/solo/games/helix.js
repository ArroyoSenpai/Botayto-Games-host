// البرج الحلزوني (Helix Style) — أدِر البرج لتسقط الكرة عبر الفتحات وتجنّب المناطق الحمراء.
// المدخل = سرعة الدوران بالدرجات لهذا الإطار (عدد صحيح بين −40 و 40)
import { ri, hash32 } from '../rng.js';
export const meta = { id: 'solo-helix', cat: 'arcade', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#14b8a6', maxFrames: 60 * 60 * 20,
  name: { ar: 'البرج الحلزوني', en: 'Helix Drop' }, desc: { ar: 'أدِر البرج وأسقط الكرة عبر الفتحات حتى القاع', en: 'Spin the tower and drop the ball through the gaps' },
  how: { ar: 'اسحب يمين/يسار أو استخدم الأسهم لتدوير البرج. تجنّب الأحمر — 3 فتحات متتالية تحطّم أي حلقة', en: 'Drag or use the arrows to spin. Avoid red — 3 gaps in a row smash any ring' } };
export const GAP_Y = 110, SEGS = 12;
const DANGER = { easy: 0.1, normal: 0.17, hard: 0.25 };
export function ringsFor(st, level) {
  const r = { rng: hash32(st.seed, level) }, n = 10 + level * 2, rings = [];
  for (let k = 0; k < n; k++) {
    const segs = Array(SEGS).fill(0);
    const g = ri(r, SEGS), gl = 2 + ri(r, 2) - (level > 4 ? 1 : 0);
    for (let j = 0; j < Math.max(1, gl); j++) segs[(g + j) % SEGS] = 1;
    const dz = Math.min(0.45, (DANGER[st.diff] ?? 0.17) + level * 0.02);
    // أول حلقتين بدون أحمر حتى لا يخسر اللاعب قبل أن يبدأ
    for (let j = 0; j < SEGS; j++) if (!segs[j] && k > 1 && ri(r, 1000) / 1000 < dz) segs[j] = 2;
    rings.push(segs);
  }
  return rings;
}
export function init(seed, diff = 'normal') {
  const st = { seed: seed >>> 0, diff, a: 0, y: 0, vy: 0, ring: 0, combo: 0, score: 0, level: 0, levels: 0, over: false, rings: [], broken: [], f: 0, bounce: 0 };
  st.rings = ringsFor(st, 0); return st;
}
/** المقطع تحت الكرة (الكرة ثابتة أمام الكاميرا عند الزاوية 0) */
export const segUnder = (st) => Math.floor((((-st.a) % 360) + 360) % 360 / (360 / SEGS)) % SEGS;
export function step(st, inp) {
  if (st.over) return;
  st.f++;
  const d = Math.max(-40, Math.min(40, inp | 0));
  st.a = (((st.a + d) % 360) + 360) % 360;
  st.vy = Math.min(9, st.vy + 0.45);
  const prev = st.y; st.y += st.vy;
  const ringY = (st.ring + 1) * GAP_Y;
  if (prev < ringY && st.y >= ringY) {
    if (st.ring >= st.rings.length - 1) {             // القاع: مرحلة مكتملة
      st.levels++; st.level++; st.score += 20 + st.level * 5; st.rings = ringsFor(st, st.level); st.ring = 0; st.y = 0; st.vy = -6; st.combo = 0; st.broken = [];
      return;
    }
    const seg = st.rings[st.ring + 1][segUnder(st)];
    if (seg === 1) { st.ring++; st.combo++; st.score += st.combo; }
    else if (st.combo >= 3) { st.ring++; st.broken.push(st.ring); st.score += st.combo * 2; st.combo = 0; }     // تحطيم
    else if (seg === 2) { st.over = true; }
    else { st.y = ringY; st.vy = -8.6; st.combo = 0; st.bounce = st.f; }
  }
}
