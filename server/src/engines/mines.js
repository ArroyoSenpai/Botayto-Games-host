// حقل الألغام — بالدور: اكشف مربعات آمنة لتجمع جواهر متزايدة، أو احفظها قبل أن تنفجر. مواقع الألغام سرية في الخادم.
import { base, active, go, finishByPoints, pointsResult } from './framework/social.js';
import { shuffle, pick } from './util.js';
const TURN_S = 12, SIZE = 25;
function newBoard(st, now) {
  st.round++;
  st.mines = shuffle([...Array(SIZE).keys()]).slice(0, st.mineCount);
  st.revealed = {};          // index -> 'safe' | 'boom'
  st.streak = 0; st.pot = 0;
  nextTurn(st, now, st.round === 1);
}
function nextTurn(st, now, keep = false) {
  const act = active(st); if (!act.length) return;
  if (!keep) st.turnIdx = (st.turnIdx + 1) % act.length;
  st.turn = act[st.turnIdx % act.length]; st.streak = 0; st.pot = 0;
  go(st, 'turn', now, TURN_S);
}
const safeLeft = (st) => SIZE - st.mines.length - Object.values(st.revealed).filter(v => v === 'safe').length;
const minesLeft = (st) => st.mines.filter(m => !st.revealed[m]).length;
function endTurn(st, now) {
  if (!safeLeft(st) || !minesLeft(st)) {
    if (st.round >= st.rounds) return finishByPoints(st, 'rounds');
    go(st, 'board_done', now, 3.5); return;
  }
  nextTurn(st, now);
}
function bank(st, now) { st.points[st.turn] += st.pot; st.log.unshift({ p: st.turn, bank: st.pot }); st.log = st.log.slice(0, 8); endTurn(st, now); }
export default {
  minPlayers: 2, maxPlayers: 8, rematch: 'host',
  options: { mines: { values: [3, 5, 7], default: 5 }, rounds: { values: [2, 3, 4], default: 3 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), mineCount: options.mines ?? 5, rounds: options.rounds ?? 3, round: 0, turnIdx: 0, turn: null, log: [] };
    newBoard(st, now); return st;
  },
  action(st, userId, p, now) {
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    if (st.phase !== 'turn') return { error: 'not_now' };
    if (st.turn !== userId) return { error: 'not_your_turn' };
    if (p?.type === 'reveal') {
      const i = Number(p.cell);
      if (!Number.isInteger(i) || i < 0 || i >= SIZE) return { error: 'bad_choice' };
      if (st.revealed[i]) return { error: 'cell_taken' };
      if (st.mines.includes(i)) {
        st.revealed[i] = 'boom'; st.log.unshift({ p: userId, boom: i, lost: st.pot }); st.log = st.log.slice(0, 8); st.pot = 0;
        endTurn(st, now); return { ok: true, correct: false, note: 'boom' };
      }
      st.revealed[i] = 'safe'; st.streak++; st.pot += st.streak;
      if (!safeLeft(st)) { bank(st, now); return { ok: true, correct: true }; }
      st.deadline = now + st.phaseMs;           // كل كشف ناجح يجدد وقت الدور
      return { ok: true, correct: true };
    }
    if (p?.type === 'bank') { if (!st.pot) return { error: 'not_now' }; bank(st, now); return { ok: true }; }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'turn') {
      if (st.pot) bank(st, now);
      else { // لاعب خامل: الخادم يكشف مربعاً عشوائياً عنه حتى لا تتوقف اللوحة
        const hidden = [...Array(SIZE).keys()].filter(i => !st.revealed[i]);
        const i = pick(hidden);
        if (st.mines.includes(i)) { st.revealed[i] = 'boom'; st.log.unshift({ p: st.turn, boom: i, lost: 0, auto: true }); st.log = st.log.slice(0, 8); endTurn(st, now); }
        else { st.revealed[i] = 'safe'; st.pot = 1; bank(st, now); }
      }
    }
    else if (st.phase === 'board_done') newBoard(st, now);
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    const wasTurn = st.turn === userId;
    st.left.push(userId);
    if (active(st).length < 2) { finishByPoints(st, 'abandoned'); return true; }
    if (wasTurn) { st.turnIdx = Math.max(0, st.turnIdx - 1); st.pot = 0; endTurn(st, now); }
    return true;
  },
  // الألغام غير المكشوفة لا تُرسل أبداً حتى نهاية اللوحة
  view(st) {
    const over = st.phase === 'board_done' || st.phase === 'finished';
    const cells = Array.from({ length: SIZE }, (_, i) => st.revealed[i] ?? (over && st.mines.includes(i) ? 'mine' : null));
    return { phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, points: st.points, round: st.round, rounds: st.rounds, turn: st.turn,
      pot: st.pot, streak: st.streak, cells, minesLeft: minesLeft(st), safeLeft: safeLeft(st), mineCount: st.mineCount, log: st.log, winners: st.winners, reason: st.reason };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
