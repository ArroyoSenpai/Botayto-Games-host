// بحريني ديل — لعبة أوراق تجارية (على طريقة «ديل»): اجمع 3 أطقم عقارات كاملة بألوان مختلفة وتفوز.
// كل دور: تسحب 2 (أو 5 لو يدك فاضية) وتلعب لين 3 أوراق: فلوس للبنك، عقار على الطاولة، أو أكشن.
// الدفع من البنك أو العقارات (بدون باقي). «لا والله» تلغي أي أكشن عليك، والثاني يقدر يردها بـ «لا والله» ثانية.
// الخادم هو المرجع: يخلط بـ crypto، كل لاعب يشوف يده بس، والطاولة (البنوك والعقارات) مكشوفة للكل.
import { shuffle } from './util.js';
import { go, active } from './framework/social.js';

// ---------- الألوان (الأطقم) ----------
// size: عدد العقارات للطقم الكامل · rent: الإيجار حسب عدد العقارات · v: قيمة ورقة العقار كفلوس
export const SETS = {
  brown: { size: 2, rent: [1, 2], v: 1, ar: 'بني', en: 'Brown', places: [['سترة', 'Sitra'], ['عسكر', 'Askar']] },
  sky: { size: 3, rent: [1, 2, 3], v: 1, ar: 'سماوي', en: 'Light blue', places: [['الحد', 'Hidd'], ['قلالي', 'Galali'], ['سماهيج', 'Samaheej']] },
  pink: { size: 3, rent: [1, 2, 4], v: 2, ar: 'وردي', en: 'Pink', places: [['مدينة عيسى', 'Isa Town'], ['مدينة حمد', 'Hamad Town'], ['الرفاع', 'Riffa']] },
  orange: { size: 3, rent: [1, 3, 5], v: 2, ar: 'برتقالي', en: 'Orange', places: [['البديع', 'Budaiya'], ['الجنبية', 'Janabiya'], ['سار', 'Saar']] },
  red: { size: 3, rent: [2, 3, 6], v: 3, ar: 'أحمر', en: 'Red', places: [['السنابس', 'Sanabis'], ['جدحفص', 'Jidhafs'], ['الماحوز', 'Mahooz']] },
  yellow: { size: 3, rent: [2, 4, 6], v: 3, ar: 'أصفر', en: 'Yellow', places: [['العدلية', 'Adliya'], ['الجفير', 'Juffair'], ['الحورة', 'Hoora']] },
  green: { size: 3, rent: [2, 4, 7], v: 4, ar: 'أخضر', en: 'Green', places: [['المنامة', 'Manama'], ['السيف', 'Seef'], ['ضاحية السيف', 'Seef District']] },
  navy: { size: 2, rent: [3, 8], v: 4, ar: 'كحلي', en: 'Navy', places: [['أمواج', 'Amwaj'], ['درة البحرين', 'Durrat Al Bahrain']] },
  rail: { size: 4, rent: [1, 2, 3, 4], v: 2, ar: 'المواصلات', en: 'Transport', places: [['مطار البحرين', 'Bahrain Airport'], ['ميناء خليفة', 'Khalifa Port'], ['جسر الملك فهد', 'King Fahd Causeway'], ['جسر الشيخ عيسى', 'Shaikh Isa Bridge']] },
  util: { size: 2, rent: [1, 2], v: 2, ar: 'الخدمات', en: 'Utilities', places: [['محطة الكهرباء', 'Power Station'], ['محطة التحلية', 'Desalination Plant']] },
};
export const COLORS = Object.keys(SETS);
const NO_BUILD = ['rail', 'util'];
// الأكشن: v = قيمتها كفلوس
export const ACTIONS = {
  dealbreaker: { n: 2, v: 5, ar: 'خذ الطقم', en: 'Take the Set', dar: 'اسرق طقم كامل من أي لاعب', den: 'Steal a complete set from any player' },
  justno: { n: 3, v: 4, ar: 'لا والله!', en: 'No Way!', dar: 'ألغِ أي أكشن عليك (ينلعب وقت الرد)', den: 'Cancel any action against you (played when responding)' },
  sly: { n: 3, v: 3, ar: 'خطفة', en: 'Snatch', dar: 'خذ عقار واحد من لاعب (مو من طقم كامل)', den: 'Take one property from a player (not from a full set)' },
  forced: { n: 3, v: 3, ar: 'بدّل غصب', en: 'Forced Swap', dar: 'بدّل عقار عندك بعقار عند لاعب (مو من طقم كامل)', den: 'Swap one of your properties with a player\'s (not from a full set)' },
  debt: { n: 3, v: 3, ar: 'هات الدين', en: 'Pay Up', dar: 'لاعب واحد يدفع لك 5', den: 'One player pays you 5' },
  birthday: { n: 3, v: 2, ar: 'عيد ميلادي', en: 'My Birthday', dar: 'كل اللاعبين يدفعون لك 2', den: 'Every player pays you 2' },
  passgo: { n: 10, v: 1, ar: 'يا حظي', en: 'Lucky Me', dar: 'اسحب ورقتين', den: 'Draw 2 cards' },
  house: { n: 3, v: 3, ar: 'بيت', en: 'House', dar: 'على طقم كامل: +3 للإيجار', den: 'On a full set: +3 rent' },
  hotel: { n: 2, v: 4, ar: 'فندق', en: 'Hotel', dar: 'على طقم فيه بيت: +4 للإيجار', den: 'On a set with a house: +4 rent' },
  double: { n: 2, v: 1, ar: 'ضاعف الإيجار', en: 'Double Rent', dar: 'العبها مع ورقة إيجار تضاعفه', den: 'Play with a rent card to double it' },
};
const MONEY = [[1, 6], [2, 5], [3, 3], [4, 3], [5, 2], [10, 1]];
const WILDS = [[['navy', 'green'], 4, 1], [['green', 'rail'], 4, 1], [['sky', 'rail'], 4, 1], [['util', 'rail'], 2, 1], [['sky', 'brown'], 1, 1], [['pink', 'orange'], 2, 2], [['red', 'yellow'], 3, 2], [['any'], 0, 2]];
const RENTS = [[['navy', 'green'], 2], [['red', 'yellow'], 2], [['pink', 'orange'], 2], [['sky', 'brown'], 2], [['rail', 'util'], 2], [['any'], 3]];
const TURN_S = 75, RESP_S = 25, HAND_MAX = 7, PLAYS = 3;

