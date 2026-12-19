// روليت الرقائق — كل لاعب يبدأ بـ 1000 رقاقة داخل المباراة (ليست عملات المنصة). الأعلى رقائق يفوز.
import { base, active, go, finishByPoints, pointsResult } from './framework/social.js';
import crypto from 'node:crypto';
const BET_S = 20, SPIN_S = 5, RESULT_S = 6, START = 1000, MAX_BETS = 4;
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const KINDS = { red: 1, black: 1, even: 1, odd: 1, low: 1, high: 1, dozen: 2, number: 35 };
function wins(b, n) {
  if (n === 0) return b.kind === 'number' && b.value === 0;
  switch (b.kind) {
    case 'red': return RED.has(n); case 'black': return !RED.has(n);
    case 'even': return n % 2 === 0; case 'odd': return n % 2 === 1;
    case 'low': return n <= 18; case 'high': return n >= 19;
    case 'dozen': return Math.ceil(n / 12) === b.value;
    case 'number': return n === b.value;
  }
  return false;
}
const inPlay = (st) => active(st).filter(p => st.chips[p] > 0);
function startRound(st, now) { st.index++; st.bets = {}; st.ready = []; st.last = null; go(st, 'bet', now, BET_S); }
function spin(st, now) { st.number = crypto.randomInt(37); go(st, 'spin', now, SPIN_S); }
function settleRound(st, now) {
  const n = st.number, out = {};
  for (const [p, bets] of Object.entries(st.bets)) {
    let delta = 0;
    for (const b of bets) delta += wins(b, n) ? b.amount * KINDS[b.kind] : -b.amount;
    st.chips[p] = Math.max(0, st.chips[p] + delta); out[p] = delta;
  }
  st.last = { number: n, color: n === 0 ? 'green' : RED.has(n) ? 'red' : 'black', deltas: out };
  st.history.unshift(n); st.history = st.history.slice(0, 10);
  for (const p of st.players) st.points[p] = Math.floor(st.chips[p] / 100);
  go(st, 'result', now, RESULT_S);
}
export default {
  minPlayers: 1, maxPlayers: 10, rematch: 'host',
  options: { rounds: { values: [5, 8, 10], default: 8 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), index: 0, total: options.rounds ?? 8, chips: Object.fromEntries(players.map(p => [p, START])), bets: {}, ready: [], history: [], number: null, last: null };
    for (const p of players) st.points[p] = START / 100;
    startRound(st, now); return st;
  },
  action(st, userId, p, now) {
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    if (st.phase !== 'bet') return { error: 'not_now' };
    if (st.chips[userId] <= 0) return { error: 'dead' };
    if (p?.type === 'bet') {
      const kind = String(p.kind), amount = Number(p.amount);
      if (!(kind in KINDS)) return { error: 'bad_choice' };
      let value = null;
      if (kind === 'dozen') { value = Number(p.value); if (![1, 2, 3].includes(value)) return { error: 'bad_choice' }; }
      if (kind === 'number') { value = Number(p.value); if (!Number.isInteger(value) || value < 0 || value > 36) return { error: 'bad_choice' }; }
      if (!Number.isInteger(amount) || amount < 10) return { error: 'bad_amount' };
      const mine = st.bets[userId] ?? [], used = mine.reduce((s, b) => s + b.amount, 0);
      if (mine.length >= MAX_BETS) return { error: 'max_bets' };
      if (used + amount > st.chips[userId]) return { error: 'insufficient' };
      st.bets[userId] = [...mine, { kind, value, amount }];
      return { ok: true };
    }
    if (p?.type === 'clear') { delete st.bets[userId]; st.ready = st.ready.filter(x => x !== userId); return { ok: true }; }
    if (p?.type === 'ready') {
      if (!st.ready.includes(userId)) st.ready.push(userId);
      if (inPlay(st).every(x => st.ready.includes(x))) spin(st, now);
      return { ok: true };
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'bet') spin(st, now);
    else if (st.phase === 'spin') settleRound(st, now);
    else if (st.phase === 'result') { if (st.index >= st.total || !inPlay(st).length) finishByPoints(st, 'rounds'); else startRound(st, now); }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId); delete st.bets[userId];
    if (!active(st).length) finishByPoints(st, 'abandoned');
    else if (st.phase === 'bet' && inPlay(st).length && inPlay(st).every(x => st.ready.includes(x))) spin(st, now);
    return true;
  },
  view(st) {
    const shown = st.phase === 'result' || st.phase === 'finished';
    return { phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, index: st.index, total: st.total, players: st.players, left: st.left, chips: st.chips, points: st.points,
      bets: st.bets, ready: st.ready, history: st.history, last: st.last, number: shown || st.phase === 'spin' ? st.number : null, winners: st.winners, reason: st.reason, maxBets: MAX_BETS, payouts: KINDS };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
