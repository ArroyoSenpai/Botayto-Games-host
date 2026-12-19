// حقيقتان وكذبة — كل لاعب يكتب 3 جمل ويحدد الكذبة سراً، ثم يخمن الباقون.
import { base, active, go, allIn, finishByPoints, pointsResult, cleanText } from './framework/social.js';
import { shuffle } from './util.js';
const WRITE_S = 120, GUESS_S = 30, REVEAL_S = 7;

function nextSubject(st, now) {
  st.si++;
  while (st.si < st.queue.length && (st.left.includes(st.queue[st.si]) || !st.sets[st.queue[st.si]])) st.si++;
  if (st.si >= st.queue.length) return finishByPoints(st);
  st.guesses = {};
  go(st, 'guess', now, GUESS_S);
}
function reveal(st, now) {
  const subj = st.queue[st.si], set = st.sets[subj];
  st.gained = {};
  for (const [g, i] of Object.entries(st.guesses)) {
    if (i === set.lie) { st.points[g] += 2; st.gained[g] = 2; } else { st.points[subj] += 1; st.gained[subj] = (st.gained[subj] ?? 0) + 1; }
  }
  go(st, 'reveal', now, REVEAL_S);
}
const guessers = (st) => active(st).filter(p => p !== st.queue[st.si]);

export default {
  minPlayers: 3, maxPlayers: 10, rematch: 'host', options: {},
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), sets: {}, queue: shuffle(players), si: -1, guesses: {}, gained: {} };
    go(st, 'write', now, WRITE_S); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    if (p?.type === 'write' && st.phase === 'write') {
      const items = (Array.isArray(p.items) ? p.items : []).slice(0, 3).map(x => cleanText(x, 100));
      const lie = Number(p.lie);
      if (items.length !== 3 || items.some(x => x.length < 2) || ![0, 1, 2].includes(lie)) return { error: 'bad_choice' };
      // نخلط الترتيب على الخادم حتى لا يكون مكان الكذبة نمطاً معروفاً
      const order = shuffle([0, 1, 2]);
      st.sets[userId] = { items: order.map(i => items[i]), lie: order.indexOf(lie) };
      if (allIn(st, st.sets)) nextSubject(st, now);
      return { ok: true };
    }
    if (p?.type === 'guess' && st.phase === 'guess') {
      if (userId === st.queue[st.si]) return { error: 'not_allowed' };
      const i = Number(p.index);
      if (![0, 1, 2].includes(i)) return { error: 'bad_choice' };
      if (userId in st.guesses) return { error: 'already_voted' };
      st.guesses[userId] = i;
      if (allIn(st, st.guesses, guessers(st))) reveal(st, now);
      return { ok: true };
    }
    return { error: 'not_now' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'write') { if (Object.keys(st.sets).length < 2) { finishByPoints(st, 'abandoned'); return true; } nextSubject(st, now); }
    else if (st.phase === 'guess') reveal(st, now);
    else if (st.phase === 'reveal') nextSubject(st, now);
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    if (active(st).length < 2) { finishByPoints(st, 'abandoned'); return true; }
    if (st.phase === 'write' && allIn(st, st.sets)) nextSubject(st, now);
    else if (st.phase === 'guess' && st.queue[st.si] === userId) nextSubject(st, now);
    else if (st.phase === 'guess' && allIn(st, st.guesses, guessers(st))) reveal(st, now);
    return true;
  },
  // الكذبة لا تُرسل لأحد غير صاحبها قبل الكشف
  view(st, userId) {
    const subj = st.si >= 0 ? st.queue[st.si] : null, set = subj ? st.sets[subj] : null;
    const reveal = st.phase === 'reveal';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      written: Object.keys(st.sets), mineWritten: !!(userId && st.sets[userId]), subject: subj, step: st.si + 1, steps: st.queue.filter(q => st.sets[q]).length,
      items: set?.items ?? null, guessed: Object.keys(st.guesses), myGuess: userId ? st.guesses[userId] ?? null : null,
      lie: set && (reveal || subj === userId) ? set.lie : null,
      ...(reveal ? { guesses: st.guesses, gained: st.gained } : {}),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
