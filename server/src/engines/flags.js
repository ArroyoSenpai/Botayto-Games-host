// أعلام وعواصم — اختيار من 4. إجابة واحدة لكل لاعب، والأسرع يأخذ نقاطاً أكثر.
import { createRoundsGame, fresh } from './framework/rounds.js';
import { COUNTRIES } from './data/group1.js';
import { shuffle } from './util.js';
export default createRoundsGame({
  minPlayers: 1, maxPlayers: 16, durationS: 15, revealS: 3,
  options: { mode: { values: ['flags', 'capitals', 'mixed'], default: 'flags', labels: { flags: { ar: '🏳️ الأعلام', en: '🏳️ Flags' }, capitals: { ar: '🏛️ العواصم', en: '🏛️ Capitals' }, mixed: { ar: '🔀 مختلط', en: '🔀 Mixed' } } } },
  makeRound: ({ st }) => {
    const c = fresh(st, COUNTRIES, (x) => x.code);
    const mode = st.options.mode === 'mixed' ? (Math.random() < 0.5 ? 'flags' : 'capitals') : (st.options.mode ?? 'flags');
    const others = shuffle(COUNTRIES.filter(x => x.code !== c.code)).slice(0, 3);
    const opts = shuffle([c, ...others]);
    return { mode, code: c.code, answer: opts.indexOf(c),
      choices: opts.map(o => (mode === 'flags' ? o.name : o.capital)), country: c };
  },
  answer: (st, r, userId, p) => {
    const i = Number(p.text);
    if (!Number.isInteger(i) || i < 0 || i > 3) return { error: 'bad_choice' };
    return i === r.answer ? { correct: true } : { correct: false, final: true, note: i };
  },
  // في وضع الأعلام: صورة العلم ظاهرة (هي السؤال)، الإجابة الصحيحة لا تُرسل إلا عند الكشف
  view: (st, r, userId, { reveal }) => ({ mode: r.mode, flag: r.mode === 'flags' ? r.code : null, country: r.mode === 'capitals' ? r.country.name : null, choices: r.choices, ...(reveal ? { answer: r.answer } : {}) }),
  reveal: (r) => ({ answer: r.answer, country: r.country.name, capital: r.country.capital, code: r.code }),
});
