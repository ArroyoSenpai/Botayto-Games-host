// بطاطا بوم — علبة أصابع بطاطا. بالدور كل واحد يسحب صبع. وحدة منها (مخفية، عشوائية) هي الفخ:
// اللي يسحبها تنفجر العلبة وتطير كل البطاطات — وهو الخسران. الفخ يتحدد على الخادم ولا ينكشف إلا بالانفجار.
import { rand, secs } from './util.js';

const INTRO_S = 3, BOOM_S = 3.5, TURN_S = 15;
const alive = (st) => st.order.filter(p => !st.left.includes(p));
const cur = (st) => st.order[st.turn % st.order.length];

function nextTurn(st, now) {
  st.turn++; let g = 0;
  while (st.left.includes(cur(st)) && g++ < 20) st.turn++;
  st.deadline = now + secs(TURN_S); st.phaseMs = secs(TURN_S);
}
function pull(st, u, id, now, auto = false) {
  const i = st.fries.indexOf(id); if (i < 0) return { error: 'bad_fry' };
  st.fries.splice(i, 1);
  st.seq++;
  if (id === st.trap) {
    st.boom = { seq: st.seq, by: u, fry: id, seed: rand(1e9), at: now, auto };
    st.loser = u; st.phase = 'boom'; st.deadline = now + secs(BOOM_S); st.phaseMs = secs(BOOM_S);
    return { ok: true, boom: true };
  }
  st.bag[u] = (st.bag[u] ?? 0) + 1;
  st.last = { seq: st.seq, by: u, fry: id, auto };
  nextTurn(st, now);
  return { ok: true, boom: false };
}
function finish(st, reason) {
  st.phase = 'finished'; st.deadline = null; st.reason = reason;
  st.winners = alive(st).filter(p => p !== st.loser);
  for (const p of st.players) st.points[p] = (st.bag[p] ?? 0) + (st.winners.includes(p) ? 6 : 0);
}

export default {
  minPlayers: 2, maxPlayers: 10, rematch: 'host',
  options: { fries: { values: ['normal', 'few', 'many'], default: 'normal' } },
  init({ players, options, now }) {
    const per = options.fries === 'few' ? 3 : options.fries === 'many' ? 7 : 5;
    const n = Math.min(40, Math.max(12, players.length * per));
    const fries = Array.from({ length: n }, (_, i) => 'f' + i);
    return {
      players: [...players], order: [...players].sort(() => rand(2) - 0.5), left: [],
      fries, total: n, trap: fries[rand(n)], looks: Object.fromEntries(fries.map(f => [f, rand(1000)])),
      turn: 0, phase: 'intro', deadline: now + secs(INTRO_S), phaseMs: secs(INTRO_S),
      bag: Object.fromEntries(players.map(p => [p, 0])), last: null, boom: null, loser: null, winners: [], points: {}, reason: null, seq: 0, peek: null,
    };
  },
  action(st, u, p, now) {
    if (!st.players.includes(u) || st.left.includes(u)) return { error: 'not_player' };
    if (st.phase !== 'turn') return { error: st.phase === 'intro' ? 'wait' : 'wrong_phase' };
    if (cur(st) !== u) return { error: 'not_your_turn' };
    if (p?.type === 'touch') {   // اللاعب يحوم على صبع (الباقين يشوفونه — توتر!)
      if (!st.fries.includes(p.fry)) return { error: 'bad_fry' };
      st.peek = { by: u, fry: p.fry }; return { ok: true };
    }
    if (p?.type !== 'pull') return { error: 'bad_action' };
    st.peek = null;
    return pull(st, u, p.fry, now);
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'intro') { st.phase = 'turn'; st.deadline = now + secs(TURN_S); st.phaseMs = secs(TURN_S); return true; }
    if (st.phase === 'turn') { st.peek = null; pull(st, cur(st), st.fries[rand(st.fries.length)], now, true); return true; }   // خلص الوقت: نسحب لك وحدة عشوائية
    if (st.phase === 'boom') { finish(st, st.boom?.auto ? 'auto' : 'boom'); return true; }
    return false;
  },
  playerLeft(st, u, now) {
    if (st.phase === 'finished') return false;
    if (!st.left.includes(u)) st.left.push(u);
    if (alive(st).length < 2) { st.phase = 'finished'; st.deadline = null; st.winners = alive(st); st.reason = 'left'; for (const p of st.winners) st.points[p] = 6; return true; }
    if (st.phase === 'turn' && cur(st) === u) nextTurn(st, now);
    return true;
  },
  view(st) {
    const out = st.phase === 'boom' || st.phase === 'finished';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, order: st.order, left: st.left,
      turnOf: st.phase === 'turn' ? cur(st) : null, fries: st.fries, total: st.total, looks: st.looks,
      bag: st.bag, last: st.last, boom: st.boom, peek: st.peek, loser: st.loser, winners: st.winners, points: st.points, reason: st.reason,
      trap: out ? st.trap : null,   // الفخ ما ينكشف إلا بعد الانفجار
      chance: st.phase === 'turn' && st.fries.length ? Math.round(100 / st.fries.length) : null,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: st.loser ? [st.loser] : [], draw: false, reason: st.reason, points: st.points };
  },
};
