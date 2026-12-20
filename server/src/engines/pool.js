// بلياردو (8 كرات) — فريقين يتناوبون (لاعب أو أكثر لكل فريق). أول ما أحد يدخّل كرة يصير له نوعها (سادة/مقلّمة).
// تكمّل دورك لو دخّلت كرة من نوعك بدون خطأ. الخطأ (البيضاء دخلت، ما لمست شي، لمست غير نوعك) = الخصم ياخذ البيضاء بيده.
// الفوز: تدخّل الـ8 بعد ما تخلص نوعك. تدخلها بدري أو مع البيضاء = تخسر.
import { shuffle } from './util.js';
import { active, secs } from './framework/social.js';
import crypto from 'node:crypto';
import { strike, rack, group, freeSpot, FOOT } from './pool-physics.js';

const SHOT_S = 40;
const other = (t) => 1 - t;

function teamPlayers(st, t) { return st.order.filter((u, i) => i % 2 === t && !st.left.includes(u)); }
function currentShooter(st) { const ps = teamPlayers(st, st.turnTeam); return ps.length ? ps[st.turnIdx[st.turnTeam] % ps.length] : null; }
function passTurn(st) {
  st.turnIdx[st.turnTeam]++;            // اللاعب الجاي في نفس الفريق ياخذ دوره المرة الجاية
  st.turnTeam = other(st.turnTeam);
}
// الوقت يبدأ بعد ما توقف الكرات (wait = مدة حركة الضربة)
function setTurn(st, now, wait = 0) { st.turn = currentShooter(st); st.phase = 'aim'; st.phaseMs = secs(SHOT_S); st.deadline = now + wait + secs(SHOT_S); }
const remaining = (st, t) => { const g = st.groups[t]; if (!g) return 7; return st.balls.reduce((n, p, i) => n + (p && group(i) === g ? 1 : 0), 0); };
function finish(st, winTeam, reason) {
  st.phase = 'finished'; st.deadline = null; st.reason = reason; st.turn = null;
  st.winTeam = winTeam;
  st.winners = winTeam === null ? [] : st.order.filter((u, i) => i % 2 === winTeam && !st.left.includes(u));
  for (const u of st.players) st.points[u] = st.winners.includes(u) ? 15 : 3;
}

