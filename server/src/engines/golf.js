// قولف صغير — الكل يلعب نفس الحفرة بنفس الوقت (الكرات ما تصطدم ببعض).
// كل ضربة: الخادم يحسب المسار كامل ويرسله، والمتصفح يحرّكه. حد الضربات 6؛ اللي ما يدخل ياخذ 7.
// الماء يرجّع الكرة مكانها + ضربة عقوبة. الأقل مجموعاً بعد كل الحفر يفوز.
import { shuffle } from './util.js';
import { go, active } from './framework/social.js';
import { COURSES, simulate, pubCourse } from './golf-physics.js';

export const MAX_SHOTS = 6, FAIL = 7;
const BETWEEN_S = 5;

function startHole(st, now) {
  const c = COURSES[st.holes[st.hole]];
  st.balls = Object.fromEntries(st.players.map(p => [p, { pos: [...c.tee], shots: 0, done: st.left.includes(p), sunk: false, busyUntil: 0, last: null }]));
  go(st, 'play', now, st.options.holeSeconds);
}
function endHole(st, now) {
  for (const p of st.players) {
    const b = st.balls[p];
    const sc = st.left.includes(p) ? FAIL : b.sunk ? b.shots : FAIL;
    st.cards[p].push(sc); st.totals[p] += sc;
  }
  if (st.hole + 1 >= st.holes.length) return finish(st);
  go(st, 'between', now, BETWEEN_S);
}
function finish(st, reason = 'done') {
  st.phase = 'finished'; st.deadline = null; st.reason = reason;
  const act = active(st);
  if (!act.length) { st.winners = []; return; }
  const best = Math.min(...act.map(p => st.totals[p]));
  st.winners = act.filter(p => st.totals[p] === best);
  for (const p of act) st.points[p] = Math.max(0, st.holes.length * FAIL - st.totals[p]) + (st.winners.includes(p) ? 5 : 0);
}
const allDone = (st) => active(st).every(p => st.balls[p].done);

export default {
  minPlayers: 1, maxPlayers: 8, rematch: 'host',
  options: { holes: { values: [3, 6, 9], default: 6 }, holeSeconds: { values: [60, 90, 120], default: 90 } },
  init({ players, options, now }) {
    const n = Number(options.holes) || 6;
    const holes = shuffle(COURSES.map((_, i) => i)).slice(0, n).sort((a, b) => a - b); // من الأسهل للأصعب
    const st = {
      players: [...players], left: [], options: { holes: n, holeSeconds: Number(options.holeSeconds) || 90 },
      holes, hole: 0, balls: {}, cards: Object.fromEntries(players.map(p => [p, []])), totals: Object.fromEntries(players.map(p => [p, 0])),
      points: Object.fromEntries(players.map(p => [p, 0])), winners: [], reason: null, phase: 'play', deadline: null, phaseMs: 0, shotSeq: 0,
    };
    startHole(st, now);
    return st;
  },
  action(st, userId, p, now) {
    if (p?.type !== 'shot') return { error: 'bad_action' };
    if (st.phase !== 'play') return { error: 'wrong_phase' };
    const b = st.balls[userId];
    if (!b || st.left.includes(userId)) return { error: 'not_player' };
    if (b.done) return { error: 'done' };
    if (now < b.busyUntil) return { error: 'ball_moving' };
    const angle = Number(p.angle), power = Number(p.power);
    if (!Number.isFinite(angle) || !Number.isFinite(power) || power <= 0) return { error: 'bad_shot' };
    const c = COURSES[st.holes[st.hole]];
    const r = simulate(c, b.pos, angle, Math.min(1, power));
    b.shots += 1 + (r.water ? 1 : 0);
    b.pos = r.end; b.busyUntil = now + r.ms;
    b.last = { seq: ++st.shotSeq, path: r.path, start: now, ms: r.ms, water: r.water, sunk: r.sunk };
    if (r.sunk) { b.sunk = true; b.done = true; }
    else if (b.shots >= MAX_SHOTS) b.done = true;
    return { ok: true };
  },
  tick(st, now) {
    if (st.phase === 'play') {
      // ننتظر آخر كرة توقف قبل ما نقفل الحفرة (عشان الكل يشوف دخولها)
      const moving = Math.max(0, ...Object.values(st.balls).map(b => b.busyUntil));
      if (allDone(st) && now >= moving) { endHole(st, now); return true; }
      if (st.deadline && now >= st.deadline) {
        for (const p of active(st)) st.balls[p].done = true;
        endHole(st, now); return true;
      }
    } else if (st.phase === 'between' && now >= st.deadline) {
      st.hole++; startHole(st, now); return true;
    }
    return false;
  },
  playerLeft(st, userId) {
    if (st.phase === 'finished') return;
    if (!st.left.includes(userId)) st.left.push(userId);
    if (st.balls[userId]) st.balls[userId].done = true;
    if (!active(st).length) finish(st, 'empty');
  },
  view(st) {
    const c = COURSES[st.holes[st.hole]];
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left,
      hole: st.hole, holes: st.holes.length, course: pubCourse(c), maxShots: MAX_SHOTS, fail: FAIL,
      balls: Object.fromEntries(Object.entries(st.balls).map(([u, b]) => [u, { pos: b.pos, shots: b.shots, done: b.done, sunk: b.sunk, busyUntil: b.busyUntil, last: b.last }])),
      cards: st.cards, totals: st.totals, pars: st.holes.map(i => COURSES[i].par),
      winners: st.winners, points: st.points, reason: st.reason,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const act = active(st);
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: act.filter(p => !st.winners.includes(p)), draw: false, reason: st.reason, points: st.points };
  },
};

