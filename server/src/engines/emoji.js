// حرب الإيموجيات — خمّن الكلمة من الإيموجي. محاولات غير محدودة، الأسرع يكسب أكثر.
// «العكس»: أحياناً تظهر الإيموجيات معكوسة الاتجاه (مرآة) — عشوائياً، ولا جولتين معكوستين متتاليتين، ولا تكون كل الجولات معكوسة.
import { createRoundsGame, fresh, norm } from './framework/rounds.js';
import { EMOJI_PUZZLES } from './data/group1.js';
export const FLIP_OPT = { flip: { values: ['sometimes', 'often', 'off'], default: 'sometimes', labels: { sometimes: { ar: 'عكس أحياناً', en: 'Flip sometimes' }, often: { ar: 'عكس كثيراً', en: 'Flip often' }, off: { ar: 'بدون عكس', en: 'No flip' } } } };
const FLIP_CHANCE = { off: 0, sometimes: 0.3, often: 0.5 };
export function decideFlip(st) {
  const f = !st.lastFlip && (st.total ?? 2) > 1 && Math.random() < (FLIP_CHANCE[st.options?.flip ?? 'sometimes'] ?? 0);
  st.lastFlip = f; return f;
}
export default createRoundsGame({
  minPlayers: 1, maxPlayers: 16, durationS: 30, options: FLIP_OPT,
  makeRound: ({ st }) => { const z = fresh(st, EMOJI_PUZZLES, (x) => x.emoji); return { z, hintAt: 0.5, flip: decideFlip(st) }; },
  answer: (st, r, userId, p) => (r.z.accept.some(a => norm(a) === norm(p.text)) ? { correct: true } : { correct: false, note: 'wrong' }),
  view: (st, r, userId, { reveal }) => {
    // تلميح: عدد الحروف بعد منتصف الوقت (العلم hinted يضعه roundTick)
    return { emoji: r.z.emoji, flip: !!r.flip, hint: r.hinted || reveal ? { ar: [...r.z.answer.ar].map(c => (c === ' ' ? ' ' : '•')).join(''), en: [...r.z.answer.en].map(c => (c === ' ' ? ' ' : '•')).join('') } : null, ...(reveal ? { answer: r.z.answer } : {}) };
  },
  roundTick: (st, r, now) => { if (!r.hinted && now > r.startedAt + (r.deadline - r.startedAt) * r.hintAt) { r.hinted = true; return true; } return false; },
  // في الكشف تظهر بالاتجاه الطبيعي
  reveal: (r) => ({ answer: r.z.answer, emoji: r.z.emoji, wasFlipped: !!r.flip }),
});
