// لودو — 2 إلى 4 لاعبين. الخادم هو المرجع: النرد يُرمى على الخادم (crypto)، والحركات تُتحقق هنا فقط.
// المسار: 52 خانة مشتركة + 5 خانات بيت لكل لون + المركز. تقدم القطعة p: ‎-1 = القاعدة، 0..50 = المسار، 51..55 = عمود البيت، 56 = وصلت.
// القواعد: 6 للخروج من القاعدة · 6 = رمية إضافية · ثلاث ستات متتالية = يضيع الدور · أكل قطعة الخصم = رمية إضافية
// الخانات الآمنة (البدايات والنجوم) لا يُؤكل فيها · الوصول للمركز يحتاج رقماً مضبوطاً · وصول قطعة = رمية إضافية.
import { rand } from './util.js';
import { go, active, secs } from './framework/social.js';

export const COLORS = ['red', 'green', 'yellow', 'blue'];
export const START = { red: 0, green: 13, yellow: 26, blue: 39 };
export const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
export const HOME = 56, LAST_TRACK = 50;
const ROLL_S = 20, MOVE_S = 20, SHOW_S = 1.4;
// المقاعد حسب عدد اللاعبين (لاعبان متقابلان)
const SEATS = { 2: ['red', 'yellow'], 3: ['red', 'green', 'yellow'], 4: ['red', 'green', 'yellow', 'blue'] };

export const absOf = (color, p) => (p >= 0 && p <= LAST_TRACK ? (START[color] + p) % 52 : null);

/** الحركات الممكنة لنتيجة النرد */
export function legalMoves(st, userId, die) {
  const toks = st.tokens[userId], out = [];
  toks.forEach((p, i) => {
    if (p === HOME) return;
    if (p === -1) { if (die === 6 || die === 1) out.push(i); return; }   // 6 أو 1 يطلّعون القطعة
    if (p + die <= HOME) out.push(i);
  });
  return out;
}

function nextTurn(st, now, extra = false) {
  st.die = null; st.legal = []; st.moved = null;
  if (!extra) {
    st.sixes = 0;
    const order = st.order.filter(p => !st.left.includes(p) && !st.done.includes(p));
    if (!order.length) return;
    const i = order.indexOf(st.turn);
    st.turn = order[(i + 1) % order.length] ?? order[0];
  }
  go(st, 'roll', now, ROLL_S);
}

function finish(st, reason = 'home') {
  st.phase = 'finished'; st.deadline = null; st.reason = reason;
  const act = active(st);
  // الترتيب: من أنهى أولاً، ثم الأكثر قطعاً في المركز ثم الأكثر تقدماً
  const score = (u) => st.tokens[u].reduce((a, p) => a + (p === HOME ? 1000 : Math.max(0, p + 1)), 0);
  st.ranking = [...st.done.filter(u => act.includes(u)), ...act.filter(u => !st.done.includes(u)).sort((a, b) => score(b) - score(a))];
  st.winners = st.ranking.length ? [st.ranking[0]] : [];
}

function doRoll(st, userId, now) {
  const die = (st.forceDice?.shift?.()) ?? (rand(6) + 1);
  st.die = die; st.rolls++;
  st.event = { type: 'roll', by: userId, die };
  if (die === 6) st.sixes++;
  if (st.sixes >= 3) { // ثلاث ستات = يضيع الدور
    st.event = { type: 'three_sixes', by: userId, die };
    st.legal = []; go(st, 'show', now, SHOW_S); st.after = 'pass'; return;
  }
  st.legal = legalMoves(st, userId, die);
  if (!st.legal.length) { go(st, 'show', now, SHOW_S); st.after = 'pass'; return; }
  go(st, 'move', now, MOVE_S);
}

