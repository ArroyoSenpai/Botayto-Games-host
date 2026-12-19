// المحكمة — قضية، مدّعٍ ومحامٍ يترافعان بالصوت، والمحلفون يحكمون.
import { base, active, go, allIn, finishByPoints, pointsResult } from './framework/social.js';
import { shuffle } from './util.js';
import { CASES } from './data/group2.js';
const READ_S = 10, VERDICT_S = 25, RESULT_S = 8;

function startCase(st, now) {
  st.index++;
  const a = active(st);
  st.prosecutor = a[(st.index * 2) % a.length]; st.defense = a[(st.index * 2 + 1) % a.length];
  if (st.prosecutor === st.defense) st.defense = a[(st.index * 2 + 2) % a.length];
  const left = CASES.map((_, i) => i).filter(i => !st.used.includes(i));
  const ci = shuffle(left.length ? left : CASES.map((_, i) => i))[0]; st.used.push(ci); st.case = CASES[ci];
  st.votes = {}; st.verdict = null; st.gained = {};
  go(st, 'read', now, READ_S);
}
const jury = (st) => active(st).filter(p => p !== st.prosecutor && p !== st.defense);
function resolve(st, now) {
  const guilty = Object.values(st.votes).filter(v => v === 'guilty').length, notg = Object.values(st.votes).filter(v => v === 'not_guilty').length;
  st.verdict = guilty > notg ? 'guilty' : notg > guilty ? 'not_guilty' : 'hung';
  const add = (id, n) => { st.points[id] += n; st.gained[id] = (st.gained[id] ?? 0) + n; };
  if (st.verdict === 'guilty') add(st.prosecutor, 3); else if (st.verdict === 'not_guilty') add(st.defense, 3); else { add(st.prosecutor, 1); add(st.defense, 1); }
  for (const [j, v] of Object.entries(st.votes)) if (v === st.verdict) add(j, 1);
  go(st, 'result', now, RESULT_S);
}

export default {
  minPlayers: 3, maxPlayers: 12, rematch: 'host',
  options: { cases: { values: [3, 5, 8], default: 5 }, speechSeconds: { values: [30, 45, 60, 90], default: 45 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), index: 0, total: options.cases ?? 5, used: [], speechMs: options.speechSeconds ?? 45, prosecutor: null, defense: null, case: null, votes: {}, verdict: null };
    st.players = shuffle(st.players); startCase(st, now); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    if (p?.type === 'done') { // المتكلم أنهى مرافعته
      if (st.phase === 'prosecution' && userId === st.prosecutor) { go(st, 'defense', now, st.speechMs); return { ok: true }; }
      if (st.phase === 'defense' && userId === st.defense) { go(st, 'verdict', now, VERDICT_S); return { ok: true }; }
      return { error: 'not_allowed' };
    }
    if (p?.type === 'vote') {
      if (st.phase !== 'verdict') return { error: 'not_now' };
      if (!jury(st).includes(userId)) return { error: 'not_allowed' }; // المترافعان لا يصوتان
      if (!['guilty', 'not_guilty'].includes(p.verdict)) return { error: 'bad_choice' };
      st.votes[userId] = p.verdict;
      if (allIn(st, st.votes, jury(st))) resolve(st, now);
      return { ok: true };
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'read') go(st, 'prosecution', now, st.speechMs);
    else if (st.phase === 'prosecution') go(st, 'defense', now, st.speechMs);
    else if (st.phase === 'defense') go(st, 'verdict', now, VERDICT_S);
    else if (st.phase === 'verdict') resolve(st, now);
    else if (st.phase === 'result') { if (st.index >= st.total) finishByPoints(st); else startCase(st, now); }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId); delete st.votes[userId];
    if (active(st).length < 3) { finishByPoints(st, 'abandoned'); return true; }
    if ((userId === st.prosecutor || userId === st.defense) && st.phase !== 'result') { st.index--; startCase(st, now); }
    else if (st.phase === 'verdict' && allIn(st, st.votes, jury(st))) resolve(st, now);
    return true;
  },
  view(st, userId) {
    const rev = st.phase === 'result' || st.phase === 'finished';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, index: st.index, total: st.total, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      case: st.case, prosecutor: st.prosecutor, defense: st.defense, jury: jury(st), voted: Object.keys(st.votes), myVote: userId ? st.votes[userId] ?? null : null,
      ...(rev ? { votes: st.votes, verdict: st.verdict, gained: st.gained } : {}),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
