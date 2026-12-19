// لعبة المواقف — الكل يكتب رده على نفس الموقف، ثم تصويت على الردود بدون أسماء.
import { base, active, go, allIn, finishByPoints, pointsResult, cleanText } from './framework/social.js';
import { shuffle } from './util.js';
import { SITUATIONS } from './data/group2.js';
const WRITE_S = 60, VOTE_S = 30, REVEAL_S = 8;

function startRound(st, now) {
  st.index++;
  const left = SITUATIONS.map((_, i) => i).filter(i => !st.used.includes(i));
  const pi = shuffle(left.length ? left : SITUATIONS.map((_, i) => i))[0];
  st.used.push(pi);
  st.prompt = SITUATIONS[pi]; st.answers = {}; st.votes = {}; st.order = [];
  go(st, 'write', now, WRITE_S);
}
function toVote(st, now) {
  st.order = shuffle(Object.keys(st.answers));
  if (st.order.length < 2) return toReveal(st, now);
  go(st, 'vote', now, VOTE_S);
}
function toReveal(st, now) {
  const counts = {};
  for (const t of Object.values(st.votes)) counts[t] = (counts[t] ?? 0) + 1;
  const voters = Object.keys(st.votes).length;
  st.gained = {};
  for (const [a, n] of Object.entries(counts)) {
    const g = n * 2 + (n === voters && voters >= 2 ? 3 : 0); // إجماع = مكافأة
    st.points[a] = (st.points[a] ?? 0) + g; st.gained[a] = g;
  }
  st.counts = counts;
  go(st, 'reveal', now, REVEAL_S);
}

export default {
  minPlayers: 3, maxPlayers: 12, rematch: 'host',
  options: { rounds: { values: [3, 5, 8], default: 5 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), index: 0, total: options.rounds ?? 5, used: [], prompt: null, answers: {}, votes: {}, order: [], counts: {}, gained: {} };
    startRound(st, now); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    if (p?.type === 'answer' && st.phase === 'write') {
      const text = cleanText(p.text, 140);
      if (text.length < 1) return { error: 'bad_choice' };
      st.answers[userId] = text;
      if (allIn(st, st.answers)) toVote(st, now);
      return { ok: true };
    }
    if (p?.type === 'vote' && st.phase === 'vote') {
      const i = Number(p.index), author = st.order[i];
      if (!author) return { error: 'bad_choice' };
      if (author === userId) return { error: 'bad_target' };
      st.votes[userId] = author;
      const voters = active(st).filter(x => st.order.some(a => a !== x)); // كل من يستطيع التصويت
      if (allIn(st, st.votes, voters)) toReveal(st, now);
      return { ok: true };
    }
    return { error: 'not_now' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'write') toVote(st, now);
    else if (st.phase === 'vote') toReveal(st, now);
    else if (st.phase === 'reveal') { if (st.index >= st.total) finishByPoints(st); else startRound(st, now); }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId); delete st.votes[userId];
    if (active(st).length < 2) { finishByPoints(st, 'abandoned'); return true; }
    if (st.phase === 'write' && allIn(st, st.answers)) toVote(st, now);
    return true;
  },
  // التصويت مجهول: الردود بدون أصحابها حتى الكشف
  view(st, userId) {
    const reveal = st.phase === 'reveal' || st.phase === 'finished';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, index: st.index, total: st.total, prompt: st.prompt, players: st.players, left: st.left,
      points: st.points, winners: st.winners, reason: st.reason, written: Object.keys(st.answers), voted: Object.keys(st.votes),
      myAnswer: userId ? st.answers[userId] ?? null : null, myVote: userId && st.votes[userId] ? st.order.indexOf(st.votes[userId]) : null,
      cards: st.phase === 'write' ? [] : st.order.map(a => ({ text: st.answers[a], mine: a === userId, ...(reveal ? { by: a, votes: st.counts[a] ?? 0, gained: st.gained[a] ?? 0 } : {}) })),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
