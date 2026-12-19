// خمّن الرقم — كل لاعب يخمن عدة مرات ويتلقى "أكبر/أصغر" لنفسه فقط. نقاط أكثر للأسرع وللمحاولات الأقل.
import { createRoundsGame } from './framework/rounds.js';
import { rand, secs } from './util.js';
const COOLDOWN = () => secs(0.6);
export default createRoundsGame({
  minPlayers: 1, maxPlayers: 16, roundsValues: [3, 5, 8], defaultRounds: 5, durationS: 45,
  options: { max: { values: [100, 500, 1000], default: 100 } },
  makeRound: ({ st }) => ({ secret: 1 + rand(st.options.max ?? 100), max: st.options.max ?? 100, last: {}, ranges: {} }),
  answer(st, r, userId, p, now) {
    const n = Number(p.text);
    if (!Number.isInteger(n) || n < 1 || n > r.max) return { error: 'bad_choice' };
    if (now - (r.last[userId] ?? 0) < COOLDOWN()) return { error: 'rate_limited' };
    r.last[userId] = now;
    const rg = (r.ranges[userId] ??= [1, r.max]);
    if (n === r.secret) {
      const tries = (r.answers[userId]?.attempts ?? 0) + 1;
      return { correct: true, score: 8 + Math.max(0, 12 - tries * 2) + Math.round(6 * Math.max(0, r.deadline - now) / (r.deadline - r.startedAt)) };
    }
    if (n < r.secret) rg[0] = Math.max(rg[0], n + 1); else rg[1] = Math.min(rg[1], n - 1);
    return { correct: false, note: { guess: n, dir: n < r.secret ? 'higher' : 'lower', range: [...rg] } };
  },
  view: (st, r, userId, { reveal }) => ({ max: r.max, myRange: r.ranges[userId] ?? [1, r.max], ...(reveal ? { secret: r.secret } : {}) }),
  reveal: (r) => ({ secret: r.secret }),
});
