// الجاسوس — الجميع يعرف الموقع إلا الجاسوس.
// المراحل: reveal → questions (مؤقت الجولة) ↔ accusation | spyGuess → (finalVote) → result
import { secs, rand, pick, shuffle, tally, addPoints } from './util.js';
import { LOCATIONS } from './data/locations.js';

const REVEAL_S = 10, ACCUSE_S = 30, GUESS_S = 30, FINAL_S = 45;
const active = (st) => st.players.filter(p => !st.left.includes(p));

function pause(st, now, phase, s) { st.remaining = Math.max(0, st.deadline - now); st.phase = phase; st.phaseMs = secs(s); st.deadline = now + secs(s); }
function resume(st, now) { st.phase = 'questions'; st.phaseMs = st.roundMs; st.deadline = now + st.remaining; st.accusation = null; }

function finish(st, now, outcome) {
  // spy_guess_right | spy_guess_wrong | caught_accuse | wrong_accuse | caught_final | spy_escaped | abandoned
  st.outcome = outcome; st.phase = 'result'; st.deadline = null;
  const pts = {};
  const town = active(st).filter(p => p !== st.spy);
  if (outcome === 'spy_guess_right') addPoints(pts, st.spy, 4);
  if (outcome === 'spy_escaped' || outcome === 'wrong_accuse') addPoints(pts, st.spy, 2);
  if (['spy_guess_wrong', 'caught_accuse', 'caught_final'].includes(outcome)) for (const p of town) addPoints(pts, p, 1);
  if (outcome === 'caught_accuse') addPoints(pts, st.accusation.accuser, 1);
  st.points = pts;
}

function resolveAccusation(st, now) {
  const a = st.accusation;
  const voters = active(st).filter(p => p !== a.target);
  const unanimous = voters.every(p => a.votes[p] === true);
  a.result = unanimous ? 'convicted' : 'failed';
  if (!unanimous) { st.lastAccusation = { ...a }; return resume(st, now); }
  finish(st, now, a.target === st.spy ? 'caught_accuse' : 'wrong_accuse');
}

function resolveFinal(st, now) {
  const { top } = tally(st.finalVotes);
  st.convicted = top.length === 1 ? top[0] : null;
  finish(st, now, st.convicted === st.spy ? 'caught_final' : 'spy_escaped');
}