export function makeDeck() {
  const d = []; let id = 1;
  for (const [v, n] of MONEY) for (let i = 0; i < n; i++) d.push({ id: id++, k: 'money', v });
  for (const c of COLORS) SETS[c].places.forEach((p, i) => d.push({ id: id++, k: 'prop', color: c, v: SETS[c].v, name: { ar: p[0], en: p[1] }, idx: i }));
  for (const [colors, v, n] of WILDS) for (let i = 0; i < n; i++) d.push({ id: id++, k: 'wild', colors: colors[0] === 'any' ? ['any'] : colors, v });
  for (const [colors, n] of RENTS) for (let i = 0; i < n; i++) d.push({ id: id++, k: 'rent', colors, v: colors[0] === 'any' ? 3 : 1 });
  for (const [a, x] of Object.entries(ACTIONS)) for (let i = 0; i < x.n; i++) d.push({ id: id++, k: 'action', a, v: x.v });
  return d;   // 106 ورقة
}
const canColor = (card, color) => COLORS.includes(color) && (card.k === 'prop' ? card.color === color : card.k === 'wild' && (card.colors[0] === 'any' || card.colors.includes(color)));

// ---------- الطاولة ----------
const tbl = (st, u) => st.table[u];
const pile = (st, u, color) => tbl(st, u).props[color] ?? [];
const complete = (st, u, color) => {
  const p = pile(st, u, color);
  // طقم كامل = العدد كافي وفيه عقار حقيقي واحد على الأقل (مو كله جوكر ألوان)
  return p.length >= SETS[color].size && p.some(c => !(c.k === 'wild' && c.colors[0] === 'any'));
};
const fullSets = (st, u) => COLORS.filter(c => complete(st, u, c));
const rentOf = (st, u, color) => {
  const n = Math.min(pile(st, u, color).length, SETS[color].size); if (!n) return 0;
  const b = tbl(st, u).build[color] ?? {};
  return SETS[color].rent[n - 1] + (complete(st, u, color) && b.house ? 3 : 0) + (complete(st, u, color) && b.hotel ? 4 : 0);
};
// كل ما يقدر اللاعب يدفع فيه: البنك + العقارات + المباني
function assets(st, u) {
  const t = tbl(st, u), out = [...t.bank.map(c => ({ c, where: 'bank' }))];
  for (const color of COLORS) for (const c of pile(st, u, color)) out.push({ c, where: 'prop', color });
  for (const color of COLORS) { const b = t.build[color]; if (b?.house) out.push({ c: b.house, where: 'house', color }); if (b?.hotel) out.push({ c: b.hotel, where: 'hotel', color }); }
  return out;
}
const worth = (st, u) => assets(st, u).reduce((s, a) => s + a.c.v, 0);
// يشيل ورقة من طاولة اللاعب (ويرجع وين كانت)
function takeFrom(st, u, id) {
  const t = tbl(st, u);
  let i = t.bank.findIndex(c => c.id === id); if (i >= 0) return { c: t.bank.splice(i, 1)[0], where: 'bank' };
  for (const color of COLORS) {
    const p = t.props[color] ?? []; i = p.findIndex(c => c.id === id);
    if (i >= 0) { const c = p.splice(i, 1)[0]; if (!p.length) delete t.props[color]; fixBuild(st, u, color); return { c, where: 'prop', color }; }
    const b = t.build[color];
    if (b?.house?.id === id) { const c = b.house; delete b.house; if (b.hotel) { t.bank.push(b.hotel); delete b.hotel; } return { c, where: 'house', color }; }
    if (b?.hotel?.id === id) { const c = b.hotel; delete b.hotel; return { c, where: 'hotel', color }; }
  }
  return null;
}
// طقم فقد اكتماله: البيت والفندق ينزلون للبنك (يحتفظ بقيمتهم)
function fixBuild(st, u, color) {
  const t = tbl(st, u), b = t.build[color];
  if (b && !complete(st, u, color)) { if (b.house) t.bank.push(b.house); if (b.hotel) t.bank.push(b.hotel); delete t.build[color]; }
}
// ورقة توصل للاعب من دفع/سرقة: فلوس وأكشن للبنك، عقار لطقمه
function receive(st, u, got) {
  const t = tbl(st, u);
  if (got.where === 'prop') { const color = got.c.k === 'prop' ? got.c.color : canColor(got.c, got.color) ? got.color : got.c.colors[0] === 'any' ? got.color : got.c.colors[0]; (t.props[color] ??= []).push(got.c); }
  else t.bank.push(got.c);
}

