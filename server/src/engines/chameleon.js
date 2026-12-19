// الحرباء — لوحة كلمات من موضوع، الكل يعرف الكلمة السرية إلا الحرباء. تلميح بكلمة واحدة لكل لاعب.
import { base, active, go, allIn, finishByPoints, pointsResult, cleanText } from './framework/social.js';
import { shuffle, rand, pick, tally } from './util.js';
import { WORD_CATEGORIES } from './data/words.js';
const CLUE_S = 30, DISCUSS_S = 40, VOTE_S = 30, GUESS_S = 25, RESULT_S = 8;
const TOPICS = Object.keys(WORD_CATEGORIES);

function startRound(st, now) {
  st.index++;
  st.topic = pick(TOPICS); st.secret = rand(WORD_CATEGORIES[st.topic].words.length);
  st.chameleon = pick(active(st)); st.order = shuffle(active(st)); st.ti = 0;
  st.clues = {}; st.votes = {}; st.accused = null; st.guess = null; st.outcome = null; st.skip = new Set();
  go(st, 'clue', now, CLUE_S);
}
function nextClue(st, now) {
  do { st.ti++; } while (st.ti < st.order.length && st.left.includes(st.order[st.ti]));
  if (st.ti >= st.order.length) go(st, 'discuss', now, DISCUSS_S); else go(st, 'clue', now, CLUE_S);
}
function resolveVote(st, now) {
  const { top } = tally(st.votes);
  st.accused = top.length === 1 ? top[0] : null;
  if (st.accused === st.chameleon) go(st, 'guess', now, GUESS_S); else end(st, now, 'escaped');
}
function end(st, now, outcome) {
  st.outcome = outcome; st.gained = {};
  const others = active(st).filter(p => p !== st.chameleon);
  const add = (id, n) => { st.points[id] += n; st.gained[id] = (st.gained[id] ?? 0) + n; };
  if (outcome === 'escaped') add(st.chameleon, 2);
  else if (outcome === 'caught_right') add(st.chameleon, 1);
  else for (const p of others) add(p, 2);
  go(st, 'result', now, RESULT_S);
}

export default {
  minPlayers: 3, maxPlayers: 10, rematch: 'host',
  options: { rounds: { values: [3, 5, 8], default: 5 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), index: 0, total: options.rounds ?? 5, topic: null, secret: null, chameleon: null, order: [], ti: 0, clues: {}, votes: {}, gained: {} };
    startRound(st, now); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    switch (p?.type) {
      case 'clue': {
        if (st.phase !== 'clue') return { error: 'not_now' };
        if (st.order[st.ti] !== userId) return { error: 'not_your_turn' };
        const c = cleanText(p.text, 24);
        if (!c || c.split(' ').length > 2) return { error: 'bad_choice' };
        st.clues[userId] = c; nextClue(st, now); return { ok: true };
      }
      case 'skip':
        if (st.phase !== 'discuss') return { error: 'not_now' };
        st.skip.add(userId); if (active(st).every(x => st.skip.has(x))) go(st, 'vote', now, VOTE_S); return { ok: true };
      case 'vote':
        if (st.phase !== 'vote') return { error: 'not_now' };
        if (p.target === userId || !active(st).includes(p.target)) return { error: 'bad_target' };
        st.votes[userId] = p.target; if (allIn(st, st.votes)) resolveVote(st, now); return { ok: true };
      case 'guess': {
        if (st.phase !== 'guess') return { error: 'not_now' };
        if (userId !== st.chameleon) return { error: 'not_allowed' };
        const i = Number(p.index);
        if (!Number.isInteger(i) || !WORD_CATEGORIES[st.topic].words[i]) return { error: 'bad_choice' };
        st.guess = i; end(st, now, i === st.secret ? 'caught_right' : 'caught_wrong'); return { ok: true };
      }
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'clue') { st.clues[st.order[st.ti]] ??= '…'; nextClue(st, now); }
    else if (st.phase === 'discuss') go(st, 'vote', now, VOTE_S);
    else if (st.phase === 'vote') resolveVote(st, now);
    else if (st.phase === 'guess') end(st, now, 'caught_wrong');
    else if (st.phase === 'result') { if (st.index >= st.total) finishByPoints(st); else startRound(st, now); }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId); delete st.votes[userId];
    if (active(st).length < 3) { finishByPoints(st, 'abandoned'); return true; }
    if (userId === st.chameleon && st.phase !== 'result') { if (st.index >= st.total) finishByPoints(st); else startRound(st, now); return true; }
    if (st.phase === 'clue' && st.order[st.ti] === userId) nextClue(st, now);
    if (st.phase === 'vote' && allIn(st, st.votes)) resolveVote(st, now);
    return true;
  },
  view(st, userId) {
    const isCham = userId === st.chameleon, done = st.phase === 'result' || st.phase === 'finished';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, index: st.index, total: st.total, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      topic: WORD_CATEGORIES[st.topic].name, board: WORD_CATEGORIES[st.topic].words, order: st.order, current: st.phase === 'clue' ? st.order[st.ti] : null, clues: st.clues,
      role: userId ? (isCham ? 'chameleon' : 'player') : null, secret: userId && !isCham ? st.secret : (done ? st.secret : null),
      voted: Object.keys(st.votes), myVote: userId ? st.votes[userId] ?? null : null, accused: st.phase === 'guess' || done ? st.accused : null, skips: st.skip?.size ?? 0,
      ...(done ? { chameleon: st.chameleon, votes: st.votes, guess: st.guess, outcome: st.outcome, gained: st.gained } : {}),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
