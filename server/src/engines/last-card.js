// آخر ورقة (Last Card) — لعبة أوراق ألوان على طريقة «تخلّص من أوراقك»، 2 إلى 10 لاعبين.
// الخادم هو المرجع: يخلط ويوزّع (crypto)، كل لاعب يستلم أوراقه فقط، والباقون يرون العدد.
// العب ورقة بنفس اللون أو الرقم/الرمز، أو ورقة ملوّنة (تختار لوناً). الخاصة: تخطّي · عكس · +2 · لون · لون +4.
// لما تبقى معك ورقة واحدة لازم تضغط «آخر ورقة!» — إن نسيت ومسكك أحد قبل دور اللاعب التالي، تسحب ورقتين.
import { shuffle } from './util.js';
import { go, active } from './framework/social.js';

export const CARD_COLORS = ['r', 'g', 'b', 'y'];
const TURN_S = 25;
const val = (c) => (/^\d$/.test(c.v) ? Number(c.v) : c.v === 'w' || c.v === 'w4' ? 50 : 20);

export function makeDeck() {
  const d = []; let id = 1;
  for (const c of CARD_COLORS) {
    d.push({ id: id++, c, v: '0' });
    for (let n = 1; n <= 9; n++) for (let k = 0; k < 2; k++) d.push({ id: id++, c, v: String(n) });
    for (const v of ['skip', 'rev', 'd2']) for (let k = 0; k < 2; k++) d.push({ id: id++, c, v });
  }
  for (let k = 0; k < 4; k++) { d.push({ id: id++, c: 'k', v: 'w' }); d.push({ id: id++, c: 'k', v: 'w4' }); }
  return d; // 108 ورقة
}
export const playable = (card, top, color) => card.c === 'k' || card.c === color || card.v === top.v;

function draw(st, userId, n) {
  const got = [];
  for (let i = 0; i < n; i++) {
    if (!st.deck.length) { // إعادة خلط المرمي (عدا الورقة العليا)
      const top = st.discard.pop();
      st.deck = shuffle(st.discard.map(c => (c.v === 'w' || c.v === 'w4' ? { ...c, c: 'k' } : c))); st.discard = [top];
      if (!st.deck.length) break;
    }
    const c = st.deck.pop(); st.hands[userId].push(c); got.push(c);
  }
  return got;
}
const seat = (st) => st.order.filter(p => !st.left.includes(p));
// آخر حدث + آخر 3 أحداث (تنعرض في نص الطاولة)
function ev(st, e) { st.event = e; (st.events ??= []).push(e); if (st.events.length > 3) st.events.shift(); }
function step(st, from, k = 1) {
  const s = seat(st); const i = Math.max(0, s.indexOf(from));
  return s[((i + st.dir * k) % s.length + s.length) % s.length];
}
function startTurn(st, userId, now) {
  st.turn = userId; st.drawn = null; go(st, 'play', now, TURN_S);
}
function finish(st, winner, reason = 'empty') {
  st.phase = 'finished'; st.deadline = null; st.reason = reason;
  st.winners = winner ? [winner] : [];
  if (winner) st.points[winner] = active(st).filter(u => u !== winner).reduce((a, u) => a + st.hands[u].reduce((s, c) => s + val(c), 0), 0);
}

