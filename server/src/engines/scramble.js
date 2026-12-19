// فك الحروف المبعثرة — الكلمة لا تُرسل للعميل أبداً قبل الكشف، فقط الحروف المخلوطة
import { createRoundsGame, fresh, norm } from './framework/rounds.js';
import { SCRAMBLE } from './data/group1.js';
import { LANG_OPT, shuffleStr } from './group1-common.js';
export default createRoundsGame({
  minPlayers: 1, maxPlayers: 16, durationS: 30, options: LANG_OPT,
  makeRound: ({ st }) => { const word = fresh(st, SCRAMBLE[st.options.lang ?? 'ar']); return { word, mixed: shuffleStr(word) }; },
  answer: (st, r, userId, p) => (norm(p.text) === norm(r.word) ? { correct: true } : { correct: false, note: 'wrong' }),
  view: (st, r, userId, { reveal }) => ({ mixed: r.mixed, length: [...r.word].length, ...(reveal ? { word: r.word } : {}) }),
  reveal: (r) => ({ word: r.word }),
});
