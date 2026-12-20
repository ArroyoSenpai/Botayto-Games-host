// إمبراطورية العقار — لعبة لوح عقارات (على طريقة ألعاب الشراء والإيجار): ارمِ النردين، امشِ على اللوح، اشترِ المدن،
// خذ إيجار من اللي يوقف عندك، ابنِ بيوت وفنادق لما تكمّل لون، وآخر واحد ما أفلس (أو الأغنى بعد عدد الجولات) يفوز.
// الخادم هو المرجع: النرد بـ crypto، كل الفلوس والعقارات هنا، والواجهة ترسل اختيارات بس.
import { shuffle } from './util.js';
import { go, active } from './framework/social.js';
import crypto from 'node:crypto';

export const START_CASH = 1500, PASS_GO = 200, JAIL_FINE = 50, BOARD_N = 32, JAIL = 8, GOTO_JAIL = 24;
const GROUPS = {
  brown: { c: '#8b5a2b', house: 50 }, sky: { c: '#38bdf8', house: 50 }, pink: { c: '#ec4899', house: 100 }, orange: { c: '#f97316', house: 100 },
  red: { c: '#ef4444', house: 150 }, yellow: { c: '#eab308', house: 150 }, green: { c: '#16a34a', house: 200 }, navy: { c: '#1e3a8a', house: 200 },
};
export { GROUPS };
const P = (g, ar, en, price, rent) => ({ t: 'prop', g, name: { ar, en }, price, rent });   // rent = الإيجار الأساسي
const ST = (ar, en) => ({ t: 'station', name: { ar, en }, price: 200 });
export const BOARD = [
  { t: 'start', name: { ar: 'البداية', en: 'Start' } },
  P('brown', 'حائل', 'Hail', 60, 4), { t: 'chance', name: { ar: 'حظ', en: 'Chance' } }, P('brown', 'الجوف', 'Al Jouf', 60, 4),
  { t: 'tax', name: { ar: 'ضريبة', en: 'Tax' }, amount: 100 }, ST('المطار', 'Airport'), P('sky', 'تبوك', 'Tabuk', 100, 6), P('sky', 'العلا', 'AlUla', 100, 6),
  { t: 'jail', name: { ar: 'السجن', en: 'Jail' } },
  P('sky', 'ينبع', 'Yanbu', 120, 8), P('pink', 'أبها', 'Abha', 140, 10), { t: 'util', name: { ar: 'الكهرباء', en: 'Power Co.' }, price: 150 }, P('pink', 'جازان', 'Jazan', 140, 10),
  ST('القطار', 'Railway'), P('pink', 'نجران', 'Najran', 160, 12), P('orange', 'الطائف', 'Taif', 180, 14),
  { t: 'rest', name: { ar: 'استراحة', en: 'Rest stop' } },
  P('orange', 'القصيم', 'Qassim', 180, 14), { t: 'chance', name: { ar: 'حظ', en: 'Chance' } }, P('orange', 'الأحساء', 'Al Ahsa', 200, 16), P('red', 'الدمام', 'Dammam', 220, 18),
  ST('الميناء', 'Seaport'), P('red', 'الخبر', 'Khobar', 220, 18), P('red', 'الظهران', 'Dhahran', 240, 20),
  { t: 'gotojail', name: { ar: 'روح السجن', en: 'Go to jail' } },
  P('yellow', 'جدة', 'Jeddah', 260, 22), P('yellow', 'أبحر', 'Obhur', 260, 22), ST('المترو', 'Metro'), P('green', 'الرياض', 'Riyadh', 300, 26),
  P('green', 'الدرعية', 'Diriyah', 300, 26), P('navy', 'نيوم', 'NEOM', 350, 35), P('navy', 'البحر الأحمر', 'Red Sea', 400, 50),
];
// الإيجار حسب البناء: أرض، 1-4 بيوت، فندق (5)
const LEVEL_X = [1, 5, 15, 40, 55, 70];
export const CHANCE = [
  { k: 'cash', n: 150, ar: 'ربحت مسابقة الحي! +150', en: 'You won the neighborhood contest! +150' },
  { k: 'cash', n: 100, ar: 'استرداد ضريبة +100', en: 'Tax refund +100' },
  { k: 'cash', n: -50, ar: 'مخالفة سرعة −50', en: 'Speeding ticket −50' },
  { k: 'cash', n: -100, ar: 'صيانة السيارة −100', en: 'Car repairs −100' },
  { k: 'goto', to: 0, ar: 'روح للبداية وخذ 200', en: 'Advance to Start, collect 200' },
  { k: 'goto', to: 28, ar: 'رحلة للرياض!', en: 'Trip to Riyadh!' },
  { k: 'jail', ar: 'روح السجن مباشرة', en: 'Go straight to jail' },
  { k: 'back', n: 3, ar: 'ارجع 3 خانات', en: 'Go back 3 spaces' },
  { k: 'free', ar: 'كرت طلعة من السجن', en: 'Get out of jail free card' },
  { k: 'each', n: -25, ar: 'عزمت الكل على عشاء: ادفع 25 لكل لاعب', en: 'You treat everyone to dinner: pay 25 each' },
  { k: 'each', n: 25, ar: 'عيد ميلادك! كل لاعب يعطيك 25', en: 'Your birthday! Everyone gives you 25' },
  { k: 'station', ar: 'روح لأقرب محطة', en: 'Advance to the nearest station' },
  { k: 'repair', n: 25, ar: 'صيانة العقارات: 25 لكل بيت', en: 'Property repairs: 25 per house' },
];
const ROLL_S = 25, BUY_S = 20, DONE_S = 15, DEBT_S = 30;
const dice = () => [crypto.randomInt(1, 7), crypto.randomInt(1, 7)];