function draw(st, u, n) {
  for (let i = 0; i < n; i++) {
    if (!st.deck.length) { st.deck = shuffle(st.discard); st.discard = []; if (!st.deck.length) break; }
    st.hands[u].push(st.deck.pop());
  }
}
const seat = (st) => st.order.filter(p => !st.left.includes(p));
const nextOf = (st, u) => { const s = seat(st); return s[(s.indexOf(u) + 1) % s.length]; };
// كل حدث له رقم متسلسل — الشاشة تعرف الجديد وتحرّكه (الأوراق تطير، الفلوس تنتقل…)
function log(st, e) { st.logSeq = (st.logSeq ?? 0) + 1; e.seq = st.logSeq; st.log.push(e); if (st.log.length > 8) st.log.shift(); }
function startTurn(st, u, now) {
  st.turn = u; st.playsLeft = PLAYS; st.pending = null; st.acted = false;
  draw(st, u, st.hands[u].length === 0 ? 5 : 2);
  go(st, 'play', now, TURN_S);
}
function checkWin(st, prefer) {
  const order = [prefer, ...seat(st).filter(x => x !== prefer)];
  for (const u of order) if (u && new Set(fullSets(st, u)).size >= 3) { finish(st, u, 'sets'); return true; }
  return false;
}
function finish(st, winner, reason) {
  st.phase = 'finished'; st.deadline = null; st.reason = reason; st.pending = null;
  st.winners = winner ? [winner] : [];
  if (winner) st.points[winner] = 10 + fullSets(st, winner).length;
}
function endTurn(st, now) {
  const u = st.turn;
  if (st.hands[u].length > HAND_MAX) { go(st, 'discard', now, RESP_S); return; }
  startTurn(st, nextOf(st, u), now);
}
const handTake = (st, u, id) => { const h = st.hands[u], i = h.findIndex(c => c.id === id); return i < 0 ? null : h.splice(i, 1)[0]; };
const inHand = (st, u, id) => st.hands[u].find(c => c.id === id);

