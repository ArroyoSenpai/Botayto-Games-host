// بولينق — كل لاعب عنده حارته ويرمي إطاره بنفس الوقت مع الباقين. الإطار: رميتين (والأخير لين 3 لو سترايك/سبير).
// الخادم يحسب الرمية (bowling-physics) ويرسل حركتها للمتصفحات، ويحسب النقاط بالطريقة الرسمية (سترايك/سبير).
import { go, active } from './framework/social.js';
import { roll, scoreOf, frameDone } from './bowling-physics.js';

const BETWEEN_S = 4;
const fresh = () => Array(10).fill(true);

function lane(st, p) { return st.lanes[p]; }
function startFrame(st, now) {
  for (const p of st.players) {
    const L = lane(st, p);
    L.standing = fresh(); L.done = st.left.includes(p);
    if (!L.frames[st.frame]) L.frames[st.frame] = [];
  }
  go(st, 'play', now, st.options.frameSeconds);
}
function endFrame(st, now) {
  for (const p of st.players) { const L = lane(st, p), f = L.frames[st.frame]; while (!frameDone(f, st.frame === st.n - 1)) f.push(0); }   // اللي ما رمى = صفر
  if (st.frame + 1 >= st.n) return finish(st);
  go(st, 'between', now, BETWEEN_S);
}
function finish(st, reason = 'done') {
  st.phase = 'finished'; st.deadline = null; st.reason = reason;
  const act = active(st);
  const tot = Object.fromEntries(st.players.map(p => [p, scoreOf(lane(st, p).frames, st.n).live]));
  st.totals = tot;
  if (!act.length) { st.winners = []; return; }
  const best = Math.max(...act.map(p => tot[p]));
  st.winners = act.filter(p => tot[p] === best);
  for (const p of act) st.points[p] = Math.round(tot[p] / 10) + (st.winners.includes(p) ? 5 : 0);
}

export default {
  minPlayers: 1, maxPlayers: 8, rematch: 'host',
  options: { frames: { values: [5, 10, 3], default: 5 }, frameSeconds: { values: [45, 60, 90], default: 45 } },
  init({ players, options, now }) {
    const n = [3, 5, 10].includes(Number(options.frames)) ? Number(options.frames) : 5;
    const st = {
      players: [...players], left: [], options: { frames: n, frameSeconds: Number(options.frameSeconds) || 45 }, n, frame: 0, seq: 0,
      lanes: Object.fromEntries(players.map(p => [p, { frames: [], standing: fresh(), done: false, busyUntil: 0, last: null, strikes: 0, spares: 0 }])),
      totals: {}, points: Object.fromEntries(players.map(p => [p, 0])), winners: [], reason: null, phase: 'play', deadline: null, phaseMs: 0,
    };
    startFrame(st, now);
    return st;
  },
  action(st, userId, p, now) {
    if (p?.type !== 'roll') return { error: 'bad_action' };
    if (st.phase !== 'play') return { error: 'wrong_phase' };
    const L = st.lanes[userId];
    if (!L || st.left.includes(userId)) return { error: 'not_player' };
    if (L.done) return { error: 'done' };
    if (now < L.busyUntil) return { error: 'ball_moving' };
    if (![p.x, p.angle, p.power].every(v => Number.isFinite(Number(v)))) return { error: 'bad_shot' };
    const f = L.frames[st.frame], last = st.frame === st.n - 1;
    const freshRack = L.standing.every(Boolean);
    const r = roll({ x: p.x, angle: p.angle, power: p.power, spin: p.spin }, L.standing);
    const n = r.knocked.length;
    f.push(n);
    for (const i of r.knocked) L.standing[i] = false;
    // النتيجة للعرض: سترايك = كلها من أول رمية على قوارير كاملة، سبير = كمّلت الباقي
    let kind = n === 0 ? (r.gutter ? 'gutter' : 'miss') : 'pins';
    if (freshRack && n === 10) { kind = 'strike'; L.strikes++; }
    else if (!freshRack && L.standing.every(s => !s)) { kind = 'spare'; L.spares++; }
    L.last = { seq: ++st.seq, start: now, ms: r.ms, frames: r.frames, n, kind, gutter: r.gutter, before: r.frames[0] };
    L.busyUntil = now + r.ms;
    if (frameDone(f, last)) L.done = true;
    else if (L.standing.every(s => !s)) L.standing = fresh();   // الإطار الأخير: بعد سترايك/سبير ترجع القوارير كلها
    return { ok: true, n, kind };
  },
  tick(st, now) {
    if (st.phase === 'play') {
      const moving = Math.max(0, ...Object.values(st.lanes).map(L => L.busyUntil));
      if (active(st).every(p => st.lanes[p].done) && now >= moving) { endFrame(st, now); return true; }
      if (st.deadline && now >= st.deadline && now >= moving) { endFrame(st, now); return true; }
    } else if (st.phase === 'between' && now >= st.deadline) { st.frame++; startFrame(st, now); return true; }
    return false;
  },
  playerLeft(st, userId) {
    if (st.phase === 'finished') return;
    if (!st.left.includes(userId)) st.left.push(userId);
    if (st.lanes[userId]) st.lanes[userId].done = true;
    if (!active(st).length) finish(st, 'empty');
  },
  view(st) {
    const sc = Object.fromEntries(st.players.map(p => [p, scoreOf(st.lanes[p].frames, st.n)]));
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, frame: st.frame, n: st.n,
      lanes: Object.fromEntries(st.players.map(p => { const L = st.lanes[p]; return [p, { frames: L.frames, standing: L.standing, done: L.done, busyUntil: L.busyUntil, last: L.last, cum: sc[p].cum, live: sc[p].live, strikes: L.strikes, spares: L.spares }]; })),
      winners: st.winners, points: st.points, reason: st.reason, totals: st.totals,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const act = active(st);
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: act.filter(p => !st.winners.includes(p)), draw: false, reason: st.reason, points: st.points };
  },
};
