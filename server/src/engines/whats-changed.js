// وش اللي تغيّر؟ — احفظ الشبكة، ثم تتغير خانة واحدة. الإجابة مرفوضة قبل انتهاء مرحلة الحفظ.
import { createRoundsGame } from './framework/rounds.js';
import { OBJECTS } from './data/group1.js';
import { shuffle, rand, secs } from './util.js';
export default createRoundsGame({
  minPlayers: 1, maxPlayers: 16, roundsValues: [4, 6, 8], defaultRounds: 6, durationS: 20, revealS: 4,
  makeRound: ({ index, now }) => {
    const n = Math.min(16, 6 + index * 2);
    const pick = shuffle(OBJECTS).slice(0, n + 1);
    const before = pick.slice(0, n).map(o => o.e);
    const changed = rand(n);
    const after = [...before]; after[changed] = pick[n].e;
    return { before, after, changed, showUntil: now + secs(Math.max(3, 6 - index * 0.4)), durationS: 20 };
  },
  roundTick: (st, r, now) => { if (!r.flipped && now >= r.showUntil) { r.flipped = true; return true; } return false; },
  answer: (st, r, userId, p, now) => {
    if (now < r.showUntil) return { error: 'not_now' };
    const i = Number(p.text);
    if (!Number.isInteger(i) || i < 0 || i >= r.after.length) return { error: 'bad_choice' };
    return i === r.changed ? { correct: true } : { correct: false, final: true, note: i };
  },
  // أثناء الحفظ: الشبكة الأصلية فقط. بعده: الشبكة الجديدة فقط (لا تُرسل الأصلية مجدداً)
  view: (st, r, userId, { reveal }) => {
    const memorize = !r.flipped && !reveal;
    return { memorize, showUntil: r.showUntil, grid: memorize ? r.before : r.after, ...(reveal ? { before: r.before, changed: r.changed } : {}) };
  },
  reveal: (r) => ({ changed: r.changed, before: r.before[r.changed], after: r.after[r.changed] }),
});