export default {
  minPlayers: 2, maxPlayers: 10, rematch: 'host',
  options: {
    hand: { values: [7, 5, 10], default: 7, labels: { 7: { ar: '7 أوراق', en: '7 cards' }, 5: { ar: '5 أوراق (سريعة)', en: '5 cards (quick)' }, 10: { ar: '10 أوراق', en: '10 cards' } } },
    stack: { values: ['off', 'on'], default: 'off', labels: { off: { ar: 'بدون تكديس +2', en: 'No +2 stacking' }, on: { ar: 'تكديس +2 و+4', en: 'Stack +2 / +4' } } },
  },
  init({ players, options, now }) {
    const order = shuffle([...players]);
    const st = {
      players: [...players], left: [], options, order, dir: 1, deck: shuffle(makeDeck()), discard: [], hands: Object.fromEntries(players.map(p => [p, []])),
      color: null, turn: null, drawn: null, pending: 0, called: {}, vulnerable: null, event: null, events: [], points: Object.fromEntries(players.map(p => [p, 0])),
      winners: [], reason: null, phase: 'play', deadline: null, phaseMs: 0, plays: 0,
    };
    for (const p of order) draw(st, p, Number(options.hand ?? 7));
    // الورقة الأولى: رقم عادي فقط
    let top; do { top = st.deck.pop(); if (!/^\d$/.test(top.v)) st.deck.unshift(top); } while (!/^\d$/.test(top.v));
    st.discard.push(top); st.color = top.c;
    startTurn(st, order[0], now);
    return st;
  },
  action(st, userId, p, now) {
    if (st.phase === 'finished') return { error: 'not_now' };
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    const hand = st.hands[userId], top = st.discard[st.discard.length - 1];
    // «آخر ورقة!» — في أي وقت (قبل أو بعد لعب ورقتك قبل الأخيرة)
    if (p?.type === 'call') {
      if (hand.length > 2) return { error: 'not_now' };
      st.called[userId] = true; if (st.vulnerable === userId) st.vulnerable = null;
      ev(st, { type: 'call', by: userId }); return { ok: true };
    }
    // مسك لاعب نسي ينادي
    if (p?.type === 'catch') {
      const v = st.vulnerable;
      if (!v || v === userId) return { error: 'not_now' };
      draw(st, v, 2); st.vulnerable = null; st.called[v] = false;
      ev(st, { type: 'caught', by: userId, target: v }); return { ok: true };
    }
    if (st.turn !== userId) return { error: 'not_your_turn' };
    if (p?.type === 'play') {
      const i = hand.findIndex(c => c.id === Number(p.id));
      if (i < 0) return { error: 'bad_choice' };
      const card = hand[i];
      if (st.drawn && card.id !== st.drawn) return { error: 'not_allowed' };             // بعد السحب: فقط الورقة المسحوبة
      if (st.pending) { if (!(st.options.stack === 'on' && (card.v === 'd2' || card.v === 'w4') && (card.v === top.v || card.v === 'w4'))) return { error: 'must_draw' }; }
      else if (!playable(card, top, st.color)) return { error: 'not_playable' };
      if (card.c === 'k' && !CARD_COLORS.includes(p.color)) return { error: 'pick_color' };
      hand.splice(i, 1); st.discard.push(card); st.plays++;
      st.color = card.c === 'k' ? p.color : card.c;
      st.vulnerable = null;
      if (hand.length === 1 && !st.called[userId] && !p.call) st.vulnerable = userId;     // نسي ينادي
      if (hand.length === 1 && p.call) st.called[userId] = true;
      if (hand.length !== 1) st.called[userId] = false;
      ev(st, { type: 'play', by: userId, card: { c: card.c, v: card.v }, color: st.color });
      if (!hand.length) { finish(st, userId); return { ok: true, win: true }; }
      let next = step(st, userId);
      if (card.v === 'rev') { st.dir *= -1; next = seat(st).length === 2 ? userId : step(st, userId); }
      if (card.v === 'skip') next = step(st, userId, 2);
      if (card.v === 'd2' || card.v === 'w4') {
        st.pending += card.v === 'd2' ? 2 : 4;
        if (st.options.stack !== 'on') { const victim = step(st, userId); draw(st, victim, st.pending); st.event.victim = victim; st.event.drew = st.pending; st.pending = 0; next = step(st, userId, 2); }
      }
      startTurn(st, next, now); return { ok: true };
    }
    if (p?.type === 'draw') {
      if (st.drawn) return { error: 'not_now' };
      if (st.vulnerable && st.vulnerable !== userId) st.vulnerable = null; // بدأ اللاعب التالي دوره — فاتت فرصة المسك
      if (st.pending) { // لازم تسحب المكدّس
        const n = st.pending; draw(st, userId, n); st.pending = 0; ev(st, { type: 'drew', by: userId, n });
        startTurn(st, step(st, userId), now); return { ok: true };
      }
      const [c] = draw(st, userId, 1); st.called[userId] = false;
      ev(st, { type: 'drew', by: userId, n: 1 });
      if (c && playable(c, top, st.color)) { st.drawn = c.id; return { ok: true, playable: true }; }  // يقدر يلعبها أو يمرر
      startTurn(st, step(st, userId), now); return { ok: true, playable: false };
    }
    if (p?.type === 'pass') {
      if (!st.drawn) return { error: 'not_now' };
      startTurn(st, step(st, userId), now); return { ok: true };
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (st.phase !== 'play' || !st.deadline || now < st.deadline) return false;
    // انتهى الوقت: يسحب تلقائياً ويمرر
    const u = st.turn;
    if (!st.drawn) draw(st, u, st.pending || 1);
    st.pending = 0; ev(st, { type: 'timeout', by: u });
    startTurn(st, step(st, u), now); return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    const wasTurn = st.turn === userId, next = step(st, userId);
    st.left.push(userId);
    st.deck.unshift(...st.hands[userId]); st.hands[userId] = [];   // أوراقه ترجع أسفل الكومة
    if (st.vulnerable === userId) st.vulnerable = null;
    if (active(st).length < 2) { finish(st, active(st)[0], 'forfeit'); return true; }
    if (wasTurn) startTurn(st, next, now);
    return true;
  },
  view(st, userId) {
    const top = st.discard[st.discard.length - 1];
    const mine = st.hands[userId] ?? null;
    const myTurn = st.turn === userId && st.phase === 'play';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, order: st.order, dir: st.dir,
      top: { c: top.c, v: top.v }, color: st.color, deck: st.deck.length, turn: st.turn, pending: st.pending,
      counts: Object.fromEntries(st.order.map(u => [u, st.hands[u].length])),
      hand: mine, // أوراقك فقط
      playableIds: myTurn && mine ? mine.filter(c => (st.drawn ? c.id === st.drawn : st.pending ? st.options.stack === 'on' && (c.v === 'd2' || c.v === 'w4') && (c.v === top.v || c.v === 'w4') : playable(c, top, st.color))).map(c => c.id) : [],
      drawn: myTurn ? st.drawn : null, vulnerable: st.vulnerable, called: st.called, event: st.event, events: st.events ?? [], stack: st.options.stack ?? 'off',
      winners: st.winners, points: st.points, reason: st.reason,
      // في النهاية تنكشف أوراق الجميع
      hands: st.phase === 'finished' ? st.hands : undefined,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const act = active(st);
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: act.filter(p => !st.winners.includes(p)), draw: false, reason: st.reason, points: st.points };
  },
};
