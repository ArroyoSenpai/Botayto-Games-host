// ذاكرة الأزرار — لوحة مشتركة. وجه البطاقة يُرسل فقط عندما تُقلب.
import { secs, shuffle } from './util.js';
import { OBJECTS } from './data/group1.js';
const FLIPBACK_S = 1.4;
export default {
  minPlayers: 1, maxPlayers: 6, rematch: 'host',
  options: { pairs: { values: [6, 8, 10, 12], default: 8 }, turnSeconds: { values: [10, 15, 20], default: 15 } },
  init({ players, options, now }) {
    const faces = shuffle(OBJECTS).slice(0, options.pairs ?? 8).map(o => o.e);
    const cards = shuffle([...faces, ...faces]).map((e, id) => ({ id, e, matched: null }));
    const turnMs = secs(options.turnSeconds ?? 15);
    return { players: shuffle(players), left: [], cards, open: [], turn: 0, points: {}, turnMs, deadline: now + turnMs + secs(2), phaseMs: turnMs, phase: 'play', flipBackAt: null, winners: [], moves: 0 };
  },
  action(st, userId, p, now) {
    if (st.phase !== 'play') return { error: 'game_over' };
    if (p?.type !== 'flip') return { error: 'bad_action' };
    if (cur(st) !== userId) return { error: 'not_your_turn' };
    if (st.flipBackAt) return { error: 'not_now' };
    const c = st.cards[Number(p.id)];
    if (!c || c.matched || st.open.includes(c.id)) return { error: 'bad_choice' };
    st.open.push(c.id);
    if (st.open.length === 2) {
      st.moves++;
      const [a, b] = st.open.map(i => st.cards[i]);
      if (a.e === b.e) {
        a.matched = b.matched = userId; st.open = [];
        st.points[userId] = (st.points[userId] ?? 0) + 1;
        if (st.cards.every(x => x.matched)) return end(st), { ok: true, correct: true };
        st.deadline = now + st.turnMs; // تطابق = دور إضافي
        return { ok: true, correct: true };
      }
      st.flipBackAt = now + secs(FLIPBACK_S);
      return { ok: true, correct: false };
    }
    return { ok: true };
  },
  tick(st, now) {
    if (st.phase !== 'play') return false;
    if (st.flipBackAt && now >= st.flipBackAt) { st.open = []; st.flipBackAt = null; next(st, now); return true; }
    if (!st.flipBackAt && now >= st.deadline) { st.open = []; next(st, now); return true; }
    return false;
  },
  playerLeft(st, userId, now) {
    if (st.phase !== 'play' || st.left.includes(userId)) return false;
    const was = cur(st) === userId;
    st.left.push(userId);
    if (st.players.every(p => st.left.includes(p))) { end(st); return true; }
    if (was) { st.open = []; st.flipBackAt = null; next(st, now); }
    return true;
  },
  // البطاقات غير المقلوبة: بدون وجه (e) — لا يمكن الغش بقراءة البيانات
  view: (st) => ({
    phase: st.phase, deadline: st.flipBackAt ? null : st.deadline, phaseMs: st.phaseMs, current: st.phase === 'play' ? cur(st) : null, players: st.players, left: st.left, points: st.points, winners: st.winners, moves: st.moves,
    cards: st.cards.map(c => ({ id: c.id, e: c.matched || st.open.includes(c.id) ? c.e : null, matched: c.matched })), open: st.open,
  }),
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const pts = Object.fromEntries(st.players.map(p => [p, st.points[p] ?? 0]));
    const act = st.players.filter(p => !st.left.includes(p));
    if (!st.winners.length || st.winners.length === act.length && act.length > 1) return { winners: [], losers: [], draw: true, reason: 'tie', points: pts };
    return { winners: st.winners, losers: act.filter(p => !st.winners.includes(p)), draw: false, reason: 'pairs', points: pts };
  },
};
const cur = (st) => { const a = st.players.filter(p => !st.left.includes(p)); return a[st.turn % a.length]; };
function next(st, now) { st.turn++; st.deadline = now + st.turnMs; }
function end(st) {
  st.phase = 'finished'; st.deadline = null;
  const act = st.players.filter(p => !st.left.includes(p));
  const top = Math.max(0, ...act.map(p => st.points[p] ?? 0));
  st.winners = top > 0 ? act.filter(p => (st.points[p] ?? 0) === top) : [];
}