const tile = (i) => BOARD[i];
const owner = (st, i) => st.own[i]?.by ?? null;
const groupTiles = (g) => BOARD.map((b, i) => (b.g === g ? i : -1)).filter(i => i >= 0);
export const hasSet = (st, u, g) => groupTiles(g).every(i => owner(st, i) === u);
const stationsOf = (st, u) => BOARD.filter((b, i) => b.t === 'station' && owner(st, i) === u).length;
const alive = (st) => active(st).filter(u => !st.broke.includes(u));
function log(st, e) { st.log.push({ ...e, seq: ++st.seq }); if (st.log.length > 10) st.log.shift(); }
function pay(st, from, to, n) {   // يرجّع true لو قدر يدفع الحين
  if (n <= 0) return true;
  if (st.cash[from] >= n) { st.cash[from] -= n; if (to) st.cash[to] += n; return true; }
  st.debt = { to, n }; return false;
}
export function rentOf(st, i, diceSum = 7) {
  const b = tile(i), o = st.own[i]; if (!o || st.broke.includes(o.by)) return 0;
  if (b.t === 'station') return 25 * 2 ** (stationsOf(st, o.by) - 1);
  if (b.t === 'util') return diceSum * 8;
  const lv = o.lv ?? 0;
  if (lv === 0) return b.rent * (hasSet(st, o.by, b.g) ? 2 : 1);
  return b.rent * LEVEL_X[lv];
}
export function worth(st, u) {
  let w = st.cash[u];
  BOARD.forEach((b, i) => { const o = st.own[i]; if (o?.by === u) w += b.price + (o.lv ?? 0) * (GROUPS[b.g]?.house ?? 0); });
  return w;
}