// ---------- الأكشن اللي يحتاج رد ----------
// pending: { kind: 'pay'|'sly'|'forced'|'deal', by, card, queue: [{ u, amount }], cur, stage: 'target'|'actor', label }
function startPending(st, now, p) {
  st.pending = { ...p, stage: 'target' };
  nextTarget(st, now);
}
function nextTarget(st, now) {
  const p = st.pending;
  while (p.queue.length) {
    const q = p.queue.shift();
    if (st.left.includes(q.u)) continue;
    if (p.kind === 'pay' && worth(st, q.u) === 0) { log(st, { type: 'broke', u: q.u }); continue; }   // ما عنده شي يدفعه
    p.cur = q; p.stage = 'target'; go(st, 'respond', now, RESP_S); return;
  }
  st.pending = null;
  if (checkWin(st, st.turn)) return;
  if (st.playsLeft <= 0) endTurn(st, now); else go(st, 'play', now, TURN_S);
}
// تنفيذ الأكشن على الهدف الحالي (بعد ما قبل أو خلص وقته)
function resolveCur(st, now, payIds) {
  const p = st.pending, t = p.cur.u, by = p.by;
  if (p.kind === 'pay') {
    const ids = payIds ?? autoPay(st, t, p.cur.amount);
    let paid = 0;
    for (const id of ids) { const got = takeFrom(st, t, id); if (got) { paid += got.c.v; receive(st, by, got); } }
    log(st, { type: 'paid', u: t, to: by, n: paid });
  } else if (p.kind === 'sly') {
    const got = takeFrom(st, t, p.target); if (got) { receive(st, by, got); log(st, { type: 'stole', u: by, from: t, card: pubCard(got.c) }); }
  } else if (p.kind === 'forced') {
    const a = takeFrom(st, t, p.target), b = takeFrom(st, by, p.give);
    if (a) receive(st, by, a); if (b) receive(st, t, b);
    log(st, { type: 'swapped', u: by, with: t });
  } else if (p.kind === 'deal') {
    const tt = tbl(st, t), cards = tt.props[p.color] ?? [], b = tt.build[p.color];
    delete tt.props[p.color]; delete tt.build[p.color];
    const mine = tbl(st, by);
    // لو عنده نفس اللون: يندمج (والمباني تروح معه)
    (mine.props[p.color] ??= []).push(...cards);
    if (b) mine.build[p.color] = { ...(mine.build[p.color] ?? {}), ...b };
    log(st, { type: 'dealt', u: by, from: t, color: p.color });
  }
  nextTarget(st, now);
}
// دفع تلقائي: أقل مبلغ يغطي من البنك أولاً، وبعدين العقارات الأرخص اللي مو في طقم كامل
function autoPay(st, u, amount) {
  const t = tbl(st, u), bank = t.bank.map(c => ({ id: c.id, v: c.v }));
  const total = bank.reduce((s, c) => s + c.v, 0);
  if (total >= amount) {
    // أصغر مجموع ≥ المطلوب (برمجة ديناميكية على قيم البنك)
    const best = new Map([[0, []]]);
    for (const c of bank) for (const [s, ids] of [...best]) { const ns = s + c.v; if (!best.has(ns) || best.get(ns).length > ids.length + 1) best.set(ns, [...ids, c.id]); }
    const s = [...best.keys()].filter(x => x >= amount).sort((a, b) => a - b)[0];
    return best.get(s);
  }
  const ids = bank.map(c => c.id); let got = total;
  const rest = assets(st, u).filter(a => a.where !== 'bank' && a.c.v > 0)
    .sort((a, b) => (complete(st, u, a.color) - complete(st, u, b.color)) || (a.c.v - b.c.v));
  for (const a of rest) { if (got >= amount) break; ids.push(a.c.id); got += a.c.v; }
  return ids;
}
const pubCard = (c) => c && ({ id: c.id, k: c.k, v: c.v, color: c.color, colors: c.colors, a: c.a, name: c.name, idx: c.idx });

