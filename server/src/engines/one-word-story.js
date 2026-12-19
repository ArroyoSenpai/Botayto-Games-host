// أكمل القصة — كلمة أو كلمتان لكل لاعب في دوره، ثم تصويت على أفضل مساهم.
import { base, active, go, allIn, finishByPoints, pointsResult, cleanText } from './framework/social.js';
import { shuffle, pick } from './util.js';
import { STORY_STARTS } from './data/group2.js';
const TURN_S = 15, VOTE_S = 30, MAX_WORDS = 2;

export default {
  minPlayers: 2, maxPlayers: 12, rematch: 'host',
  options: { words: { values: [20, 30, 40, 60], default: 30 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), order: shuffle(players), ti: 0, start: pick(STORY_STARTS), story: [], target: options.words ?? 30, votes: {}, skipped: {} };
    go(st, 'write', now, TURN_S); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    if (p?.type === 'answer' && st.phase === 'write') {
      if (cur(st) !== userId) return { error: 'not_your_turn' };
      const t = cleanText(p.text, 30);
      if (!t || t.split(' ').length > MAX_WORDS) return { ok: true, correct: false, note: 'too_long' };
      st.story.push({ by: userId, text: t }); st.points[userId] += 1;
      next(st, now); return { ok: true, correct: true };
    }
    if (p?.type === 'vote' && st.phase === 'vote') {
      if (p.target === userId || !active(st).includes(p.target)) return { error: 'bad_target' };
      st.votes[userId] = p.target;
      if (allIn(st, st.votes)) tallyVotes(st);
      return { ok: true };
    }
    return { error: 'not_now' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'write') { st.skipped[cur(st)] = (st.skipped[cur(st)] ?? 0) + 1; next(st, now); }
    else if (st.phase === 'vote') tallyVotes(st);
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    const was = cur(st) === userId;
    st.left.push(userId); delete st.votes[userId];
    if (active(st).length < 2) { finishByPoints(st, 'abandoned'); return true; }
    if (st.phase === 'write' && was) { st.ti--; next(st, now); }
    if (st.phase === 'vote' && allIn(st, st.votes)) tallyVotes(st);
    return true;
  },
  view: (st, userId) => ({
    phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
    start: st.start, story: st.story, target: st.target, current: st.phase === 'write' ? cur(st) : null, order: st.order,
    voted: Object.keys(st.votes), myVote: userId ? st.votes[userId] ?? null : null, ...(st.phase === 'finished' ? { votes: st.votes } : {}),
  }),
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
const cur = (st) => { const a = st.order.filter(p => !st.left.includes(p)); return a[st.ti % a.length]; };
function next(st, now) {
  st.ti++;
  if (st.story.length >= st.target) { st.votes = {}; go(st, 'vote', now, VOTE_S); return; }
  // إذا لم يكتب أحد لدورة كاملة متتالية، ننهي القصة
  if (Object.values(st.skipped).reduce((a, b) => a + b, 0) > st.target) { st.votes = {}; go(st, 'vote', now, VOTE_S); return; }
  go(st, 'write', now, TURN_S);
}
function tallyVotes(st) {
  for (const t of Object.values(st.votes)) st.points[t] += 3;
  finishByPoints(st, 'votes');
}
