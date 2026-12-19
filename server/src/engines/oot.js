// برا السالفة — الجميع يعرف الكلمة السرية إلا لاعب واحد.
// المراحل: reveal → questions → vote → (lastGuess) → result   |  تخمين مبكر: questions → guess → result
import { secs, rand, pick, shuffle, tally, addPoints } from './util.js';
import { WORD_CATEGORIES } from './data/words.js';

const CAT_IDS = Object.keys(WORD_CATEGORIES);
const REVEAL_S = 8, VOTE_S = 45, GUESS_S = 25, OPTIONS = 8;
const active = (st) => st.players.filter(p => !st.left.includes(p));

function setPhase(st, phase, now, s) { st.phase = phase; st.phaseMs = s ? secs(s) : 0; st.deadline = s ? now + secs(s) : null; }

function buildTurns(order, rounds) {
  const t = [];
  for (let r = 0; r < rounds; r++) for (let i = 0; i < order.length; i++) t.push({ asker: order[i], target: order[(i + 1 + r) % order.length] });
  return t.filter(x => x.asker !== x.target);
}

function nextTurn(st, now) {
  do { st.turn++; } while (st.turn < st.turns.length && (st.left.includes(st.turns[st.turn].asker) || st.left.includes(st.turns[st.turn].target)));
  if (st.turn >= st.turns.length) return setPhase(st, 'vote', now, VOTE_S);
  st.deadline = now + st.questionMs; st.phaseMs = st.questionMs;
}

function finish(st, now, outcome) {
  // outcome: caught_wrong | caught_right | escaped | early_right | early_wrong | abandoned
  st.outcome = outcome;
  const pts = {};
  const insiders = active(st).filter(p => p !== st.outsider);
  if (outcome === 'escaped') addPoints(pts, st.outsider, 2);
  if (outcome === 'early_right') addPoints(pts, st.outsider, 3);
  if (outcome === 'early_wrong') for (const p of insiders) addPoints(pts, p, 1);
  if (outcome === 'caught_wrong' || outcome === 'caught_right') {
    for (const p of insiders) if (st.votes[p] === st.outsider) addPoints(pts, p, 1);
    if (outcome === 'caught_right') addPoints(pts, st.outsider, 1);
  }
  st.points = pts;
  setPhase(st, 'result', now, 0);
}

function resolveVotes(st, now) {
  const { top } = tally(st.votes);
  st.accused = top.length === 1 ? top[0] : null; // تعادل = لم يُكشف أحد
  if (st.accused === st.outsider) setPhase(st, 'lastGuess', now, GUESS_S);
  else finish(st, now, 'escaped');
}

