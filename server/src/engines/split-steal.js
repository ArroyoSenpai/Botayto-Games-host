// سرقة البنك (Split or Steal) — أزواج، نقاش بالصوت، ثم اختيار سري: تقاسم أم سرقة؟
import { base, active, go, finishByPoints, pointsResult } from './framework/social.js';
import { shuffle, rand } from './util.js';
const TALK_S = 30, CHOOSE_S = 15, REVEAL_S = 8;

function startRound(st, now) {
  st.index++;
  const a = shuffle(active(st));
  st.pairs = [];
  for (let i = 0; i + 1 < a.length; i += 2) st.pairs.push({ a: a[i], b: a[i + 1], pot: (2 + rand(19)) * 50 });
  st.bye = a.length % 2 ? a.at(-1) : null;
  st.choices = {}; st.ready = [];
  go(st, 'talk', now, TALK_S);
}
const pairOf = (st, id) => st.pairs.find(p => p.a === id || p.b === id);
function reveal(st, now) {
  for (const p of st.pairs) {
    const ca = st.choices[p.a] ?? 'split', cb = st.choices[p.b] ?? 'split'; // بدون اختيار = تقاسم
    p.ca = ca; p.cb = cb;
    if (ca === 'split' && cb === 'split') { p.ga = p.gb = p.pot / 2; }
    else if (ca === 'steal' && cb === 'split') { p.ga = p.pot; p.gb = 0; }
    else if (ca === 'split' && cb === 'steal') { p.ga = 0; p.gb = p.pot; }
    else { p.ga = p.gb = 0; }
    st.bank[p.a] = (st.bank[p.a] ?? 0) + p.ga; st.bank[p.b] = (st.bank[p.b] ?? 0) + p.gb;
  }
  for (const id of st.players) st.points[id] = Math.round((st.bank[id] ?? 0) / 50);
  go(st, 'reveal', now, REVEAL_S);
}

export default {
  minPlayers: 2, maxPlayers: 12, rematch: 'host',
  options: { rounds: { values: [3, 5, 7], default: 5 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), index: 0, total: options.rounds ?? 5, pairs: [], bye: null, choices: {}, ready: [], bank: Object.fromEntries(players.map(p => [p, 0])) };
    startRound(st, now); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    const pr = pairOf(st, userId);
    if (!pr) return { error: 'not_allowed' };
    if (p?.type === 'ready' && st.phase === 'talk') {
      if (!st.ready.includes(userId)) st.ready.push(userId);
      if (st.pairs.every(x => st.ready.includes(x.a) && st.ready.includes(x.b))) go(st, 'choose', now, CHOOSE_S);
      return { ok: true };
    }
    if (p?.type === 'choose' && st.phase === 'choose') {
      if (!['split', 'steal'].includes(p.choice)) return { error: 'bad_choice' };
      if (st.choices[userId]) return { error: 'already_picked' };
      st.choices[userId] = p.choice;
      if (st.pairs.every(x => st.choices[x.a] && st.choices[x.b])) reveal(st, now);
      return { ok: true };
    }
    return { error: 'not_now' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'talk') go(st, 'choose', now, CHOOSE_S);
    else if (st.phase === 'choose') reveal(st, now);
    else if (st.phase === 'reveal') { if (st.index >= st.total || active(st).length < 2) finishByPoints(st); else startRound(st, now); }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    if (active(st).length < 2) { finishByPoints(st, 'abandoned'); return true; }
    const pr = pairOf(st, userId);
    // من يخرج يُعتبر "تقاسم" وجاهزاً حتى لا يتعطل شريكه
    if (pr && st.phase !== 'reveal') { st.choices[userId] = 'split'; if (!st.ready.includes(userId)) st.ready.push(userId); }
    return true;
  },
  // اختيار الخصم سري حتى الكشف
  view(st, userId) {
    const rev = st.phase === 'reveal' || st.phase === 'finished';
    const mine = userId ? pairOf(st, userId) : null;
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, index: st.index, total: st.total, players: st.players, left: st.left, points: st.points, bank: st.bank, winners: st.winners, reason: st.reason, bye: st.bye,
      pairs: st.pairs.map(x => ({ a: x.a, b: x.b, pot: x.pot, chosen: { [x.a]: !!st.choices[x.a], [x.b]: !!st.choices[x.b] }, ...(rev ? { ca: x.ca, cb: x.cb, ga: x.ga, gb: x.gb } : {}) })),
      myPair: mine ? st.pairs.indexOf(mine) : null, myChoice: userId ? st.choices[userId] ?? null : null, ready: st.ready,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