export default {
  minPlayers: 2, maxPlayers: 5, rematch: 'host',
  options: {},
  init({ players, now }) {
    const order = shuffle([...players]);
    const st = {
      players: [...players], left: [], options: {}, order, deck: shuffle(makeDeck()), discard: [],
      hands: Object.fromEntries(players.map(p => [p, []])),
      table: Object.fromEntries(players.map(p => [p, { bank: [], props: {}, build: {} }])),
      turn: null, playsLeft: 0, pending: null, log: [], points: Object.fromEntries(players.map(p => [p, 0])),
      winners: [], reason: null, phase: 'play', deadline: null, phaseMs: 0,
    };
    for (const p of order) draw(st, p, 5);
    startTurn(st, order[0], now);
    return st;
  },
  action(st, userId, p, now) {
    if (st.phase === 'finished') return { error: 'not_now' };
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };

    // ---------- الرد على أكشن ----------
    if (st.phase === 'respond') {
      const pd = st.pending, target = pd.cur.u;
      const responder = pd.stage === 'target' ? target : pd.by;
      if (userId !== responder) return { error: 'not_your_turn' };
      if (p?.type === 'no') {
        const c = inHand(st, userId, Number(p.id));
        if (!c || c.a !== 'justno') return { error: 'bad_choice' };
        handTake(st, userId, c.id); st.discard.push(c);
        log(st, { type: 'no', u: userId });
        pd.stage = pd.stage === 'target' ? 'actor' : 'target';
        // صاحب الأكشن ما عنده «لا والله» يرد فيها → تنلغي على طول
        if (pd.stage === 'actor' && !st.hands[pd.by].some(x => x.a === 'justno')) { log(st, { type: 'cancelled', u: target }); nextTarget(st, now); return { ok: true }; }
        go(st, 'respond', now, RESP_S); return { ok: true };
      }
      if (pd.stage === 'actor') {   // صاحب الأكشن قبل الإلغاء
        if (p?.type !== 'accept') return { error: 'bad_action' };
        log(st, { type: 'cancelled', u: target }); nextTarget(st, now); return { ok: true };
      }
      if (pd.kind === 'pay') {
        if (p?.type === 'pay') {
          const ids = [...new Set((p.ids ?? []).map(Number))];
          const mine = new Map(assets(st, target).map(a => [a.c.id, a.c]));
          if (!ids.every(id => mine.has(id))) return { error: 'bad_choice' };
          const sum = ids.reduce((s, id) => s + mine.get(id).v, 0), all = worth(st, target);
          if (sum < pd.cur.amount && sum < all) return { error: 'not_enough' };
          resolveCur(st, now, ids); return { ok: true };
        }
        if (p?.type === 'autopay') { resolveCur(st, now); return { ok: true }; }
        return { error: 'bad_action' };
      }
      if (p?.type === 'accept') { resolveCur(st, now); return { ok: true }; }
      return { error: 'bad_action' };
    }

    // ---------- رمي الزايد في آخر الدور ----------
    if (st.phase === 'discard') {
      if (userId !== st.turn || p?.type !== 'discard') return { error: 'not_now' };
      const need = st.hands[userId].length - HAND_MAX, ids = [...new Set((p.ids ?? []).map(Number))];
      if (ids.length !== need || !ids.every(id => inHand(st, userId, id))) return { error: 'bad_choice' };
      for (const id of ids) st.discard.push(handTake(st, userId, id));
      startTurn(st, nextOf(st, userId), now); return { ok: true };
    }

    // ---------- دورك ----------
    if (userId !== st.turn) return { error: 'not_your_turn' };
    const me = userId, t = tbl(st, me);
    if (p?.type === 'end') { endTurn(st, now); return { ok: true }; }
    // تحريك جوكر بين الألوان (مجاني)
    if (p?.type === 'move') {
      const c = COLORS.flatMap(col => pile(st, me, col)).find(x => x.id === Number(p.id));
      if (!c || c.k !== 'wild' || !canColor(c, p.color)) return { error: 'bad_choice' };
      const from = COLORS.find(col => pile(st, me, col).includes(c));
      if (from === p.color) return { error: 'bad_choice' };
      takeFrom(st, me, c.id); (t.props[p.color] ??= []).push(c);
      if (checkWin(st, me)) return { ok: true };
      return { ok: true };
    }
    if (st.playsLeft <= 0) return { error: 'no_plays' };
    const c = inHand(st, me, Number(p?.id));
    if (!c) return { error: 'bad_choice' };
    const spend = () => { handTake(st, me, c.id); st.playsLeft--; st.acted = true; st.idleTurns = 0; };

    if (p.type === 'bank') {
      if (c.k === 'prop' || c.k === 'wild') return { error: 'bad_choice' };   // العقارات ما تنحط في البنك
      spend(); t.bank.push(c); log(st, { type: 'bank', u: me, v: c.v, card: pubCard(c) });
      if (st.playsLeft <= 0) endTurn(st, now); return { ok: true };
    }
    if (p.type === 'prop') {
      if (!canColor(c, p.color)) return { error: 'bad_choice' };
      spend(); (t.props[p.color] ??= []).push(c); log(st, { type: 'prop', u: me, card: pubCard(c), color: p.color });
      if (checkWin(st, me)) return { ok: true };
      if (st.playsLeft <= 0) endTurn(st, now); return { ok: true };
    }
    if (p.type !== 'action') return { error: 'bad_action' };
    const others = seat(st).filter(u => u !== me);
    const target = p.target && others.includes(p.target) ? p.target : null;

    if (c.k === 'rent') {
      const color = p.color;
      if (!COLORS.includes(color) || !(c.colors[0] === 'any' || c.colors.includes(color)) || !pile(st, me, color).length) return { error: 'bad_choice' };
      if (c.colors[0] === 'any' && !target) return { error: 'need_target' };
      const doubles = [...new Set((p.double ?? []).map(Number))];
      if (doubles.length > st.playsLeft - 1 || !doubles.every(id => inHand(st, me, id)?.a === 'double')) return { error: 'bad_choice' };
      const amount = rentOf(st, me, color) * 2 ** doubles.length;
      spend(); st.discard.push(c);
      for (const id of doubles) { st.discard.push(handTake(st, me, id)); st.playsLeft--; }
      log(st, { type: 'rent', u: me, color, n: amount, x: 2 ** doubles.length });
      startPending(st, now, { kind: 'pay', by: me, card: pubCard(c), label: 'rent', color, queue: (target ? [target] : others).map(u => ({ u, amount })) });
      return { ok: true };
    }
    if (c.k !== 'action') return { error: 'bad_choice' };
    const A = c.a;
    if (A === 'justno' || A === 'double') return { error: 'bad_choice' };   // تنلعب وقت الرد / مع ورقة إيجار
    if (A === 'passgo') { spend(); st.discard.push(c); draw(st, me, 2); log(st, { type: 'passgo', u: me }); if (st.playsLeft <= 0) endTurn(st, now); return { ok: true }; }
    if (A === 'house' || A === 'hotel') {
      const color = p.color, b = t.build[color] ?? {};
      if (!COLORS.includes(color) || NO_BUILD.includes(color) || !complete(st, me, color)) return { error: 'bad_choice' };
      if (A === 'house' && b.house) return { error: 'bad_choice' };
      if (A === 'hotel' && (!b.house || b.hotel)) return { error: 'bad_choice' };
      spend(); t.build[color] = { ...b, [A]: c }; log(st, { type: A, u: me, color });
      if (st.playsLeft <= 0) endTurn(st, now); return { ok: true };
    }
    if (A === 'birthday') {
      spend(); st.discard.push(c); log(st, { type: 'birthday', u: me });
      startPending(st, now, { kind: 'pay', by: me, card: pubCard(c), label: 'birthday', queue: others.map(u => ({ u, amount: 2 })) }); return { ok: true };
    }
    if (A === 'debt') {
      if (!target) return { error: 'need_target' };
      spend(); st.discard.push(c); log(st, { type: 'debt', u: me, to: target });
      startPending(st, now, { kind: 'pay', by: me, card: pubCard(c), label: 'debt', queue: [{ u: target, amount: 5 }] }); return { ok: true };
    }
    if (A === 'sly') {
      if (!target) return { error: 'need_target' };
      const color = COLORS.find(col => pile(st, target, col).some(x => x.id === Number(p.card)));
      if (!color || complete(st, target, color)) return { error: 'bad_choice' };
      spend(); st.discard.push(c); log(st, { type: 'sly', u: me, to: target });
      startPending(st, now, { kind: 'sly', by: me, card: pubCard(c), target: Number(p.card), queue: [{ u: target }] }); return { ok: true };
    }
    if (A === 'forced') {
      if (!target) return { error: 'need_target' };
      const tc = COLORS.find(col => pile(st, target, col).some(x => x.id === Number(p.card)));
      const mc = COLORS.find(col => pile(st, me, col).some(x => x.id === Number(p.give)));
      if (!tc || !mc || complete(st, target, tc) || complete(st, me, mc)) return { error: 'bad_choice' };
      spend(); st.discard.push(c); log(st, { type: 'forced', u: me, to: target });
      startPending(st, now, { kind: 'forced', by: me, card: pubCard(c), target: Number(p.card), give: Number(p.give), queue: [{ u: target }] }); return { ok: true };
    }
    if (A === 'dealbreaker') {
      if (!target || !complete(st, target, p.color)) return { error: 'bad_choice' };
      spend(); st.discard.push(c); log(st, { type: 'dealbreaker', u: me, to: target, color: p.color });
      startPending(st, now, { kind: 'deal', by: me, card: pubCard(c), color: p.color, queue: [{ u: target }] }); return { ok: true };
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (st.phase === 'finished' || !st.deadline || now < st.deadline) return false;
    if (st.phase === 'respond') {
      const pd = st.pending;
      if (pd.stage === 'actor') { log(st, { type: 'cancelled', u: pd.cur.u }); nextTarget(st, now); }
      else { log(st, { type: 'timeout', u: pd.cur.u }); resolveCur(st, now); }
      return true;
    }
    if (st.phase === 'discard') {   // يرمي أرخص الأوراق تلقائياً
      const u = st.turn, h = st.hands[u].sort((a, b) => a.v - b.v);
      while (h.length > HAND_MAX) st.discard.push(h.shift());
      startTurn(st, nextOf(st, u), now); return true;
    }
    log(st, { type: 'timeout', u: st.turn });
    // دورتين كاملة بدون أي لعب = الكل طنّش → تنتهي بدون فائز
    st.idleTurns = st.acted ? 0 : (st.idleTurns ?? 0) + 1;
    if (st.idleTurns >= 2 * seat(st).length) { finish(st, null, 'idle'); return true; }
    endTurn(st, now); return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    const wasTurn = st.turn === userId, next = nextOf(st, userId);
    st.left.push(userId);
    st.discard.push(...st.hands[userId]); st.hands[userId] = [];
    if (active(st).length < 2) { finish(st, active(st)[0], 'forfeit'); return true; }
    if (st.pending) {
      if (st.pending.by === userId) st.pending = null;
      else if (st.pending.cur?.u === userId) { nextTarget(st, now); return true; }
      else st.pending.queue = st.pending.queue.filter(q => q.u !== userId);
    }
    if (wasTurn) startTurn(st, next, now);
    else if (!st.pending && st.phase === 'respond') go(st, 'play', now, TURN_S);
    return true;
  },
  view(st, userId) {
    const pub = (u) => {
      const t = tbl(st, u);
      return {
        bank: t.bank.map(pubCard), bankTotal: t.bank.reduce((s, c) => s + c.v, 0), hand: st.hands[u].length,
        props: Object.fromEntries(COLORS.filter(c => pile(st, u, c).length).map(c => [c, { cards: pile(st, u, c).map(pubCard), full: complete(st, u, c), rent: rentOf(st, u, c), house: !!t.build[c]?.house, hotel: !!t.build[c]?.hotel }])),
        sets: fullSets(st, u).length,
      };
    };
    const pd = st.pending;
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, order: st.order, turn: st.turn, playsLeft: st.playsLeft,
      deck: st.deck.length, top: pubCard(st.discard[st.discard.length - 1]) ?? null,
      table: Object.fromEntries(st.order.map(u => [u, pub(u)])),
      hand: st.hands[userId]?.map(pubCard) ?? null,
      pending: pd ? { kind: pd.kind, by: pd.by, label: pd.label ?? pd.card?.a, card: pd.card, color: pd.color, target: pd.target, give: pd.give, cur: pd.cur, stage: pd.stage, waiting: pd.stage === 'target' ? pd.cur.u : pd.by } : null,
      discardNeed: st.phase === 'discard' && st.turn === userId ? st.hands[userId].length - HAND_MAX : 0,
      log: st.log, winners: st.winners, points: st.points, reason: st.reason,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const act = active(st);
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: act.filter(p => !st.winners.includes(p)), draw: false, reason: st.reason, points: st.points };
  },
};