export default {
  minPlayers: 3, maxPlayers: 12, rematch: 'host',
  options: {
    category: { values: ['random', ...CAT_IDS], default: 'random', labels: { random: { ar: '🎲 عشوائي', en: '🎲 Random' }, ...Object.fromEntries(CAT_IDS.map(id => [id, WORD_CATEGORIES[id].name])) } },
    questionSeconds: { values: [20, 30, 45, 60], default: 30 },
    questionRounds: { values: [1, 2, 3], default: 1 },
  },

  init({ players, options, now, prev }) {
    const category = options.category && options.category !== 'random' ? options.category : pick(CAT_IDS);
    const bank = WORD_CATEGORIES[category].words;
    // لا نكرر نفس الكلمة مباشرة في الجولة التالية
    let idx; do { idx = rand(bank.length); } while (prev?.category === category && prev.wordIdx === idx && bank.length > 1);
    const decoys = shuffle(bank.map((_, i) => i).filter(i => i !== idx)).slice(0, OPTIONS - 1);
    const order = shuffle(players);
    const st = {
      players: [...players], left: [], outsider: pick(players), category, wordIdx: idx, word: bank[idx],
      choices: shuffle([idx, ...decoys]).map(i => bank[i]),
      order, turns: buildTurns(order, options.questionRounds ?? 1), turn: 0, questionMs: secs(options.questionSeconds ?? 30),
      votes: {}, accused: null, guess: null, outcome: null, points: {}, round: (prev?.round ?? 0) + 1,
    };
    setPhase(st, 'reveal', now, REVEAL_S);
    return st;
  },

  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    switch (p?.type) {
      case 'next': // السائل أنهى سؤاله
        if (st.phase !== 'questions') return { error: 'not_now' };
        if (st.turns[st.turn].asker !== userId) return { error: 'not_your_turn' };
        nextTurn(st, now); return { ok: true };
      case 'guess_start': // تخمين مبكر — للاعب برا السالفة فقط
        if (userId !== st.outsider) return { error: 'not_allowed' };
        if (st.phase !== 'questions' && st.phase !== 'reveal') return { error: 'not_now' };
        setPhase(st, 'guess', now, GUESS_S); return { ok: true };
      case 'guess': {
        if (userId !== st.outsider) return { error: 'not_allowed' };
        if (st.phase !== 'guess' && st.phase !== 'lastGuess') return { error: 'not_now' };
        const g = st.choices.find(c => c.en === p.word);
        if (!g) return { error: 'bad_choice' };
        st.guess = g;
        const right = g.en === st.word.en;
        finish(st, now, st.phase === 'guess' ? (right ? 'early_right' : 'early_wrong') : (right ? 'caught_right' : 'caught_wrong'));
        return { ok: true };
      }
      case 'vote': {
        if (st.phase !== 'vote') return { error: 'not_now' };
        if (p.target === userId || !active(st).includes(p.target)) return { error: 'bad_target' };
        st.votes[userId] = p.target; // يمكن تغيير الصوت حتى يصوت الجميع
        if (active(st).every(id => st.votes[id])) resolveVotes(st, now);
        return { ok: true };
      }
      case 'skip_reveal': // الجميع قرأ بطاقته
        if (st.phase !== 'reveal') return { error: 'not_now' };
        (st.seen ??= []).includes(userId) || st.seen.push(userId);
        if (active(st).every(id => st.seen.includes(id))) { setPhase(st, 'questions', now, 0); st.turn = -1; nextTurn(st, now); }
        return { ok: true };
    }
    return { error: 'bad_action' };
  },

  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'reveal') { setPhase(st, 'questions', now, 0); st.turn = -1; nextTurn(st, now); return true; }
    if (st.phase === 'questions') { nextTurn(st, now); return true; }
    if (st.phase === 'vote') { resolveVotes(st, now); return true; }
    if (st.phase === 'guess') { finish(st, now, 'early_wrong'); return true; }
    if (st.phase === 'lastGuess') { finish(st, now, 'caught_wrong'); return true; }
    return false;
  },

  playerLeft(st, userId, now) {
    if (st.phase === 'result' || st.left.includes(userId)) return false;
    st.left.push(userId);
    delete st.votes[userId];
    if (userId === st.outsider || active(st).length < 3) { finish(st, now, 'abandoned'); return true; }
    if (st.phase === 'questions' && st.turns[st.turn] && (st.turns[st.turn].asker === userId || st.turns[st.turn].target === userId)) nextTurn(st, now);
    if (st.phase === 'vote' && active(st).every(id => st.votes[id])) resolveVotes(st, now);
    return true;
  },

  // الأسرار: الكلمة لا تصل للاعب برا السالفة، وهوية برا السالفة لا تصل لأحد حتى النهاية
  view(st, userId) {
    const done = st.phase === 'result';
    const isOut = userId === st.outsider;
    const v = {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, round: st.round, category: st.category,
      categoryName: WORD_CATEGORIES[st.category].name, players: st.players, left: st.left, order: st.order,
      turn: st.phase === 'questions' ? st.turns[st.turn] : null, turnIndex: st.turn, turnCount: st.turns.length,
      voted: Object.keys(st.votes), myVote: userId ? st.votes[userId] ?? null : null, seen: st.seen ?? [],
      role: !userId ? null : isOut ? 'outsider' : 'insider',
      word: userId && !isOut ? st.word : null,
    };
    if (isOut && !done) v.choices = st.choices;
    if (done) Object.assign(v, { word: st.word, outsider: st.outsider, votes: st.votes, accused: st.accused, guess: st.guess, outcome: st.outcome, points: st.points, choices: st.choices });
    else if (st.phase === 'lastGuess') Object.assign(v, { accused: st.accused }); // الكل يعرف أنه كُشف
    return v;
  },

  isFinished: (st) => st.phase === 'result',
  result(st) {
    const insiders = st.players.filter(p => p !== st.outsider && !st.left.includes(p));
    if (st.outcome === 'abandoned') return { winners: [], losers: [], draw: true, reason: 'abandoned', points: {} };
    const outWins = ['escaped', 'early_right', 'caught_right'].includes(st.outcome);
    return { winners: outWins ? [st.outsider] : insiders, losers: outWins ? insiders : [st.outsider], draw: false, reason: st.outcome, points: st.points };
  },
};
