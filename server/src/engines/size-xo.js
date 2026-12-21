// إكس أو الأحجام — شبكة 3×3، فريقين (أزرق/أحمر)، كل واحد عنده 6 قطع: 2 صغيرة، 2 وسط، 2 كبيرة.
// القطعة الأكبر تغطي (تاكل) أي قطعة أصغر — لك أو لخصمك. بدورك: تحط قطعة جديدة، أو تحرك وحدة من قطعك الظاهرة.
// اللي تحت ما ينشاف (ذاكرة!). لو رفعت قطعة وبان تحتها خط لخصمك وما غطيته بنفس الحركة = هو يفوز.
import { secs, rand } from './util.js';

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const SIZES = [1, 2, 3];   // صغيرة، وسط، كبيرة
const MAX_MOVES = 80;
const top = (cell) => cell[cell.length - 1] ?? null;
const lineOf = (board, team) => LINES.find(l => l.every(i => top(board[i])?.t === team)) ?? null;
const other = (t) => (t === 'B' ? 'R' : 'B');
const key = (st) => st.board.map(c => c.map(p => p.t + p.s).join('')).join('|') + st.turn;

function legal(st, team) {
  const out = [];
  const can = (to, s) => { const tp = top(st.board[to]); return !tp || tp.s < s; };
  for (const s of SIZES) if (st.reserve[team][s] > 0) for (let to = 0; to < 9; to++) if (can(to, s)) out.push({ from: 'r', size: s, to });
  for (let f = 0; f < 9; f++) { const tp = top(st.board[f]); if (tp?.t !== team) continue; for (let to = 0; to < 9; to++) if (to !== f && can(to, tp.s)) out.push({ from: f, to }); }
  return out;
}
function finish(st, winTeam, reason, line = null) {
  st.phase = 'finished'; st.deadline = null; st.reason = reason; st.line = line;
  st.winners = winTeam ? [st.teams[winTeam]] : [];
  st.winTeam = winTeam;
}
function doMove(st, team, mv, now, auto = false) {
  let piece, revealed = null;
  if (mv.from === 'r') { st.reserve[team][mv.size]--; piece = { t: team, s: mv.size, id: `${team}${mv.size}${st.nextId++}` }; }
  else {
    piece = st.board[mv.from].pop();
    if (top(st.board[mv.from])) revealed = { cell: mv.from, piece: top(st.board[mv.from]) };
  }
  const ate = top(st.board[mv.to]);
  st.board[mv.to].push(piece);
  st.moves++;
  st.last = { seq: ++st.seq, team, from: mv.from, to: mv.to, piece, ate: ate ? { t: ate.t, s: ate.s } : null, revealed, auto };
  if (!auto) st.timeouts[team] = 0;
  // الفوز: لو بان خط للخصم (حتى لو صار لي خط بعد) — هو يفوز. (يعني لازم تغطيه بنفس الحركة)
  const theirs = lineOf(st.board, other(team)), mine = lineOf(st.board, team);
  if (theirs) return finish(st, other(team), revealed ? 'revealed' : 'line', theirs);
  if (mine) return finish(st, team, 'line', mine);
  const k = key(st); st.seen[k] = (st.seen[k] ?? 0) + 1;
  if (st.seen[k] >= 3) return finish(st, null, 'repeat');
  if (st.moves >= MAX_MOVES) return finish(st, null, 'too_long');
  st.turn = other(team); st.deadline = now + st.turnMs; st.phaseMs = st.turnMs;
  if (!legal(st, st.turn).length) finish(st, null, 'stuck');
}

