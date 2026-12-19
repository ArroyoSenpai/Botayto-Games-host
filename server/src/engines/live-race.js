// السباق المباشر — حركة لحظية من الخادم: تسارع بالطاقة، وقفز فوق الحواجز في التوقيت الصحيح
import { base, active, go } from './framework/social.js';
import { secs } from './util.js';
const SCALE = Number(process.env.TIME_SCALE) || 1;
const LEN = 1000, SPEED = 55, BOOST = 32, BOOST_COST = 25, REGEN = 14, HURDLES = [220, 480, 740], JUMP_WIN = 45, STUN = 1, MAX_S = 45;
function finishRace(st) {
  st.phase = 'finished'; st.deadline = null; st.reason = 'race';
  const order = [...st.players].filter(p => !st.left.includes(p)).sort((a, b) => (st.place[a] ?? 99) - (st.place[b] ?? 99) || st.pos[b] - st.pos[a]);
  st.order = order;
  order.forEach((p, i) => { st.points[p] = Math.max(1, order.length - i) * 2; });
}
export default {
  minPlayers: 1, maxPlayers: 8, rematch: 'host',
  options: { laps: { values: [1, 2], default: 1 } },
  init({ players, options, now, prev }) {
    const laps = options.laps ?? 1;
    const st = { ...base(players, options, prev), len: LEN * laps, hurdles: Array.from({ length: laps }, (_, l) => HURDLES.map(h => h + l * LEN)).flat(),
      pos: Object.fromEntries(players.map(p => [p, 0])), stamina: Object.fromEntries(players.map(p => [p, 100])), stunUntil: Object.fromEntries(players.map(p => [p, 0])),
      cleared: Object.fromEntries(players.map(p => [p, []])), jumpUntil: Object.fromEntries(players.map(p => [p, 0])), place: {}, finishMs: {}, lastT: now, order: [], events: [] };
    go(st, 'countdown', now, 3); return st;
  },
  action(st, userId, p, now) {
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    if (st.phase !== 'race') return { error: 'not_now' };
    if (st.place[userId]) return { error: 'not_now' };
    if (now < st.stunUntil[userId]) return { error: 'stunned' };
    if (p?.type === 'boost') {
      if (st.stamina[userId] < BOOST_COST) { st.stunUntil[userId] = now + secs(STUN); st.events.push({ p: userId, e: 'overheat', at: now }); return { ok: true, note: 'overheat' }; }
      st.stamina[userId] -= BOOST_COST; st.pos[userId] = Math.min(st.len, st.pos[userId] + BOOST); return { ok: true };
    }
    if (p?.type === 'jump') {
      const h = st.hurdles.find(x => !st.cleared[userId].includes(x) && x >= st.pos[userId]);
      if (h !== undefined && h - st.pos[userId] <= JUMP_WIN) { st.cleared[userId].push(h); st.jumpUntil[userId] = now + secs(0.6); return { ok: true, correct: true }; }
      st.stunUntil[userId] = now + secs(0.35); return { ok: true, correct: false, note: 'early' };   // قفزة في غير وقتها
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (st.phase === 'countdown') { if (now < st.deadline) return false; go(st, 'race', now, MAX_S); st.lastT = now; return true; }
    if (st.phase !== 'race') return false;
    const dt = Math.min(0.5, (now - st.lastT) / 1000 / SCALE); st.lastT = now;
    for (const p of active(st)) {
      if (st.place[p]) continue;
      st.stamina[p] = Math.min(100, st.stamina[p] + REGEN * dt);
      if (now < st.stunUntil[p]) continue;
      let np = st.pos[p] + SPEED * dt;
      const h = st.hurdles.find(x => !st.cleared[p].includes(x) && x > st.pos[p] && x <= np);
      if (h !== undefined) { np = h - 1; st.cleared[p].push(h); st.stunUntil[p] = now + secs(STUN); st.events.push({ p, e: 'trip', at: now }); }  // اصطدام بالحاجز
      st.pos[p] = Math.min(st.len, np);
      if (st.pos[p] >= st.len) { st.place[p] = Object.keys(st.place).length + 1; st.finishMs[p] = now - (st.deadline - secs(MAX_S)); }
    }
    st.events = st.events.filter(e => now - e.at < 1500);
    if (active(st).every(p => st.place[p]) || now >= st.deadline) finishRace(st);
    return true;
  },
  playerLeft(st, userId) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId); if (!active(st).length) finishRace(st); return true;
  },
  view(st) {
    return { phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, len: st.len, hurdles: st.hurdles, pos: st.pos, stamina: st.stamina,
      stunUntil: st.stunUntil, jumpUntil: st.jumpUntil, cleared: st.cleared, place: st.place, finishMs: st.finishMs, order: st.order, points: st.points, events: st.events, reason: st.reason,
      boostCost: BOOST_COST, jumpWindow: JUMP_WIN };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const pts = Object.fromEntries(st.players.map(p => [p, st.points[p] ?? 0]));
    const first = st.order.find(p => st.place[p] === 1);
    if (!first) return { winners: [], losers: [], draw: true, reason: 'no_finish', points: pts };
    return { winners: [first], losers: st.order.filter(p => p !== first), draw: false, reason: 'race', points: pts };
  },
};
