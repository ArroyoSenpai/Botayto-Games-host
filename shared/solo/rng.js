// مولد عشوائي حتمي (mulberry32) — نفس النتائج في المتصفح والخادم من نفس البذرة.
// الحالة رقم صحيح داخل st.rng حتى يمكن إعادة تشغيل اللعبة بالكامل على الخادم للتحقق من النتيجة.
// قاعدة الحتمية في كل الألعاب: فقط + − × ÷ و floor/abs/min/max/sqrt — بدون sin/cos/الوقت/Math.random.
export function rnd(st) {
  let t = (st.rng = (st.rng + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const ri = (st, n) => Math.floor(rnd(st) * n);
export function shuffleIn(st, a) { for (let i = a.length - 1; i > 0; i--) { const j = ri(st, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// تجزئة حتمية لبذرة فرعية (مثل صفوف Road Cross أو مستويات Water Sort)
export function hash32(...xs) { let h = 2166136261 >>> 0; for (const x of xs) { h ^= x >>> 0; h = Math.imul(h, 16777619) >>> 0; h ^= h >>> 13; } return h >>> 0; }
export const sub = (seed, ...xs) => ({ rng: hash32(seed, ...xs) });