export default {
  minPlayers: 2, maxPlayers: 2,
  options: { turnSeconds: { values: [30, 15, 60], default: 30 } },
  init({ players, options, now, prev }) {
    let [b, r] = players;
    if (prev?.teams && players.includes(prev.teams.B) && players.includes(prev.teams.R)) { b = prev.teams.R; r = prev.teams.B; }   // بالإعادة نبدّل
    const turnMs = secs([15, 30, 60].includes(Number(options.turnSeconds)) ? Number(options.turnSeconds) : 30);
    return {
      teams: { B: b, R: r }, players: [b, r], board: Array.from({ length: 9 }, () => []),
      reserve: { B: { 1: 2, 2: 2, 3: 2 }, R: { 1: 2, 2: 2, 3: 2 } }, turn: 'B', phase: 'playing',
      turnMs, deadline: now + turnMs, phaseMs: turnMs, moves: 0, seen: {}, last: null, seq: 0, nextId: 0, timeouts: { B: 0, R: 0 },
      winners: [], winTeam: null, line: null, reason: null, round: (prev?.round ?? 0) + 1,
    };
  },
  action(st, u, p, now) {
    if (st.phase !== 'playing') return { error: 'game_over' };
    const team = st.teams.B === u ? 'B' : st.teams.R === u ? 'R' : null;
    if (!team) return { error: 'not_player' };
    if (team !== st.turn) return { error: 'not_your_turn' };
    if (p?.type !== 'move') return { error: 'bad_action' };
    const to = Number(p.to), from = p.from === 'r' ? 'r' : Number(p.from), size = Number(p.size);
    if (!Number.isInteger(to) || to < 0 || to > 8) return { error: 'bad_cell' };
    let s;
    if (from === 'r') { if (!SIZES.includes(size)) return { error: 'bad_size' }; if (st.reserve[team][size] <= 0) return { error: 'no_piece' }; s = size; }
    else { if (!Number.isInteger(from) || from < 0 || from > 8 || from === to) return { error: 'bad_cell' }; const tp = top(st.board[from]); if (tp?.t !== team) return { error: 'not_your_piece' }; s = tp.s; }
    const tt = top(st.board[to]); if (tt && tt.s >= s) return { error: 'too_small' };
    doMove(st, team, { from, to, size: s }, now);
    return { ok: true };
  },
  tick(st, now) {
    if (st.phase !== 'playing' || now < st.deadline) return false;
    const team = st.turn; st.timeouts[team]++;
    if (st.timeouts[team] >= 2) { finish(st, other(team), 'timeout'); return true; }   // مرتين ورا بعض بدون لعب = خسارة
    const ls = legal(st, team);
    const safe = ls.filter(m => { const c = structuredClone({ board: st.board }); const b = c.board; let pc; if (m.from === 'r') pc = { t: team, s: m.size }; else pc = b[m.from].pop(); b[m.to].push(pc); return !lineOf(b, other(team)); });
    const pick = (safe.length ? safe : ls)[rand((safe.length ? safe : ls).length)];
    if (pick) doMove(st, team, pick, now, true); else finish(st, null, 'stuck');
    return true;
  },
  playerLeft(st, u) {
    if (st.phase !== 'playing') return false;
    const team = st.teams.B === u ? 'B' : st.teams.R === u ? 'R' : null; if (!team) return false;
    finish(st, other(team), 'left'); return true;
  },
  view(st) {
    // اللي تحت مخفي: نرسل القطعة الظاهرة بس (والذاكرة عليك!) — بعد النهاية نكشف كل شي
    const done = st.phase === 'finished';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, teams: st.teams, players: st.players, turn: st.turn, turnOf: st.phase === 'playing' ? st.teams[st.turn] : null,
      board: st.board.map(c => (done ? c.map(p => ({ t: p.t, s: p.s, id: p.id })) : (top(c) ? [{ t: top(c).t, s: top(c).s, id: top(c).id }] : []))),
      reserve: st.reserve, last: st.last, moves: st.moves, winners: st.winners, winTeam: st.winTeam, line: st.line, reason: st.reason, round: st.round,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    if (!st.winTeam) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: [st.teams[st.winTeam]], losers: [st.teams[other(st.winTeam)]], draw: false, reason: st.reason };
  },
};
export const _test = { legal, lineOf };
