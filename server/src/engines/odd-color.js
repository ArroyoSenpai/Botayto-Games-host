// اللون المختلف — شبكة ألوان ومربع واحد مختلف قليلاً. تزداد الصعوبة كل جولة. ضغطة واحدة فقط.
import { createRoundsGame } from './framework/rounds.js';
import { rand } from './util.js';
export default createRoundsGame({
  minPlayers: 1, maxPlayers: 16, roundsValues: [5, 8, 12], defaultRounds: 8, durationS: 12, revealS: 3,
  makeRound: ({ st, index }) => {
    const size = Math.min(7, 3 + Math.floor((index - 1) / 2));
    const h = rand(360), s = 55 + rand(30), l = 45 + rand(15);
    const delta = Math.max(4, 22 - index * 2);
    const odd = rand(size * size);
    return { size, odd, base: `hsl(${h} ${s}% ${l}%)`, diff: `hsl(${h} ${s}% ${l + (Math.random() < 0.5 ? -delta : delta)}%)`, durationS: 12 };
  },
  answer: (st, r, userId, p) => {
    const i = Number(p.text);
    if (!Number.isInteger(i) || i < 0 || i >= r.size * r.size) return { error: 'bad_choice' };
    return i === r.odd ? { correct: true } : { correct: false, final: true, note: i };
  },
  view: (st, r, userId, { reveal }) => ({ size: r.size, colors: Array.from({ length: r.size * r.size }, (_, i) => (i === r.odd ? r.diff : r.base)), ...(reveal ? { odd: r.odd } : {}) }),
  reveal: (r) => ({ odd: r.odd }),
});
