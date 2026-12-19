// رسم بالإيموجي — الرسام "يرسم" الكلمة بالإيموجي فقط، والباقون يخمنون.
import { base, active, go, finishByPoints, pointsResult } from './framework/social.js';
import { shuffle } from './util.js';
import { norm } from './framework/rounds.js';
import { EMOJI_WORDS, EMOJI_PALETTE } from './data/group2.js';
import { FLIP_OPT, decideFlip } from './emoji.js';
const ROUND_S = 75, REVEAL_S = 6, MAX_EMOJI = 12;
const PAL = new Set(EMOJI_PALETTE);

function startTurn(st, now) {
  st.turn++;
  while (st.turn < st.queue.length && st.left.includes(st.queue[st.turn])) st.turn++;
  if (st.turn >= st.queue.length) return finishByPoints(st);
  st.drawer = st.queue[st.turn];
  const left = EMOJI_WORDS.filter(x => !st.used.includes(x.en));
  st.word = shuffle(left.length ? left : EMOJI_WORDS)[0]; st.used.push(st.word.en);
  st.clue = []; st.solved = {}; st.startedAt = now; st.flip = decideFlip(st); // أحياناً يرى المخمّنون الإيموجي معكوساً
  go(st, 'draw', now, ROUND_S);
}
function endTurn(st, now) { go(st, 'reveal', now, REVEAL_S); }
const guessers = (st) => active(st).filter(p => p !== st.drawer);

export default {
  minPlayers: 2, maxPlayers: 12, rematch: 'host',
  options: { laps: { values: [1, 2], default: 1 }, ...FLIP_OPT },
  init({ players, options, now, prev }) {
    const q = []; for (let i = 0; i < (options.laps ?? 1); i++) q.push(...shuffle(players));
    const st = { ...base(players, options, prev), queue: q, turn: -1, used: [], drawer: null, word: null, clue: [], solved: {}, lang: 'ar' };
    startTurn(st, now); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    if (st.phase !== 'draw') return { error: 'not_now' };
    if (p?.type === 'clue') {
      if (userId !== st.drawer) return { error: 'not_allowed' };
      const list = (Array.isArray(p.list) ? p.list : []).slice(0, MAX_EMOJI);
      if (!list.every(e => PAL.has(e))) return { error: 'bad_choice' }; // إيموجي فقط من اللوحة — لا نص
      st.clue = list; return { ok: true };
    }
    if (p?.type === 'answer') {
      if (userId === st.drawer) return { error: 'not_allowed' };
      if (st.solved[userId]) return { error: 'already_picked' };
      const g = norm(p.text);
      if (g !== norm(st.word.ar) && g !== norm(st.word.en)) return { ok: true, correct: false, note: 'wrong' };
      const order = Object.keys(st.solved).length + 1;
      const gain = Math.max(3, 12 - (order - 1) * 2) + Math.round(5 * Math.max(0, st.deadline - now) / (st.deadline - st.startedAt));
      st.solved[userId] = { order, gain }; st.points[userId] += gain; st.points[st.drawer] += 3;
      if (guessers(st).every(x => st.solved[x])) endTurn(st, now);
      return { ok: true, correct: true };
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'draw') endTurn(st, now); else if (st.phase === 'reveal') startTurn(st, now);
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    if (active(st).length < 2) { finishByPoints(st, 'abandoned'); return true; }
    if (userId === st.drawer && st.phase === 'draw') endTurn(st, now);
    else if (st.phase === 'draw' && guessers(st).every(x => st.solved[x])) endTurn(st, now);
    return true;
  },
  // الكلمة تصل للرسام فقط (ولمن خمّنها بعد التخمين)
  view(st, userId) {
    const sees = userId === st.drawer || st.solved[userId] || st.phase !== 'draw';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      drawer: st.drawer, flip: st.phase === 'draw' && !!st.flip, step: st.turn + 1, steps: st.queue.length, clue: st.clue, palette: userId === st.drawer ? EMOJI_PALETTE : null, maxEmoji: MAX_EMOJI,
      word: sees ? st.word : null, hint: st.word ? { ar: [...st.word.ar].map(c => (c === ' ' ? ' ' : '•')).join(''), en: [...st.word.en].map(c => (c === ' ' ? ' ' : '•')).join('') } : null,
      solved: Object.fromEntries(Object.entries(st.solved).map(([id, s]) => [id, s.order])),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