function startTurn(st, u, now) {
  st.turn = u; st.stage = 'roll'; st.doubles = 0; st.debt = null; st.pendingBuy = null; st.noExtra = false; st.jailDebt = false;
  go(st, 'turn', now, ROLL_S);
}
function nextPlayer(st, now) {
  const order = st.order.filter(p => alive(st).includes(p));
  if (order.length <= 1) return finish(st, 'last');
  const i = order.indexOf(st.turn);
  const nx = order[(i + 1) % order.length] ?? order[0];
  if (order.indexOf(nx) <= i || i < 0) st.round++;
  if (st.round > st.maxRounds) return finish(st, 'rounds');
  startTurn(st, nx, now);
}
function finish(st, reason) {
  st.phase = 'finished'; st.deadline = null; st.reason = reason; st.stage = null;
  const left = alive(st);
  st.worths = Object.fromEntries(st.players.map(u => [u, st.broke.includes(u) ? 0 : worth(st, u)]));
  if (!left.length) { st.winners = []; return; }
  const best = Math.max(...left.map(u => st.worths[u]));
  st.winners = left.filter(u => st.worths[u] === best);
  for (const u of left) st.points[u] = Math.round(st.worths[u] / 100) + (st.winners.includes(u) ? 10 : 0);
}
function moveTo(st, u, to, { passGo = true, path = null } = {}) {
  const from = st.pos[u];
  if (passGo && to < from && to !== JAIL) { st.cash[u] += PASS_GO; log(st, { type: 'go', u, n: PASS_GO }); }
  st.pos[u] = to;
  st.anim = { u, from, to, path: path ?? stepsBetween(from, to), seq: ++st.seq };
}
const stepsBetween = (a, b) => { const out = []; let i = a; while (i !== b) { i = (i + 1) % BOARD_N; out.push(i); if (out.length > BOARD_N) break; } return out; };
function toJail(st, u) {
  st.pos[u] = JAIL; st.jail[u] = 1; st.anim = { u, from: st.anim?.to ?? JAIL, to: JAIL, path: [JAIL], jail: true, seq: ++st.seq };
  log(st, { type: 'jailed', u });
}
// وقف على خانة: شراء / إيجار / ضريبة / حظ / سجن
function land(st, u, now, diceSum, depth = 0) {
  const i = st.pos[u], b = tile(i);
  if (b.t === 'prop' || b.t === 'station' || b.t === 'util') {
    const o = owner(st, i);
    if (o === null) { st.pendingBuy = i; st.stage = 'buy'; go(st, 'turn', now, BUY_S); return; }
    if (o !== u) {
      const r = rentOf(st, i, diceSum);
      if (r > 0) { log(st, { type: 'rent', u, to: o, n: r, tile: i }); if (!pay(st, u, o, r)) { st.stage = 'debt'; go(st, 'turn', now, DEBT_S); return; } }
    }
  } else if (b.t === 'tax') { log(st, { type: 'tax', u, n: b.amount }); if (!pay(st, u, null, b.amount)) { st.stage = 'debt'; go(st, 'turn', now, DEBT_S); return; } }
  else if (b.t === 'gotojail') { toJail(st, u); st.doubles = 0; return afterMove(st, u, now, true); }
  else if (b.t === 'chance' && depth < 2) {
    const c = st.deck.shift(); st.deck.push(c);
    st.card = { ...c, seq: ++st.seq, u };
    log(st, { type: 'card', u, card: c });
    if (c.k === 'cash') { if (c.n > 0) st.cash[u] += c.n; else if (!pay(st, u, null, -c.n)) { st.stage = 'debt'; go(st, 'turn', now, DEBT_S); return; } }
    else if (c.k === 'goto') { moveTo(st, u, c.to); return land(st, u, now, diceSum, depth + 1); }
    else if (c.k === 'jail') { toJail(st, u); st.doubles = 0; return afterMove(st, u, now, true); }
    else if (c.k === 'back') { const to = (i - c.n + BOARD_N) % BOARD_N; st.pos[u] = to; st.anim = { u, from: i, to, path: [((i - 1) + BOARD_N) % BOARD_N, ((i - 2) + BOARD_N) % BOARD_N, to], seq: ++st.seq }; return land(st, u, now, diceSum, depth + 1); }
    else if (c.k === 'free') st.freeCards[u] = (st.freeCards[u] ?? 0) + 1;
    else if (c.k === 'each') {
      for (const o of alive(st)) if (o !== u) { if (c.n < 0) { if (!pay(st, u, o, -c.n)) { st.stage = 'debt'; go(st, 'turn', now, DEBT_S); return; } } else if (!pay(st, o, u, c.n)) { st.cash[u] += Math.max(0, st.cash[o]); st.cash[o] = 0; st.debt = null; } }
    } else if (c.k === 'station') { let j = i; do j = (j + 1) % BOARD_N; while (tile(j).t !== 'station'); moveTo(st, u, j); return land(st, u, now, diceSum, depth + 1); }
    else if (c.k === 'repair') { let h = 0; BOARD.forEach((_, k) => { if (owner(st, k) === u) h += st.own[k].lv ?? 0; }); const n = h * c.n; if (n && !pay(st, u, null, n)) { st.stage = 'debt'; go(st, 'turn', now, DEBT_S); return; } }
  }
  afterMove(st, u, now);
}
function afterMove(st, u, now, jailed = false) {
  st.pendingBuy = null;
  if (!jailed && !st.noExtra && st.lastRoll && st.lastRoll[0] === st.lastRoll[1] && !st.jail[u]) { st.stage = 'roll'; go(st, 'turn', now, ROLL_S); return; }   // دبل = رمية ثانية
  st.stage = 'done'; go(st, 'turn', now, DONE_S);
}
// تسييل: يبيع البيوت ثم العقارات (نص السعر) لين يغطي الدين
function liquidate(st, u, need) {
  const mine = BOARD.map((b, i) => i).filter(i => owner(st, i) === u);
  for (const i of mine.sort((a, b) => (st.own[b].lv ?? 0) - (st.own[a].lv ?? 0))) while ((st.own[i]?.lv ?? 0) > 0 && st.cash[u] < need) sellHouse(st, u, i);
  for (const i of mine.sort((a, b) => tile(a).price - tile(b).price)) if (st.cash[u] < need && owner(st, i) === u) sellProp(st, u, i);
}
function sellHouse(st, u, i) { const o = st.own[i]; if (!o || o.by !== u || !(o.lv > 0)) return false; o.lv--; st.cash[u] += Math.floor(GROUPS[tile(i).g].house / 2); log(st, { type: 'sellh', u, tile: i }); return true; }
function sellProp(st, u, i) {
  const o = st.own[i]; if (!o || o.by !== u) return false;
  const b = tile(i); if (b.g && groupTiles(b.g).some(k => (st.own[k]?.lv ?? 0) > 0)) return false;   // بيع البيوت أول
  st.cash[u] += Math.floor(b.price / 2); delete st.own[i]; log(st, { type: 'sellp', u, tile: i }); return true;
}
function bankrupt(st, u, now) {
  const to = st.debt?.to ?? null;
  liquidate(st, u, Infinity);
  if (to && !st.broke.includes(to)) st.cash[to] += st.cash[u];
  st.cash[u] = 0;
  for (const k of Object.keys(st.own)) if (st.own[k].by === u) delete st.own[k];
  st.broke.push(u); st.debt = null;
  log(st, { type: 'broke', u, to });
  if (alive(st).length <= 1) return finish(st, 'last');
  if (st.turn === u) nextPlayer(st, now);
}
function settleDebt(st, u, now) {
  const d = st.debt; if (!d) return;
  if (st.cash[u] >= d.n) { st.cash[u] -= d.n; if (d.to) st.cash[d.to] += d.n; st.debt = null; if (st.jailDebt) { st.jailDebt = false; st.jail[u] = 0; st.stage = 'roll'; go(st, 'turn', now, ROLL_S); return; } afterMove(st, u, now); }
}
function doRoll(st, u, now) {
  const [a, b] = (st.forceDice?.shift?.()) ?? dice();
  st.lastRoll = [a, b]; st.rolls++; st.noExtra = false;
  log(st, { type: 'roll', u, d: [a, b] });
  if (st.jail[u]) {
    if (a === b) { st.jail[u] = 0; st.noExtra = true; log(st, { type: 'free', u, how: 'double' }); }              // يطلع بالدبل ويمشي، بدون رمية إضافية
    else if (st.jail[u] >= 3) { if (!pay(st, u, null, JAIL_FINE)) { st.jailDebt = true; st.stage = 'debt'; go(st, 'turn', now, DEBT_S); return; } st.jail[u] = 0; st.noExtra = true; log(st, { type: 'free', u, how: 'fine' }); }
    else { st.jail[u]++; st.stage = 'done'; go(st, 'turn', now, DONE_S); return; }
  } else if (a === b) {
    st.doubles++;
    if (st.doubles >= 3) { toJail(st, u); st.doubles = 0; st.stage = 'done'; go(st, 'turn', now, DONE_S); return; }   // 3 دبل = سجن
  }
  const steps = a + b, to = (st.pos[u] + steps) % BOARD_N;
  moveTo(st, u, to);
  land(st, u, now, steps);
}

