// اقتصاد المجموعة الثالثة (JSON): المقتنيات، الجاتشا، السوق، المزادات، التبادل
// كل دالة تُنفذ بشكل متزامن بالكامل بعد التحقق ← لا يمكن لطلبين متزامنين أن يتداخلا
import { itemById } from '../economy/items.js';
const E = (code) => Object.assign(new Error(code), { code });
const name = (u) => u?.global_name || u?.username || '—';

export function econJson(base) {
  const C = base._ctx;
  const D = () => { const db = C.db; db.inv ??= {}; db.listings ??= []; db.auctions ??= []; db.trades ??= []; db.pity ??= {}; db.ids ??= {}; db.pulls ??= []; return db; };
  const nextId = (k) => { const db = D(); db.ids[k] = (db.ids[k] ?? 0) + 1; return db.ids[k]; };
  const user = (id) => { const u = C.db.users[id]; if (!u) throw E('not_found'); return u; };
  const ledger = (u, delta, reason, ref) => { C.db.ledger.push({ user: u.id, delta, reason, ref: ref == null ? null : String(ref), balance: u.coins, at: Date.now() }); if (C.db.ledger.length > 50000) C.db.ledger.splice(0, C.db.ledger.length - 50000); };
  const coins = (u, delta, reason, ref) => { if (u.coins + delta < 0) throw E('insufficient'); u.coins += delta; ledger(u, delta, reason, ref); };
  const ownFree = (userId, invId) => { const it = D().inv[invId]; if (!it || it.owner !== userId) throw E('not_owner'); if (it.lock) throw E('locked'); return it; };
  const pub = (it) => it && ({ id: String(it.id), itemId: it.itemId, owner: it.owner, lock: it.lock ?? null, at: new Date(it.at).toISOString() });
  const isoT = (o, ...ks) => { const r = { ...o }; for (const k of ks) if (r[k] != null) r[k] = new Date(r[k]).toISOString(); return r; };

  return {
    async initEcon() { D(); },
    // ---------- المقتنيات ----------
    async inventory(userId) { return Object.values(D().inv).filter(i => i.owner === userId).sort((a, b) => b.at - a.at).map(pub); },
    async getInv(invId) { return pub(D().inv[invId]); },
    async grantItem(userId, itemId, reason = 'admin') {
      user(userId); if (!itemById(itemId)) throw E('bad_item');
      const id = nextId('inv'); D().inv[id] = { id, itemId, owner: userId, lock: null, at: Date.now(), src: reason }; C.save(); return pub(D().inv[id]);
    },
    async removeItem(invId) { const it = D().inv[invId]; if (!it) throw E('not_found'); if (it.lock) throw E('locked'); delete D().inv[invId]; C.save(); return true; },
    async getPity(userId) { return D().pity[userId] ?? { sinceEpic: 0, sinceLegendary: 0 }; },
    // ---------- الجاتشا ----------
    async gachaPull(userId, { n, cost, roll }) {
      const u = user(userId);
      if (u.coins < cost) throw E('insufficient');
      const r = roll(D().pity[userId]);                       // عشوائية الخادم فقط
      coins(u, -cost, 'gacha', `x${n}`);
      const got = r.items.map(itemId => { const id = nextId('inv'); D().inv[id] = { id, itemId, owner: userId, lock: null, at: Date.now(), src: 'gacha' }; return pub(D().inv[id]); });
      D().pity[userId] = r.pity;
      D().pulls.push({ user: userId, n, cost, items: r.items, at: Date.now() }); if (D().pulls.length > 20000) D().pulls.splice(0, 5000);
      C.save(); return { items: got, pity: r.pity, coins: u.coins };
    },
    // ---------- السوق ----------
    async listItem(userId, invId, price, maxListings) {
      if (D().listings.filter(l => l.seller === userId && l.status === 'open').length >= maxListings) throw E('too_many');
      const it = ownFree(userId, invId);
      const id = nextId('listing'); it.lock = 'listing';
      D().listings.push({ id, seller: userId, invId: it.id, itemId: it.itemId, price, status: 'open', at: Date.now() }); C.save();
      return { id };
    },
    async cancelListing(id, byUserId /* null = إدارة */) {
      const l = D().listings.find(x => x.id === Number(id)); if (!l || l.status !== 'open') throw E('not_open');
      if (byUserId && l.seller !== byUserId) throw E('not_owner');
      l.status = byUserId ? 'cancelled' : 'removed'; l.closedAt = Date.now();
      const it = D().inv[l.invId]; if (it) it.lock = null; C.save(); return true;
    },
    async buyListing(buyerId, id, feePct) {
      const l = D().listings.find(x => x.id === Number(id)); if (!l || l.status !== 'open') throw E('not_open');
      if (l.seller === buyerId) throw E('own_listing');
      const b = user(buyerId), s = user(l.seller), it = D().inv[l.invId];
      if (b.coins < l.price) throw E('insufficient');
      const fee = Math.floor(l.price * feePct / 100);
      coins(b, -l.price, 'market_buy', l.id); coins(s, l.price - fee, 'market_sale', l.id);
      it.owner = buyerId; it.lock = null; l.status = 'sold'; l.buyer = buyerId; l.fee = fee; l.closedAt = Date.now();
      C.save(); return { coins: b.coins, item: pub(it), fee };
    },
    async listListings({ status = 'open', itemId, seller, limit = 100 } = {}) {
      return D().listings.filter(l => (!status || l.status === status) && (!itemId || l.itemId === itemId) && (!seller || l.seller === seller)).slice(-limit).reverse()
        .map(l => ({ ...isoT(l, 'at', 'closedAt'), invId: String(l.invId), sellerName: name(C.db.users[l.seller]), buyerName: l.buyer ? name(C.db.users[l.buyer]) : null }));
    },
    // ---------- المزادات (المبلغ يُحجز من المزايد ويُعاد إذا تمت المزايدة عليه) ----------
    async createAuction(userId, invId, startPrice, endsAt) {
      const it = ownFree(userId, invId), id = nextId('auction');
      it.lock = 'auction';
      D().auctions.push({ id, seller: userId, invId: it.id, itemId: it.itemId, start: startPrice, bid: 0, bidder: null, bids: 0, endsAt, status: 'open', at: Date.now() }); C.save();
      return { id };
    },
    async bid(userId, id, amount, minIncPct, now = Date.now()) {
      const a = D().auctions.find(x => x.id === Number(id)); if (!a || a.status !== 'open' || a.endsAt <= now) throw E('not_open');
      if (a.seller === userId) throw E('own_auction');
      if (a.bidder === userId) throw E('already_top');
      const min = a.bidder ? a.bid + Math.max(1, Math.ceil(a.bid * minIncPct / 100)) : a.start;
      if (amount < min) throw Object.assign(E('bid_too_low'), { min });
      const u = user(userId);
      if (u.coins < amount) throw E('insufficient');
      coins(u, -amount, 'auction_bid', a.id);
      if (a.bidder) coins(user(a.bidder), a.bid, 'auction_refund', a.id);
      const prev = a.bidder;
      a.bid = amount; a.bidder = userId; a.bids++;
      if (a.endsAt - now < 60000) a.endsAt = now + 60000;    // مزايدة في آخر دقيقة تمدد المزاد
      C.save(); return { coins: u.coins, prevBidder: prev, endsAt: a.endsAt };
    },
    async settleAuctions(feePct, now = Date.now()) {
      const done = [];
      for (const a of D().auctions) {
        if (a.status !== 'open' || a.endsAt > now) continue;
        const it = D().inv[a.invId];
        if (a.bidder) {
          const fee = Math.floor(a.bid * feePct / 100);
          coins(user(a.seller), a.bid - fee, 'auction_sale', a.id);
          if (it) { it.owner = a.bidder; it.lock = null; }
          a.status = 'sold'; a.fee = fee;
        } else { if (it) it.lock = null; a.status = 'expired'; }
        a.closedAt = now; done.push({ ...a });
      }
      if (done.length) C.save();
      return done;
    },
    async cancelAuction(id, byUserId) {
      const a = D().auctions.find(x => x.id === Number(id)); if (!a || a.status !== 'open') throw E('not_open');
      if (byUserId && (a.seller !== byUserId || a.bidder)) throw E(a.seller !== byUserId ? 'not_owner' : 'has_bids');
      if (a.bidder) coins(user(a.bidder), a.bid, 'auction_refund', a.id);
      const it = D().inv[a.invId]; if (it) it.lock = null;
      a.status = byUserId ? 'cancelled' : 'removed'; a.closedAt = Date.now(); C.save(); return true;
    },
    async listAuctions({ status = 'open', limit = 100 } = {}) {
      return D().auctions.filter(a => !status || a.status === status).slice(-limit).reverse()
        .map(a => ({ ...isoT(a, 'at', 'closedAt', 'endsAt'), invId: String(a.invId), sellerName: name(C.db.users[a.seller]), bidderName: a.bidder ? name(C.db.users[a.bidder]) : null }));
    },
    // ---------- التبادل ----------
    async createTrade(fromId, toId, give, want, expiresAt) {
      if (fromId === toId) throw E('bad_target');
      user(toId);
      const gi = give.items.map(id => ownFree(fromId, id));
      for (const id of want.items) { const it = D().inv[id]; if (!it || it.owner !== toId) throw E('not_owner'); }
      if (user(fromId).coins < give.coins) throw E('insufficient');
      const id = nextId('trade');
      for (const it of gi) it.lock = 'trade';
      D().trades.push({ id, from: fromId, to: toId, give: { items: gi.map(i => i.id), coins: give.coins }, want: { items: want.items.map(Number), coins: want.coins }, status: 'open', at: Date.now(), expiresAt }); C.save();
      return { id };
    },
    async acceptTrade(userId, id, now = Date.now()) {
      const t = D().trades.find(x => x.id === Number(id)); if (!t || t.status !== 'open') throw E('not_open');
      if (t.to !== userId) throw E('not_owner');
      if (t.expiresAt <= now) throw E('expired');
      const f = user(t.from), to = user(t.to);
      const gi = t.give.items.map(i => D().inv[i]), wi = t.want.items.map(i => D().inv[i]);
      if (gi.some(i => !i || i.owner !== t.from || i.lock !== 'trade')) throw E('items_changed');
      if (wi.some(i => !i || i.owner !== t.to || i.lock)) throw E('items_changed');
      if (f.coins < t.give.coins || to.coins < t.want.coins) throw E('insufficient');
      if (t.give.coins) { coins(f, -t.give.coins, 'trade_out', t.id); coins(to, t.give.coins, 'trade_in', t.id); }
      if (t.want.coins) { coins(to, -t.want.coins, 'trade_out', t.id); coins(f, t.want.coins, 'trade_in', t.id); }
      for (const i of gi) { i.owner = t.to; i.lock = null; }
      for (const i of wi) i.owner = t.from;
      t.status = 'accepted'; t.closedAt = now; C.save(); return true;
    },
    async closeTrade(id, byUserId, status /* declined|cancelled|removed|expired */) {
      const t = D().trades.find(x => x.id === Number(id)); if (!t || t.status !== 'open') throw E('not_open');
      if (byUserId && ((status === 'declined' && t.to !== byUserId) || (status === 'cancelled' && t.from !== byUserId))) throw E('not_owner');
      for (const i of t.give.items) { const it = D().inv[i]; if (it && it.lock === 'trade') it.lock = null; }
      t.status = status; t.closedAt = Date.now(); C.save(); return true;
    },
    async expireTrades(now = Date.now()) {
      let n = 0;
      for (const t of D().trades) if (t.status === 'open' && t.expiresAt <= now) { await this.closeTrade(t.id, null, 'expired'); n++; }
      return n;
    },
    async listTrades({ userId, status, limit = 100 } = {}) {
      return D().trades.filter(t => (!userId || t.from === userId || t.to === userId) && (!status || t.status === status)).slice(-limit).reverse()
        .map(t => ({ ...isoT(t, 'at', 'closedAt', 'expiresAt'), give: { items: t.give.items.map(String), coins: t.give.coins }, want: { items: t.want.items.map(String), coins: t.want.coins },
          fromName: name(C.db.users[t.from]), toName: name(C.db.users[t.to]),
          giveItems: t.give.items.map(i => D().inv[i]?.itemId ?? null), wantItems: t.want.items.map(i => D().inv[i]?.itemId ?? null) }));
    },
    // ---------- إحصائيات الإدارة ----------
    async econStats() {
      const db = D(), since = Date.now() - 86400000, byItem = {};
      for (const i of Object.values(db.inv)) byItem[i.itemId] = (byItem[i.itemId] ?? 0) + 1;
      const pulls = db.pulls.filter(p => p.at >= since);
      return { items: Object.keys(db.inv).length, byItem, pulls24h: pulls.reduce((s, p) => s + p.n, 0), gachaSpent24h: pulls.reduce((s, p) => s + p.cost, 0),
        openListings: db.listings.filter(l => l.status === 'open').length, openAuctions: db.auctions.filter(a => a.status === 'open').length, openTrades: db.trades.filter(t => t.status === 'open').length,
        sold24h: db.listings.filter(l => l.status === 'sold' && l.closedAt >= since).length, fees24h: [...db.listings, ...db.auctions].filter(x => x.status === 'sold' && x.closedAt >= since).reduce((s, x) => s + (x.fee ?? 0), 0) };
    },
    async recentPulls(limit = 50) { return D().pulls.slice(-limit).reverse().map(p => ({ ...p, at: new Date(p.at).toISOString(), name: name(C.db.users[p.user]) })); },
  };
}
