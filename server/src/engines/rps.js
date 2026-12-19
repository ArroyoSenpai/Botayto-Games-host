// حجر ورقة مقص — اختيارات سرية حتى يختار الطرفان، ثم كشف متزامن. أفضل من N جولات.
import { secs } from './util.js';

const CHOICES = ['rock', 'paper', 'scissors'];
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
const REVEAL_MS = () => secs(2.5);
const MAX_ROUNDS = 15; // حد أمان ضد التعادلات اللانهائية

function resolve(state, now) {
  const [a, b] = state.players;
  const pa = state.picks[a] ?? null, pb = state.picks[b] ?? null;
  let winner = null;
  if (pa && !pb) winner = a;
  else if (pb && !pa) winner = b;
  else if (pa && pb && pa !== pb) winner = BEATS[pa] === pb ? a : b;
  if (winner) state.score[winner]++;
  state.history.push({ round: state.round, picks: { [a]: pa, [b]: pb }, winner, timeout: !pa || !pb });
  state.phase = 'reveal';
  state.deadline = now + REVEAL_MS();
  state.target = Math.ceil(state.bestOf / 2);
}

export default {
  minPlayers: 2, maxPlayers: 2, rematch: 'all',
  options: {
    bestOf: { values: [1, 3, 5, 7], default: 3 },
    turnSeconds: { values: [5, 10, 15, 30], default: 10 },
  },

  init({ players, options, now }) {
    return {
      players: [...players], bestOf: options.bestOf ?? 3, turnMs: secs(options.turnSeconds ?? 10),
      score: Object.fromEntries(players.map(p => [p, 0])), picks: {}, round: 1, history: [],
      phase: 'picking', deadline: now + secs(options.turnSeconds ?? 10), target: Math.ceil((options.bestOf ?? 3) / 2),
      winner: null, reason: null,
    };
  },

  action(state, userId, payload, now) {
    if (payload?.type !== 'pick') return { error: 'bad_action' };
    if (state.phase !== 'picking') return { error: 'not_now' };
    if (!state.players.includes(userId)) return { error: 'not_player' };
    if (!CHOICES.includes(payload.choice)) return { error: 'bad_choice' };
    if (state.picks[userId]) return { error: 'already_picked' };
    state.picks[userId] = payload.choice;
    if (state.players.every(p => state.picks[p])) resolve(state, now);
    return { ok: true };
  },

  tick(state, now) {
    if (state.phase === 'finished' || now < state.deadline) return false;
    if (state.phase === 'picking') { resolve(state, now); return true; }
    // انتهى عرض النتيجة: فائز أم جولة جديدة؟
    const leader = state.players.find(p => state.score[p] >= state.target);
    if (leader || state.round >= MAX_ROUNDS) {
      state.phase = 'finished'; state.deadline = null;
      const [a, b] = state.players;
      state.winner = leader ?? (state.score[a] > state.score[b] ? a : state.score[b] > state.score[a] ? b : null);
      state.reason = leader ? 'score' : 'max_rounds';
      return true;
    }
    state.round++; state.picks = {}; state.phase = 'picking'; state.deadline = now + state.turnMs;
    return true;
  },

  playerLeft(state, userId) {
    if (state.phase === 'finished' || !state.players.includes(userId)) return false;
    state.phase = 'finished'; state.deadline = null;
    state.winner = state.players.find(p => p !== userId); state.reason = 'forfeit';
    return true;
  },

  // اختيار الخصم لا يُرسل أبداً قبل الكشف — فقط "اختار/لم يختر"
  view(state, userId) {
    const reveal = state.phase !== 'picking';
    return {
      players: state.players, bestOf: state.bestOf, target: state.target, score: state.score, round: state.round,
      phase: state.phase, deadline: state.deadline, turnMs: state.turnMs, winner: state.winner, reason: state.reason,
      myPick: userId ? state.picks[userId] ?? null : null,
      picked: Object.fromEntries(state.players.map(p => [p, !!state.picks[p]])),
      // history يحتوي فقط الجولات المكشوفة (الجولة الحالية لا تُضاف إلا عند الكشف)
      last: reveal ? state.history.at(-1) ?? null : null,
      history: state.history,
    };
  },

  isFinished: (s) => s.phase === 'finished',
  result(s) {
    const pts = Object.fromEntries(s.players.map(p => [p, s.score[p]]));
    if (!s.winner) return { winners: [], losers: [], draw: true, reason: s.reason, points: pts };
    return { winners: [s.winner], losers: s.players.filter(p => p !== s.winner), draw: false, reason: s.reason, points: pts };
  },
};
