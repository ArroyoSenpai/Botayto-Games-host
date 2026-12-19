// تحدي الوقت — أوقف العداد عند الرقم المطلوب بالضبط. العداد يختفي بعد ثانيتين. التوقيت يُقاس على الخادم.
import { createRoundsGame } from './framework/rounds.js';
import { rand, secs } from './util.js';
const VISIBLE_S = 2;
export default createRoundsGame({
  minPlayers: 1, maxPlayers: 16, roundsValues: [3, 5, 8], defaultRounds: 5, revealS: 5, introS: 3,
  makeRound: () => { const target = 3000 + rand(5) * 1000 + rand(10) * 100; return { target, durationS: target / 1000 + 4, times: {} }; },
  answer: (st, r, userId, p, now) => {
    if (p.text !== 'stop') return { error: 'bad_action' };
    const scale = secs(1) / 1000; // في الاختبارات: الوقت مضغوط
    const elapsed = (now - r.startedAt) / scale;
    const err = Math.abs(elapsed - r.target);
    r.times[userId] = Math.round(elapsed);
    return { correct: true, score: Math.max(0, 25 - Math.round(err / 40)) };
  },
  view: (st, r, userId, { reveal }) => ({ target: r.target, startedAt: r.startedAt, visibleMs: secs(VISIBLE_S), scale: secs(1) / 1000, mine: r.times[userId] ?? null, ...(reveal ? { times: r.times } : {}) }),
  reveal: (r) => ({ target: r.target, times: r.times }),
});
