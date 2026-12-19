// البحث عن الشيء المفقود — مشهد مزدحم وشيء واحد مطلوب. 3 محاولات خاطئة كحد أقصى.
import { createRoundsGame } from './framework/rounds.js';
import { OBJECTS } from './data/group1.js';
import { shuffle, rand } from './util.js';
const MAX_MISSES = 3;
export default createRoundsGame({
  minPlayers: 1, maxPlayers: 16, roundsValues: [4, 6, 8], defaultRounds: 6, durationS: 25, revealS: 3,
  makeRound: ({ index }) => {
    const n = Math.min(60, 24 + index * 5);
    const pool = shuffle(OBJECTS);
    const target = pool[0];
    const decoys = pool.slice(1);
    // كل عنصر بموقع ودوران وحجم عشوائي (المواقع على الخادم ليُتحقق من الضغطة بالمعرّف)
    const items = Array.from({ length: n }, (_, i) => ({ id: i, e: decoys[i % decoys.length].e, x: 4 + rand(88), y: 4 + rand(86), r: rand(60) - 30, s: 80 + rand(60) }));
    const at = rand(n); items[at] = { ...items[at], e: target.e };
    // لا شيء يغطي الهدف: أبعد العناصر القريبة منه
    const T = items[at];
    for (const it of items) if (it !== T) for (let k = 0; k < 20 && Math.hypot(it.x - T.x, (it.y - T.y) * 0.6) < 9; k++) { it.x = 4 + rand(88); it.y = 4 + rand(86); }
    return { target, items: shuffle(items), targetId: at };
  },
  answer: (st, r, userId, p) => {
    const id = Number(p.text);
    if (!r.items.some(it => it.id === id)) return { error: 'bad_choice' };
    if (id === r.targetId) return { correct: true };
    const misses = (r.answers[userId]?.attempts ?? 0) + 1;
    return { correct: false, final: misses >= MAX_MISSES, note: { misses, left: MAX_MISSES - misses } };
  },
  view: (st, r, userId, { reveal }) => ({ target: r.target, items: r.items, ...(reveal ? { targetId: r.targetId } : {}) }),
  reveal: (r) => ({ targetId: r.targetId, target: r.target }),
});
