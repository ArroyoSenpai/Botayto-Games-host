// إكس أو — كل المنطق على الخادم: الدور، صحة الحركة، الفوز، التعادل، المؤقت، الانسحاب
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const MAX_TIMEOUTS = 2; // مرتان متتاليتان بدون لعب = خسارة

function checkWin(b) {
  for (const l of LINES) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { mark: b[l[0]], line: l };
  return null;
}

function finish(state, { winnerMark = null, line = null, reason }) {
  state.phase = 'finished';
  state.turnDeadline = null;
  state.winnerMark = winnerMark;
  state.line = line;
  state.reason = reason;
}

function place(state, cell, now, auto = false) {
  const mark = state.turn;
  state.board[cell] = mark;
  state.moves.push({ cell, mark, auto, at: now });
  state.lastMove = cell;
  if (!auto) state.timeouts[mark] = 0;
  const w = checkWin(state.board);
  if (w) return finish(state, { winnerMark: w.mark, line: w.line, reason: 'line' });
  if (state.board.every(Boolean)) return finish(state, { reason: 'draw' });
  state.turn = mark === 'X' ? 'O' : 'X';
  state.turnDeadline = now + state.turnMs;
}

const markOf = (state, userId) => state.marks.X === userId ? 'X' : state.marks.O === userId ? 'O' : null;

export default {
  minPlayers: 2, maxPlayers: 2,
  options: { turnSeconds: { values: [10, 20, 30, 60], default: 20 } },

  init({ players, options, now, prev }) {
    // في الإعادة تتبدل العلامات: من كان O يصبح X ويبدأ
    let [x, o] = players;
    if (prev?.marks && players.includes(prev.marks.X) && players.includes(prev.marks.O)) { x = prev.marks.O; o = prev.marks.X; }
    const turnMs = Number(process.env.XO_TURN_MS) || (options.turnSeconds ?? 20) * 1000;
    return {
      board: Array(9).fill(null), marks: { X: x, O: o }, turn: 'X', phase: 'playing',
      turnMs, turnDeadline: now + turnMs, moves: [], lastMove: null,
      timeouts: { X: 0, O: 0 }, winnerMark: null, line: null, reason: null, round: (prev?.round ?? 0) + 1,
    };
  },

  action(state, userId, payload, now) {
    if (payload?.type !== 'move') return { error: 'bad_action' };
    if (state.phase !== 'playing') return { error: 'game_over' };
    const mark = markOf(state, userId);
    if (!mark) return { error: 'not_player' };
    if (mark !== state.turn) return { error: 'not_your_turn' };
    const cell = payload.cell;
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) return { error: 'bad_cell' };
    if (state.board[cell]) return { error: 'cell_taken' };
    place(state, cell, now);
    return { ok: true };
  },

  tick(state, now) {
    if (state.phase !== 'playing' || !state.turnDeadline || now < state.turnDeadline) return false;
    const mark = state.turn;
    state.timeouts[mark]++;
    if (state.timeouts[mark] >= MAX_TIMEOUTS) {
      finish(state, { winnerMark: mark === 'X' ? 'O' : 'X', reason: 'timeout' });
      return true;
    }
    const empty = state.board.map((v, i) => v ? -1 : i).filter(i => i >= 0);
    place(state, empty[Math.floor(Math.random() * empty.length)], now, true);
    return true;
  },

  playerLeft(state, userId) {
    const mark = markOf(state, userId);
    if (!mark || state.phase !== 'playing') return false;
    finish(state, { winnerMark: mark === 'X' ? 'O' : 'X', reason: 'forfeit' });
    return true;
  },

  view: (state) => ({
    board: state.board, marks: state.marks, turn: state.turn, phase: state.phase, turnDeadline: state.turnDeadline,
    turnMs: state.turnMs, lastMove: state.lastMove, timeouts: state.timeouts, winnerMark: state.winnerMark,
    line: state.line, reason: state.reason, round: state.round, moveCount: state.moves.length,
  }),

  isFinished: (state) => state.phase === 'finished',

  result(state) {
    const ids = [state.marks.X, state.marks.O];
    if (!state.winnerMark) return { winners: [], losers: [], draw: true, reason: state.reason };
    const w = state.marks[state.winnerMark];
    return { winners: [w], losers: ids.filter(id => id !== w), draw: false, reason: state.reason };
  },
};
