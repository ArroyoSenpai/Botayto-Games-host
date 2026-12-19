// عبور الطريق (Crossy Style) — اقفز للأمام عبر الطرق والأنهار. المدخل (عند الضغط): 4 أمام · 8 خلف · 1 يسار · 2 يمين
// حركة السيارات والجذوع محسوبة من رقم الإطار مباشرة (بدون حالة) — حتمية تماماً على الخادم والمتصفح.
import { hash32 } from '../rng.js';
export const meta = { id: 'solo-cross', cat: 'runner', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#84cc16', maxFrames: 60 * 60 * 15,
  name: { ar: 'عبور الطريق', en: 'Road Cross' }, desc: { ar: 'اعبر الطرق والأنهار وتفادَ السيارات — كم تقدر توصل؟', en: 'Cross roads and rivers, dodge cars — how far can you go?' },
  how: { ar: 'اضغط للأمام أو اسحب للاتجاهات (أو الأسهم). قف على الجذوع في النهر ولا تتأخر!', en: 'Tap to hop forward or swipe (or arrows). Ride logs on rivers and don\'t dawdle!' } };
export const COLS = 9, SPAN = COLS + 6;
const K = { easy: 0.75, normal: 1, hard: 1.3 };
export function row(st, r) {
  if (st.rows[r]) return st.rows[r];
  const h = hash32(st.seed, r), k = Math.min(1.6, (K[st.diff] ?? 1) + r / 120);
  const T = ['g', 'road', 'road', 'river', 'road', 'g', 'river'];
  let t = r < 2 ? 'g' : T[h % 7];
  // لا يعتمد على صفوف محفوظة (حتى تبقى النتيجة واحدة دائماً): نهران متتاليان أحياناً يصيران عشباً
  if (r > 2 && t === 'river' && T[hash32(st.seed, r - 1) % 7] === 'river' && h % 3 === 0) t = 'g';
  const dir = (h >> 4) & 1 ? 1 : -1, sp = (0.025 + ((h >> 6) % 50) / 1000) * k * dir;
  const o = { t, dir, sp, len: t === 'road' ? 1 + ((h >> 12) & 1) : 2 + ((h >> 12) % 2), gap: t === 'road' ? 3 + ((h >> 14) % 3) : 2 + ((h >> 14) % 2), off: (h >> 16) % SPAN, trees: [] };
  if (t === 'g' && r > 1) for (let c = 0; c < COLS; c++) if (((h >> (c + 2)) & 7) === 0 && c !== 4) o.trees.push(c);
  st.rows[r] = o; return o;
}
/** أجسام الصف (سيارات أو جذوع) كمقاطع [من, إلى] بوحدة الخانة */
export function things(o, f) {
  if (o.t === 'g') return [];
  const per = o.len + o.gap, out = [], base = ((o.off + o.sp * f) % per + per) % per;
  for (let x = base - per * 2; x < COLS + per; x += per) out.push([x, x + o.len]);
  return out;
}
export function init(seed, diff = 'normal') {
  return { seed: seed >>> 0, diff, rows: {}, x: 4, r: 0, fx: 4, best: 0, cam: 0, score: 0, levels: 0, over: false, pi: 0, f: 0, idle: 0, hop: 0, why: null };
}
export function step(st, inp) {
  if (st.over) return;
  st.f++; st.idle++;
  const press = inp & ~st.pi; st.pi = inp;
  let nx = st.x, nr = st.r;
  if (press & 4) nr++; else if (press & 8) nr--; else if (press & 1) nx--; else if (press & 2) nx++;
  if ((nx !== st.x || nr !== st.r) && nx >= 0 && nx < COLS && nr >= Math.max(0, st.cam - 1) && !row(st, nr).trees.includes(Math.round(nx))) {
    st.x = Math.round(nx); st.fx = st.x; st.r = nr; st.idle = 0; st.hop = st.f;
    if (st.r > st.best) { st.best = st.r; st.score = st.best; st.levels = Math.floor(st.best / 50); }
  }
  for (let r = st.r - 1; r <= st.r + 12; r++) if (r >= 0) row(st, r);
  const o = row(st, st.r), seg = things(o, st.f);
  if (o.t === 'road') { if (seg.some(([a, b]) => st.fx + 0.75 > a && st.fx + 0.25 < b)) { st.over = true; st.why = 'car'; } }
  else if (o.t === 'river') {
    const log = seg.find(([a, b]) => st.fx + 0.5 > a && st.fx + 0.5 < b);
    if (!log) { st.over = true; st.why = 'water'; } else { st.fx += o.sp; st.x = Math.round(st.fx); if (st.fx < -0.4 || st.fx > COLS - 0.6) { st.over = true; st.why = 'water'; } }
  } else st.fx = st.x;
  // الكاميرا تتقدم ببطء — التأخر كثيراً = خسارة
  if (st.f % 150 === 0) st.cam++;
  if (st.r < st.cam - 2 || st.idle > 60 * 12) { st.over = true; st.why = 'late'; }
  for (const k of Object.keys(st.rows)) if (Number(k) < st.r - 6) delete st.rows[k];
}
