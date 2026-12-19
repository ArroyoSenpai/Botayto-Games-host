// خدمة الاقتصاد: كل القواعد هنا في الخادم (أسعار، رسوم، حدود، صلاحيات الملكية)
import { store } from '../store.js';
import * as Platform from '../platform.js';
import { roll } from './gacha.js';
import { gachaPool, allItems, RARITY_INFO, CATEGORIES, itemById } from './items.js';
import * as Prog from '../progression/service.js';

const E = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });
const int = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
const gcfg = () => Platform.settings().gacha;
const mcfg = () => Platform.settings().market;
const guard = (u) => { if (!u || (u.guest && process.env.ECON_ALLOW_GUEST !== 'true')) throw E('guest'); };

export function catalog() {
  const g = gcfg();
  const pool = new Set(gachaPool().map(i => i.id));
  return { items: allItems().filter(i => !i.disabled).map(i => ({ ...Prog.pubItem(i), inGacha: pool.has(i.id) && !g.disabledItems.includes(i.id) })), rarities: RARITY_INFO, categories: CATEGORIES,
    gacha: { enabled: g.enabled, cost: g.cost, tenCost: g.tenCost, rates: g.rates, pityEpic: g.pityEpic, pityLegendary: g.pityLegendary }, market: mcfg() };
}

export async function pull(user, n) {
  guard(user);
  const g = gcfg();
  if (!g.enabled) throw E('gacha_disabled');
  if (n !== 1 && n !== 10) throw E('bad_amount');
  const cost = n === 10 ? g.tenCost : g.cost;
  const r = await store.gachaPull(user.id, { n, cost, roll: (pity) => roll(g, pity, n) });
  await Prog.afterPull(user.id, r.items, n).catch(e => console.error('[prog pull]', e));
  return { ...r, coins: (await store.getUser(user.id))?.coins ?? r.coins };
}

export async function list(user, invId, price) {
  guard(user); const m = mcfg();
  const p = int(price, m.minPrice, m.maxPrice); if (p === null) throw E('bad_price', { min: m.minPrice, max: m.maxPrice });
  await tradeable(invId);
  return store.listItem(user.id, String(invId), p, m.maxListings ?? m.maxListingsPerUser);
}
export async function buy(user, listingId) {
  guard(user);
  const l = (await store.listListings({ status: 'open', limit: 500 })).find(x => x.id === Number(listingId));
  const r = await store.buyListing(user.id, listingId, mcfg().marketFeePct);
  if (l) await Prog.afterDeal(l.seller, 'sales').catch(() => {});
  return r;
}
export async function unlist(user, listingId) { guard(user); return store.cancelListing(listingId, user.id); }

export async function auction(user, invId, start, hours) {
  guard(user); const m = mcfg();
  const p = int(start, m.minPrice, m.maxPrice); if (p === null) throw E('bad_price', { min: m.minPrice, max: m.maxPrice });
  const h = int(hours, m.auctionMinHours, m.auctionMaxHours); if (h === null) throw E('bad_duration');
  await tradeable(invId);
  return store.createAuction(user.id, String(invId), p, Date.now() + h * 3600000);
}
export async function bid(user, auctionId, amount) {
  guard(user); const a = int(amount, 1, mcfg().maxPrice); if (a === null) throw E('bad_price');
  return store.bid(user.id, auctionId, a, mcfg().auctionMinIncPct);
}
export async function cancelAuction(user, id) { guard(user); return store.cancelAuction(id, user.id); }

export async function offerTrade(user, to, give, want) {
  guard(user);
  const clean = (x) => {
    const items = Array.isArray(x?.items) ? [...new Set(x.items.map(String))].slice(0, 10) : [];
    const coins = int(x?.coins ?? 0, 0, mcfg().maxPrice);
    if (coins === null || items.some(i => !/^\d+$/.test(i))) throw E('bad_trade');
    return { items, coins };
  };
  const g = clean(give), w = clean(want);
  if (!g.items.length && !g.coins) throw E('bad_trade');
  if (!w.items.length && !w.coins) throw E('bad_trade');
  const target = await store.getUser(String(to)); if (!target || (target.guest && process.env.ECON_ALLOW_GUEST !== 'true')) throw E('bad_target');
  if ((await Prog.privacyOf(target.id)).allowTrades === false) throw E('trades_disabled');
  for (const i of [...g.items, ...w.items]) await tradeable(i);
  return store.createTrade(user.id, target.id, g, w, Date.now() + (mcfg().tradeExpireHours ?? 24) * 3600000);
}
export async function respondTrade(user, id, action) {
  guard(user);
  if (action === 'accept') {
    const t = (await store.listTrades({ userId: user.id, status: 'open' })).find(x => x.id === Number(id));
    const r = await store.acceptTrade(user.id, id);
    if (t) for (const u of [t.from, t.to]) await Prog.afterDeal(u, 'trades').catch(() => {});
    return r;
  }
  if (action === 'decline') return store.closeTrade(id, user.id, 'declined');
  if (action === 'cancel') return store.closeTrade(id, user.id, 'cancelled');
  throw E('bad_action');
}

/** تُستدعى دورياً: إنهاء المزادات وانتهاء عروض التبادل */
export async function housekeeping(notify) {
  const done = await store.settleAuctions(mcfg().marketFeePct);
  for (const a of done) {
    const item = itemById(a.itemId ?? a.item_id)?.name;
    if (a.status === 'sold') { Prog.afterDeal(a.seller, 'sales').catch(() => {}); notify(a.bidder, { kind: 'auction_won', item, price: a.bid }); notify(a.seller, { kind: 'auction_sold', item, price: a.bid - (a.fee ?? 0) }); }
    else notify(a.seller, { kind: 'auction_expired', item });
  }
  await store.expireTrades();
  return done.length;
}
/** الإطارات والعناصر غير القابلة للتكديس مرتبطة بالحساب: لا تُباع ولا تُبادل */
async function tradeable(invId) {
  const it = await store.getInv(String(invId)); if (!it) throw E('not_owner');
  if (itemById(it.itemId)?.stackable === false) throw E('not_tradeable');
}
export { itemById };