export default {
  minPlayers: 3, maxPlayers: 12, rematch: 'host',
  options: { roundMinutes: { values: [4, 6, 8, 10], default: 6 } },

  init({ players, options, now, prev }) {
    let li; do { li = rand(LOCATIONS.length); } while (prev && prev.locIdx === li);
    const loc = LOCATIONS[li];
    const spy = pick(players);
    const roles = {};
    const pool = shuffle(loc.roles);
    players.filter(p => p !== spy).forEach((p, i) => { roles[p] = pool[i % pool.length]; });
    const roundMs = secs((options.roundMinutes ?? 6) * 60);
    return {
      players: [...players], left: [], spy, locIdx: li, location: loc.name, roles, roundMs,
      phase: 'reveal', phaseMs: secs(REVEAL_S), deadline: now + secs(REVEAL_S), seen: [],
      asker: pick(players), answerer: null, lastAsker: null, qCount: 0,
      accusation: null, lastAccusation: null, usedAccuse: [], finalVotes: {}, convicted: null,
      guess: null, outcome: null, points: {}, remaining: roundMs, round: (prev?.round ?? 0) + 1,
    };
  },

  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    const isActive = (id) => active(st).includes(id);
    switch (p?.type) {
      case 'skip_reveal':
        if (st.phase !== 'reveal') return { error: 'not_now' };
        if (!st.seen.includes(userId)) st.seen.push(userId);
        if (active(st).every(id => st.seen.includes(id))) { st.phase = 'questions'; st.phaseMs = st.roundMs; st.deadline = now + st.roundMs; }
        return { ok: true };
      case 'ask':
        if (st.phase !== 'questions') return { error: 'not_now' };
        if (st.asker !== userId || st.answerer) return { error: 'not_your_turn' };
        if (p.target === userId || !isActive(p.target) || p.target === st.lastAsker) return { error: 'bad_target' };
        st.answerer = p.target; return { ok: true };
      case 'answered':
        if (st.phase !== 'questions' || st.answerer !== userId) return { error: 'not_your_turn' };
        st.lastAsker = st.asker; st.asker = userId; st.answerer = null; st.qCount++;
        return { ok: true };
      case 'accuse':
        if (st.phase !== 'questions') return { error: 'not_now' };
        if (st.usedAccuse.includes(userId)) return { error: 'used' };
        if (p.target === userId || !isActive(p.target)) return { error: 'bad_target' };
        st.usedAccuse.push(userId);
        pause(st, now, 'accusation', ACCUSE_S);
        st.accusation = { accuser: userId, target: p.target, votes: { [userId]: true } };
        return { ok: true };
      case 'vote_accuse': {
        const a = st.accusation;
        if (st.phase !== 'accusation') return { error: 'not_now' };
        if (userId === a.target) return { error: 'not_allowed' };
        if (userId in a.votes) return { error: 'already_voted' };
        a.votes[userId] = !!p.yes;
        if (!p.yes) return resolveAccusation(st, now), { ok: true }; // صوت واحد بـ "لا" يكفي لإسقاط الاتهام
        if (active(st).filter(x => x !== a.target).every(x => x in a.votes)) resolveAccusation(st, now);
        return { ok: true };
      }
      case 'spy_guess_start':
        if (userId !== st.spy) return { error: 'not_allowed' };
        if (st.phase !== 'questions') return { error: 'not_now' };
        pause(st, now, 'spyGuess', GUESS_S); return { ok: true };
      case 'spy_guess': {
        if (userId !== st.spy) return { error: 'not_allowed' };
        if (st.phase !== 'spyGuess') return { error: 'not_now' };
        const i = Number(p.index);
        if (!Number.isInteger(i) || !LOCATIONS[i]) return { error: 'bad_choice' };
        st.guess = LOCATIONS[i].name;
        finish(st, now, i === st.locIdx ? 'spy_guess_right' : 'spy_guess_wrong'); return { ok: true };
      }
      case 'final_vote':
        if (st.phase !== 'finalVote') return { error: 'not_now' };
        if (p.target === userId || !isActive(p.target)) return { error: 'bad_target' };
        st.finalVotes[userId] = p.target;
        if (active(st).every(id => st.finalVotes[id])) resolveFinal(st, now);
        return { ok: true };
    }
    return { error: 'bad_action' };
  },

  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    switch (st.phase) {
      case 'reveal': st.phase = 'questions'; st.phaseMs = st.roundMs; st.deadline = now + st.roundMs; return true;
      case 'questions': st.phase = 'finalVote'; st.phaseMs = secs(FINAL_S); st.deadline = now + secs(FINAL_S); return true;
      case 'accusation': resolveAccusation(st, now); return true;
      case 'spyGuess': finish(st, now, 'spy_guess_wrong'); return true;
      case 'finalVote': resolveFinal(st, now); return true;
    }
    return false;
  },

  playerLeft(st, userId, now) {
    if (st.phase === 'result' || st.left.includes(userId)) return false;
    st.left.push(userId);
    delete st.finalVotes[userId];
    if (userId === st.spy || active(st).length < 3) { finish(st, now, 'abandoned'); return true; }
    if (st.asker === userId || st.answerer === userId) { st.asker = pick(active(st)); st.answerer = null; st.lastAsker = null; }
    if (st.phase === 'accusation' && st.accusation.target === userId) resume(st, now);
    else if (st.phase === 'accusation' && active(st).filter(x => x !== st.accusation.target).every(x => x in st.accusation.votes)) resolveAccusation(st, now);
    if (st.phase === 'finalVote' && active(st).every(id => st.finalVotes[id])) resolveFinal(st, now);
    return true;
  },

  view(st, userId) {
    const done = st.phase === 'result';
    const isSpy = userId === st.spy;
    const a = st.accusation;
    const v = {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, round: st.round, players: st.players, left: st.left,
      seen: st.seen, asker: st.asker, answerer: st.answerer, lastAsker: st.lastAsker, qCount: st.qCount,
      roundMs: st.roundMs, remaining: st.phase === 'questions' ? null : st.remaining,
      locations: LOCATIONS.map(l => l.name), usedAccuse: st.usedAccuse,
      accusation: a ? { accuser: a.accuser, target: a.target, voted: Object.keys(a.votes), myVote: userId in a.votes ? a.votes[userId] : null } : null,
      lastAccusation: st.lastAccusation ? { accuser: st.lastAccusation.accuser, target: st.lastAccusation.target } : null,
      finalVoted: Object.keys(st.finalVotes), myFinalVote: userId ? st.finalVotes[userId] ?? null : null,
      role: !userId ? null : isSpy ? 'spy' : 'agent',
      location: userId && !isSpy ? st.location : null,
      myRole: userId && !isSpy ? st.roles[userId] : null,
    };
    if (done) Object.assign(v, { spy: st.spy, location: st.location, locIdx: st.locIdx, roles: st.roles, finalVotes: st.finalVotes, convicted: st.convicted, guess: st.guess, outcome: st.outcome, points: st.points,
      accusationResult: a ? { ...a } : null });
    return v;
  },

  isFinished: (st) => st.phase === 'result',
  result(st) {
    if (st.outcome === 'abandoned') return { winners: [], losers: [], draw: true, reason: 'abandoned', points: {} };
    const town = st.players.filter(p => p !== st.spy && !st.left.includes(p));
    const spyWins = ['spy_guess_right', 'wrong_accuse', 'spy_escaped'].includes(st.outcome);
    return { winners: spyWins ? [st.spy] : town, losers: spyWins ? town : [st.spy], draw: false, reason: st.outcome, points: st.points };
  },
};