export default {
  minPlayers: 2, maxPlayers: 4, rematch: 'host',
  options: {},
  init({ players, now }) {
    const order = shuffle([...players]);
    const st = {
      players: [...players], left: [], order, balls: rack(crypto.randomInt(1, 2 ** 31)), groups: [null, null], turnTeam: 0, turnIdx: [0, 0],
      broke: false, ballInHand: false, last: null, seq: 0, potted: [[], []], fouls: [0, 0], msg: null,
      winTeam: null, winners: [], points: Object.fromEntries(players.map(p => [p, 0])), reason: null, phase: 'aim', deadline: null, phaseMs: 0, turn: null, busyUntil: 0,
    };
    setTurn(st, now);
    return st;
  },
  action(st, userId, p, now) {
    if (p?.type !== 'shot') return { error: 'bad_action' };
    if (st.phase !== 'aim') return { error: 'not_now' };
    if (now < st.busyUntil) return { error: 'balls_moving' };
    if (userId !== st.turn) return { error: 'not_your_turn' };
    const angle = Number(p.angle), power = Number(p.power);
    if (!Number.isFinite(angle) || !Number.isFinite(power) || power <= 0) return { error: 'bad_shot' };
    if (st.ballInHand) {   // البيضاء باليد: يحطها وين ما يبي (مكان فاضي)
      const x = Number(p.x), y = Number(p.y);
      if (p.x !== undefined) { if (!freeSpot(st.balls, x, y)) return { error: 'bad_spot' }; st.balls[0] = [x, y]; }
      else if (!st.balls[0] || !freeSpot(st.balls, st.balls[0][0], st.balls[0][1])) return { error: 'place_cue' };
    }
    const T = st.turnTeam, mine = st.groups[T], breakShot = !st.broke;
    const r = strike(st.balls, { angle, power });
    st.broke = true; st.ballInHand = false;
    const potted = r.potted, scratch = potted.includes(0), eight = potted.includes(8);
    // الخطأ
    let foul = null;
    if (scratch) foul = 'scratch';
    else if (r.first === null) foul = 'nohit';
    else if (!breakShot) {
      const target = mine ? (remaining(st, T) === 0 ? 'eight' : mine) : null;
      if (target && group(r.first) !== target) foul = 'wrong';
      if (!target && r.first === 8) foul = 'wrong';
    }
    st.balls = r.balls;
    for (const n of potted) if (n !== 0) st.potted[T].push(n);
    let msg = foul ? `foul_${foul}` : null;
    // الـ8
    if (eight) {
      if (breakShot) { st.balls[8] = freeSpot(st.balls, FOOT[0], FOOT[1]) ? [...FOOT] : [FOOT[0] + 40, FOOT[1]]; st.potted[T] = st.potted[T].filter(n => n !== 8); msg = 'eight_respot'; }
      else {
        const cleared = mine && st.balls.every((q, i) => !q || group(i) !== mine);
        const win = cleared && !foul;
        st.last = { seq: ++st.seq, start: now, ms: r.ms, frames: r.frames, potted, foul, by: userId, team: T, msg: win ? 'win8' : 'lose8' };
        st.busyUntil = now + r.ms;
        finish(st, win ? T : other(T), win ? 'eight' : 'eight_early');
        st.finishAt = now + r.ms;
        return { ok: true, potted, foul };
      }
    }
    // تحديد النوع (طاولة مفتوحة)
    let keep = false;
    const own = potted.filter(n => n !== 0 && n !== 8);
    if (!foul && !mine && own.length && !breakShot) { const g = group(own[0]); st.groups[T] = g; st.groups[other(T)] = g === 'solid' ? 'stripe' : 'solid'; msg = 'group_' + g; }
    if (!foul) keep = st.groups[T] ? own.some(n => group(n) === st.groups[T]) : own.length > 0;
    if (scratch) st.balls[0] = null;
    if (foul) { st.fouls[T]++; st.ballInHand = true; }
    st.last = { seq: ++st.seq, start: now, ms: r.ms, frames: r.frames, potted, foul, by: userId, team: T, msg };
    st.busyUntil = now + r.ms;
    if (!keep) passTurn(st);
    if (st.ballInHand && !st.balls[0]) st.balls[0] = [200, 200];   // نقترح مكان؛ اللاعب يقدر يحركها
    if (st.ballInHand && !freeSpot(st.balls, st.balls[0][0], st.balls[0][1])) { for (let x = 120; x < 700; x += 30) if (freeSpot(st.balls, x, 200)) { st.balls[0] = [x, 200]; break; } }
    setTurn(st, now, r.ms);
    return { ok: true, potted, foul, keep };
  },
  tick(st, now) {
    if (st.phase !== 'aim' || !st.deadline || now < st.deadline) return false;
    // انتهى الوقت = خطأ: الخصم ياخذ البيضاء
    st.last = { seq: ++st.seq, start: now, ms: 0, frames: [], potted: [], foul: 'time', by: st.turn, team: st.turnTeam, msg: 'foul_time' };
    st.fouls[st.turnTeam]++; st.ballInHand = true; passTurn(st);
    if (!st.balls[0]) st.balls[0] = [200, 200];
    setTurn(st, now);
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished') return;
    if (!st.left.includes(userId)) st.left.push(userId);
    for (const t of [0, 1]) if (!teamPlayers(st, t).length) return finish(st, other(t), 'left');
    if (st.turn === userId) setTurn(st, now);
  },
  view(st) {
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, order: st.order,
      teams: [0, 1].map(t => st.order.filter((u, i) => i % 2 === t)), balls: st.balls, groups: st.groups, turn: st.turn, turnTeam: st.turnTeam,
      ballInHand: st.ballInHand, broke: st.broke, last: st.last, busyUntil: st.busyUntil, potted: st.potted, fouls: st.fouls,
      winTeam: st.winTeam, winners: st.winners, points: st.points, reason: st.reason,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: active(st).filter(u => !st.winners.includes(u)), draw: false, reason: st.reason, points: st.points };
  },
};