function doMove(st, userId, token, now) {
  const color = st.colors[userId], toks = st.tokens[userId];
  const from = toks[token], to = from === -1 ? 0 : from + st.die;
  toks[token] = to;
  let extra = st.die === 6, captured = [];
  const abs = absOf(color, to);
  if (abs !== null && !SAFE.includes(abs)) {
    for (const u of active(st)) {
      if (u === userId) continue;
      st.tokens[u].forEach((p, i) => { if (absOf(st.colors[u], p) === abs) { st.tokens[u][i] = -1; captured.push({ user: u, token: i }); } });
    }
  }
  if (captured.length) { extra = true; st.captures[userId] = (st.captures[userId] ?? 0) + captured.length; }
  if (to === HOME) extra = true;
  st.moved = { by: userId, token, from, to };
  st.lastMove = { by: userId, token, from, to, seq: (st.lastMove?.seq ?? 0) + 1, captured };   // يبقى بعد تغيّر الدور (عشان الشاشات تحرّك القطعة خانة خانة)
  st.event = captured.length ? { type: 'capture', by: userId, victims: captured.map(c => c.user) } : to === HOME ? { type: 'home', by: userId } : { type: 'move', by: userId };
  if (toks.every(p => p === HOME)) {
    st.done.push(userId);
    if ((st.options.mode ?? 'first') === 'first' || active(st).filter(u => !st.done.includes(u)).length <= 1) return finish(st);
    extra = false;
  }
  nextTurn(st, now, extra);
}

export default {
  minPlayers: 2, maxPlayers: 4, rematch: 'host',
  options: {
    mode: { values: ['first', 'all'], default: 'first', labels: { first: { ar: 'أول من يوصّل قطعه يفوز', en: 'First home wins' }, all: { ar: 'حتى نهاية الترتيب', en: 'Play for full ranking' } } },
  },
  init({ players, options, now }) {
    const seats = SEATS[players.length] ?? SEATS[4];
    const order = [...players];
    const colors = Object.fromEntries(order.map((p, i) => [p, seats[i]]));
    const st = {
      players: [...players], left: [], options, order, colors,
      tokens: Object.fromEntries(order.map(p => [p, [-1, -1, -1, -1]])),
      turn: order[0], die: null, legal: [], sixes: 0, rolls: 0, moved: null, event: null, done: [], captures: {}, winners: [], ranking: [], reason: null,
      phase: 'roll', deadline: now + secs(ROLL_S), phaseMs: secs(ROLL_S),
    };
    return st;
  },
  action(st, userId, p, now) {
    if (st.phase === 'finished') return { error: 'not_now' };
    if (st.turn !== userId) return { error: 'not_your_turn' };
    if (p?.type === 'roll') {
      if (st.phase !== 'roll') return { error: 'not_now' };
      doRoll(st, userId, now); return { ok: true, die: st.die };
    }
    if (p?.type === 'move') {
      if (st.phase !== 'move') return { error: 'not_now' };
      const t = Number(p.token);
      if (!Number.isInteger(t) || !st.legal.includes(t)) return { error: 'bad_choice' };
      doMove(st, userId, t, now); return { ok: true };
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (st.phase === 'finished' || !st.deadline || now < st.deadline) return false;
    if (st.phase === 'roll') doRoll(st, st.turn, now);                 // رمي تلقائي
    else if (st.phase === 'move') {                                    // حركة تلقائية: الأبعد تقدماً (أو الخروج من القاعدة)
      const toks = st.tokens[st.turn];
      const best = [...st.legal].sort((a, b) => toks[b] - toks[a])[0];
      doMove(st, st.turn, best, now);
    } else if (st.phase === 'show') nextTurn(st, now, false);
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    const remain = active(st).filter(u => !st.done.includes(u));
    if (active(st).length < 2 || remain.length < 1) { finish(st, 'forfeit'); return true; }
    if (remain.length === 1 && st.done.length === 0) { st.done.push(remain[0]); finish(st, 'forfeit'); return true; }
    if (st.turn === userId) nextTurn(st, now, false);
    return true;
  },
  view(st, userId) {
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, order: st.order, colors: st.colors,
      tokens: st.tokens, turn: st.turn, die: st.die, legal: st.turn === userId ? st.legal : [], sixes: st.sixes, moved: st.moved, lastMove: st.lastMove ?? null, event: st.event,
      done: st.done, captures: st.captures, winners: st.winners, ranking: st.ranking, reason: st.reason, me: userId, mode: st.options.mode ?? 'first',
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const act = active(st);
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: act.filter(p => !st.winners.includes(p)), draw: false, reason: st.reason };
  },
};
