// سلسلة الكلمات — كلمة تبدأ بآخر حرف من السابقة، بدون تكرار، قبل نهاية الدور.
// الإنجليزية: قاموس على الخادم. العربية: مرحلة اعتراض قصيرة يقرر فيها اللاعبون.
import { livesState, alive, current, advance, loseLife, finishLives, livesResult, englishWord, objectionNeeded, secs, norm } from './framework/lives.js';
import { pick } from './util.js';
import { LANG_OPT } from './group1-common.js';
const OBJECT_S = 5;
const START = { ar: ['ب', 'ت', 'س', 'م', 'ك', 'ر', 'ج', 'ح', 'ف', 'ق', 'ل', 'ن', 'ع', 'د'], en: 'abcdefghilmnoprstw'.split('') };
const last = (w, lang) => { const n = norm(w).replace(/\s/g, ''); let c = n.at(-1); if (lang === 'ar' && c === 'ء') c = n.at(-2); return c; };
const startsOk = (word, letter, lang) => {
  const f = norm(word)[0];
  return f === letter || (lang === 'ar' && ((letter === 'ه' && f === 'ت') || (letter === 'ي' && f === 'ا')));
};

export default {
  minPlayers: 2, maxPlayers: 12, rematch: 'host',
  options: { ...LANG_OPT, turnSeconds: { values: [8, 12, 15, 20], default: 15 }, lives: { values: [1, 2, 3], default: 2 } },
  init({ players, options, now }) {
    const st = livesState(players, options);
    Object.assign(st, { lang: options.lang ?? 'ar', turnMs: secs(options.turnSeconds ?? 15), letter: pick(START[options.lang ?? 'ar']), used: [], chain: [], points: {}, pending: null });
    st.deadline = now + secs(3) + st.turnMs; st.phaseMs = st.turnMs;
    return st;
  },
  action(st, userId, p, now) {
    if (st.phase === 'finished') return { error: 'game_over' };
    if (p?.type === 'object') {
      if (st.phase !== 'objection') return { error: 'not_now' };
      const pd = st.pending;
      if (userId === pd.by || !alive(st).includes(userId)) return { error: 'not_allowed' };
      if (pd.objections.includes(userId)) return { error: 'already_voted' };
      pd.objections.push(userId);
      if (pd.objections.length >= objectionNeeded(st, pd.by)) rejectPending(st, now);
      return { ok: true };
    }
    if (p?.type !== 'answer') return { error: 'bad_action' };
    if (st.phase !== 'play') return { error: 'not_now' };
    if (current(st) !== userId) return { error: 'not_your_turn' };
    const word = String(p.text ?? '').trim().slice(0, 40);
    const n = norm(word).replace(/\s/g, '');
    if (n.length < 2) return { correct: false, note: 'short' };
    if (!startsOk(n, st.letter, st.lang)) return { correct: false, note: 'letter' };
    if (st.used.includes(n)) return { correct: false, note: 'used' };
    if (st.lang === 'en') {
      if (!/^[a-z]+$/.test(n) || !englishWord(n)) return { correct: false, note: 'dictionary' };
      accept(st, userId, word, n, now);
    } else {
      if (!/^[\u0621-\u064a]+$/.test(n)) return { correct: false, note: 'letters_only' };
      // العربية: اعتراض لمدة قصيرة قبل اعتماد الكلمة
      st.phase = 'objection';
      st.pending = { by: userId, word, n, objections: [], until: now + secs(OBJECT_S), remaining: Math.max(0, st.deadline - now) };
      st.deadline = st.pending.until; st.phaseMs = secs(OBJECT_S);
    }
    return { ok: true, correct: true };
  },
  tick(st, now) {
    if (st.phase === 'finished' || !st.deadline || now < st.deadline) return false;
    if (st.phase === 'objection') { const pd = st.pending; st.phase = 'play'; accept(st, pd.by, pd.word, pd.n, now); return true; }
    loseLife(st, current(st), 'timeout', now);
    advance(st);
    if (st.phase !== 'finished') { st.deadline = now + st.turnMs; st.phaseMs = st.turnMs; }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    const wasTurn = current(st) === userId;
    st.left.push(userId);
    if (alive(st).length <= 1) { finishLives(st); return true; }
    if (st.phase === 'objection' && st.pending.by === userId) { st.phase = 'play'; st.pending = null; }
    if (wasTurn) { advance(st); st.deadline = now + st.turnMs; st.phaseMs = st.turnMs; }
    return true;
  },
  view: (st, userId) => ({
    phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, lang: st.lang, letter: st.letter, current: st.phase === 'finished' ? null : current(st),
    lives: st.lives, players: st.players, left: st.left, order: st.order, chain: st.chain.slice(-12), points: st.points, winner: st.winner, events: st.events.slice(-5),
    pending: st.pending ? { by: st.pending.by, word: st.pending.word, objections: st.pending.objections.length, needed: objectionNeeded(st, st.pending.by), iObjected: st.pending.objections.includes(userId) } : null,
  }),
  isFinished: (st) => st.phase === 'finished',
  result: livesResult,
};

function accept(st, userId, word, n, now) {
  st.used.push(n); st.chain.push({ by: userId, word });
  st.points[userId] = (st.points[userId] ?? 0) + Math.min(10, n.length);
  st.letter = last(n, st.lang); st.pending = null; st.phase = 'play';
  advance(st);
  if (st.phase !== 'finished') { st.deadline = now + st.turnMs; st.phaseMs = st.turnMs; }
}
function rejectPending(st, now) {
  const pd = st.pending;
  st.events.push({ type: 'rejected', id: pd.by, word: pd.word, at: now });
  st.pending = null; st.phase = 'play';
  loseLife(st, pd.by, 'rejected', now);
  advance(st);
  if (st.phase !== 'finished') { st.deadline = now + st.turnMs; st.phaseMs = st.turnMs; }
}
