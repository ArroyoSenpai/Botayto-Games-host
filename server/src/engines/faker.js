// المزوّر — الكل يجاوب على سؤال، والمزوّر جاله سؤال مختلف. اكشفوه من إجابته!
import { base, active, go, allIn, finishByPoints, pointsResult, cleanText } from './framework/social.js';
import { shuffle, pick, tally } from './util.js';
import { FAKER } from './data/group2.js';
const ANSWER_S = 40, DISCUSS_S = 45, VOTE_S = 30, RESULT_S = 8;

function startRound(st, now) {
  st.index++;
  const left = FAKER.map((_, i) => i).filter(i => !st.used.includes(i));
  const qi = shuffle(left.length ? left : FAKER.map((_, i) => i))[0];
  st.used.push(qi); st.q = FAKER[qi]; st.faker = pick(active(st));
  st.answers = {}; st.votes = {}; st.caught = null;
  go(st, 'answer', now, ANSWER_S);
}
function resolve(st, now) {
  const { top } = tally(st.votes);
  st.accused = top.length === 1 ? top[0] : null;
  st.caught = st.accused === st.faker;
  st.gained = {};
  if (st.caught) for (const [v, t] of Object.entries(st.votes)) { if (t === st.faker) { st.points[v] += 2; st.gained[v] = 2; } }
  else { st.points[st.faker] += 3; st.gained[st.faker] = 3; }
  go(st, 'result', now, RESULT_S);
}

export default {
  minPlayers: 3, maxPlayers: 12, rematch: 'host',
  options: { rounds: { values: [3, 5, 8], default: 5 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), index: 0, total: options.rounds ?? 5, used: [], q: null, faker: null, answers: {}, votes: {}, accused: null, caught: null, gained: {} };
    startRound(st, now); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    if (p?.type === 'answer' && st.phase === 'answer') {
      const t = cleanText(p.text, 60); if (!t) return { error: 'bad_choice' };
      st.answers[userId] = t;
      if (allIn(st, st.answers)) go(st, 'discuss', now, DISCUSS_S);
      return { ok: true };
    }
    if (p?.type === 'skip' && st.phase === 'discuss') { (st.skip ??= new Set()).add(userId); if (active(st).every(x => st.skip.has(x))) { st.skip = null; go(st, 'vote', now, VOTE_S); } return { ok: true }; }
    if (p?.type === 'vote' && st.phase === 'vote') {
      if (p.target === userId || !active(st).includes(p.target)) return { error: 'bad_target' };
      st.votes[userId] = p.target;
      if (allIn(st, st.votes)) resolve(st, now);
      return { ok: true };
    }
    return { error: 'not_now' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'answer') go(st, 'discuss', now, DISCUSS_S);
    else if (st.phase === 'discuss') { st.skip = null; go(st, 'vote', now, VOTE_S); }
    else if (st.phase === 'vote') resolve(st, now);
    else if (st.phase === 'result') { if (st.index >= st.total) finishByPoints(st); else startRound(st, now); }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId); delete st.votes[userId];
    if (active(st).length < 3) { finishByPoints(st, 'abandoned'); return true; }
    if (userId === st.faker && st.phase !== 'result') { if (st.index >= st.total) finishByPoints(st); else startRound(st, now); return true; }
    if (st.phase === 'answer' && allIn(st, st.answers)) go(st, 'discuss', now, DISCUSS_S);
    if (st.phase === 'vote' && allIn(st, st.votes)) resolve(st, now);
    return true;
  },
  // المزوّر يرى سؤاله المختلف فقط، ولا أحد يعرف من هو حتى النتيجة. الإجابات مخفية حتى يجاوب الجميع.
  view(st, userId) {
    const isFaker = userId === st.faker, open = ['discuss', 'vote', 'result'].includes(st.phase);
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, index: st.index, total: st.total, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      myQuestion: userId ? (isFaker && st.phase === 'answer' ? st.q[1] : st.q[0]) : null,
      realQuestion: open ? st.q[0] : null, answered: Object.keys(st.answers), myAnswer: userId ? st.answers[userId] ?? null : null,
      answers: open ? st.answers : null, voted: Object.keys(st.votes), myVote: userId ? st.votes[userId] ?? null : null, skips: st.skip ? st.skip.size : 0,
      ...(st.phase === 'result' || st.phase === 'finished' ? { faker: st.faker, fakeQuestion: st.q[1], votes: st.votes, caught: st.caught, gained: st.gained } : {}),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
