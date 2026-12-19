// أسرع كاتب — الجميع يكتب نفس النص. التقدم المباشر والأخطاء يُتحقق منها على الخادم، وسرعة مستحيلة تُرفض.
// المستويات: سهل (كلمات قصيرة جداً) · متوسط (كلمات قصيرة) · صعب (جمل كاملة)
import { createRoundsGame, fresh } from './framework/rounds.js';
import { SENTENCES, TYPING_WORDS } from './data/group1.js';
import { LANG_OPT } from './group1-common.js';
import { shuffle } from './util.js';
const MAX_WPM = 220; // أسرع من هذا = غش (لصق/سكربت)
const wpm = (chars, ms) => (chars / 5) / Math.max(ms / 60000, 1e-6);
const LEVELS = { easy: 5, medium: 7 }; // عدد الكلمات
export const LEVEL_OPT = { level: { values: ['easy', 'medium', 'hard'], default: 'easy', labels: { easy: { ar: 'سهل — كلمات قصيرة', en: 'Easy — short words' }, medium: { ar: 'متوسط', en: 'Medium' }, hard: { ar: 'صعب — جمل كاملة', en: 'Hard — full sentences' } } } };

export function makeText(st) {
  const lang = st.options.lang ?? 'ar', level = st.options.level ?? 'easy';
  if (level === 'hard') return fresh(st, SENTENCES[lang]);
  const pool = level === 'easy' ? TYPING_WORDS[lang].easy : [...TYPING_WORDS[lang].easy, ...TYPING_WORDS[lang].medium];
  // بدون تكرار كلمة داخل النص الواحد
  return shuffle(pool).slice(0, LEVELS[level]).join(' ');
}
// الدقة = الحروف الصحيحة ÷ (الصحيحة + الأخطاء)
export const accuracy = (len, errors) => Math.round(100 * len / Math.max(1, len + errors));

export default createRoundsGame({
  minPlayers: 1, maxPlayers: 12, roundsValues: [1, 3, 5], defaultRounds: 3, durationS: 60, revealS: 6, options: { ...LANG_OPT, ...LEVEL_OPT },
  makeRound: ({ st }) => {
    const text = makeText(st);
    return { text, progress: {}, errors: {}, errAt: {}, durationS: Math.max(20, Math.ceil(text.length / 2.2)) };
  },
  extraAction(st, r, userId, p, now) {
    if (p.type !== 'progress') return null;
    const typed = String(p.text ?? '').slice(0, r.text.length + 5);
    // التقدم = أطول بداية صحيحة
    let n = 0; while (n < typed.length && typed[n] === r.text[n]) n++;
    if (n > 3 && wpm(n, now - r.startedAt) > MAX_WPM) return { error: 'not_allowed' };
    r.progress[userId] = Math.max(r.progress[userId] ?? 0, n);
    // خطأ جديد: حرف غلط بعد آخر موضع صحيح (يُحسب مرة لكل موضع) + عدّاد العميل (الأكبر منهما)
    if (typed.length > n && r.errAt[userId] !== n) { r.errAt[userId] = n; r.errors[userId] = (r.errors[userId] ?? 0) + 1; }
    const reported = Number.isInteger(p.errors) ? Math.min(Math.max(p.errors, 0), 500) : 0;
    if (reported > (r.errors[userId] ?? 0)) r.errors[userId] = reported;
    return { ok: true };
  },
  answer(st, r, userId, p, now) {
    const typed = String(p.text ?? '').replace(/\s+/g, ' ').trim();
    if (typed !== r.text) return { correct: false, note: 'mismatch' };
    const ms = now - r.startedAt, speed = wpm(r.text.length, ms);
    if (speed > MAX_WPM) return { error: 'not_allowed' };
    r.progress[userId] = r.text.length;
    const acc = accuracy(r.text.length, r.errors[userId] ?? 0);
    (r.speeds ??= {})[userId] = Math.round(speed);
    (r.acc ??= {})[userId] = acc;
    return { correct: true, score: Math.round((10 + speed / 4) * acc / 100) + (Object.keys(r.speeds).length === 1 ? 5 : 0) };
  },
  view: (st, r) => ({ text: r.text, level: st.options.level ?? 'easy', progress: Object.fromEntries(Object.entries(r.progress).map(([id, n]) => [id, n / r.text.length])), speeds: r.speeds ?? {}, acc: r.acc ?? {} }),
  reveal: (r) => ({ text: r.text, speeds: r.speeds ?? {}, acc: r.acc ?? {} }),
});