export default {
  minPlayers: 2, maxPlayers: 6, rematch: 'host',
  options: { rounds: { values: [20, 12, 30, 50], default: 20, labels: { 12: { ar: '12 جولة (سريعة)', en: '12 rounds (quick)' }, 20: { ar: '20 جولة', en: '20 rounds' }, 30: { ar: '30 جولة', en: '30 rounds' }, 50: { ar: '50 جولة', en: '50 rounds' } } } },
  init({ players, options, now }) {
    const order = shuffle([...players]);
    const st = {
      players: [...players], left: [], broke: [], order, options, maxRounds: Number(options.rounds) || 20, round: 1,
      cash: Object.fromEntries(players.map(p => [p, START_CASH])), pos: Object.fromEntries(players.map(p => [p, 0])),
      jail: Object.fromEntries(players.map(p => [p, 0])), freeCards: {}, own: {}, deck: shuffle(CHANCE.map((c, i) => ({ ...c, id: i }))),
      turn: null, stage: null, doubles: 0, lastRoll: null, rolls: 0, pendingBuy: null, debt: null, card: null, anim: null, log: [], seq: 0,
      points: Object.fromEntries(players.map(p => [p, 0])), winners: [], worths: {}, reason: null, phase: 'turn', deadline: null, phaseMs: 0,
    };
    startTurn(st, order[0], now);
    return st;
  },
  action(st, userId, p, now) {
    if (st.phase !== 'turn') return { error: 'not_now' };
    if (!alive(st).includes(userId)) return { error: 'not_player' };
    const mine = st.turn === userId, i = Number(p?.tile);
    switch (p?.type) {
      case 'roll':
        if (!mine) return { error: 'not_your_turn' };
        if (st.stage !== 'roll') return { error: 'not_now' };
        doRoll(st, userId, now); return { ok: true, dice: st.lastRoll };
      case 'buy': case 'skip': {
        if (!mine || st.stage !== 'buy') return { error: 'not_now' };
        const t = st.pendingBuy, b = tile(t);
        if (p.type === 'buy') {
          if (st.cash[userId] < b.price) return { error: 'no_money' };
          st.cash[userId] -= b.price; st.own[t] = { by: userId, lv: 0 }; log(st, { type: 'buy', u: userId, tile: t, n: b.price });
        } else log(st, { type: 'skip', u: userId, tile: t });
        afterMove(st, userId, now); return { ok: true };
      }
      case 'build': {   // في دورك قبل أو بعد الرمي
        if (!mine || !['roll', 'done'].includes(st.stage)) return { error: 'not_now' };
        const b = tile(i), o = st.own[i];
        if (!b || b.t !== 'prop' || o?.by !== userId) return { error: 'bad_choice' };
        if (!hasSet(st, userId, b.g)) return { error: 'need_set' };
        if ((o.lv ?? 0) >= 5) return { error: 'max' };
        const cost = GROUPS[b.g].house; if (st.cash[userId] < cost) return { error: 'no_money' };
        // بناء متوازن: ما تبني على عقار أعلى من باقي اللون
        if (groupTiles(b.g).some(k => (st.own[k].lv ?? 0) < (o.lv ?? 0))) return { error: 'build_even' };
        st.cash[userId] -= cost; o.lv = (o.lv ?? 0) + 1; log(st, { type: 'build', u: userId, tile: i, lv: o.lv }); return { ok: true };
      }
      case 'sellh': if (!mine) return { error: 'not_your_turn' }; if (!sellHouse(st, userId, i)) return { error: 'bad_choice' }; if (st.stage === 'debt') settleDebt(st, userId, now); return { ok: true };
      case 'sellp': if (!mine) return { error: 'not_your_turn' }; if (!sellProp(st, userId, i)) return { error: 'bad_choice' }; if (st.stage === 'debt') settleDebt(st, userId, now); return { ok: true };
      case 'bail': {   // دفع 50 أو استخدام الكرت قبل الرمي
        if (!mine || st.stage !== 'roll' || !st.jail[userId]) return { error: 'not_now' };
        if (p.card) { if (!st.freeCards[userId]) return { error: 'no_card' }; st.freeCards[userId]--; }
        else { if (st.cash[userId] < JAIL_FINE) return { error: 'no_money' }; st.cash[userId] -= JAIL_FINE; }
        st.jail[userId] = 0; log(st, { type: 'free', u: userId, how: p.card ? 'card' : 'fine' }); return { ok: true };
      }
      case 'end':
        if (!mine || st.stage !== 'done') return { error: 'not_now' };
        nextPlayer(st, now); return { ok: true };
      case 'giveup':   // إعلان الإفلاس (لو ما يقدر يدفع)
        if (!mine || st.stage !== 'debt') return { error: 'not_now' };
        bankrupt(st, userId, now); return { ok: true };
      default: return { error: 'bad_action' };
    }
  },
  tick(st, now) {
    if (st.phase !== 'turn' || !st.deadline || now < st.deadline) return false;
    const u = st.turn;
    if (st.stage === 'roll') doRoll(st, u, now);
    else if (st.stage === 'buy') { log(st, { type: 'skip', u, tile: st.pendingBuy }); afterMove(st, u, now); }
    else if (st.stage === 'done') nextPlayer(st, now);
    else if (st.stage === 'debt') { liquidate(st, u, st.debt.n); if (st.cash[u] >= st.debt.n) settleDebt(st, u, now); else bankrupt(st, u, now); }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished') return;
    if (!st.left.includes(userId)) st.left.push(userId);
    for (const k of Object.keys(st.own)) if (st.own[k].by === userId) delete st.own[k];   // عقاراته ترجع للبنك
    if (alive(st).length <= 1) return finish(st, 'last');
    if (st.turn === userId) nextPlayer(st, now);
  },
  view(st) {
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, broke: st.broke, order: st.order,
      round: st.round, maxRounds: st.maxRounds, cash: st.cash, pos: st.pos, jail: st.jail, freeCards: st.freeCards, own: st.own,
      turn: st.turn, stage: st.stage, lastRoll: st.lastRoll, rolls: st.rolls, pendingBuy: st.pendingBuy, debt: st.debt, card: st.card, anim: st.anim, log: st.log,
      worth: Object.fromEntries(st.players.map(u => [u, st.broke.includes(u) ? 0 : worth(st, u)])),
      rent: Object.fromEntries(BOARD.map((b, i) => [i, st.own[i] ? rentOf(st, i) : 0]).filter(([, r]) => r)),
      winners: st.winners, worths: st.worths, points: st.points, reason: st.reason,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const left = alive(st);
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: st.players.filter(u => !st.winners.includes(u) && (left.includes(u) || st.broke.includes(u))), draw: false, reason: st.reason, points: st.points };
  },
};
