// اقتصاد المجموعة الثالثة (PostgreSQL) — كل عملية داخل معاملة مع قفل الصفوف (FOR UPDATE) بترتيب ثابت لتجنب الجمود
import { itemById } from '../economy/items.js';
const E = (code) => Object.assign(new Error(code), { code });
const SCHEMA = `
CREATE TABLE IF NOT EXISTS inventory (id BIGSERIAL PRIMARY KEY, item_id TEXT NOT NULL, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, lock TEXT, src TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS inventory_owner ON inventory(owner);
CREATE TABLE IF NOT EXISTS listings (id SERIAL PRIMARY KEY, seller TEXT NOT NULL, inv_id BIGINT NOT NULL, item_id TEXT NOT NULL, price INTEGER NOT NULL CHECK (price > 0), status TEXT NOT NULL DEFAULT 'open', buyer TEXT, fee INTEGER, at TIMESTAMPTZ NOT NULL DEFAULT now(), closed_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS auctions (id SERIAL PRIMARY KEY, seller TEXT NOT NULL, inv_id BIGINT NOT NULL, item_id TEXT NOT NULL, start INTEGER NOT NULL, bid INTEGER NOT NULL DEFAULT 0, bidder TEXT, bids INTEGER NOT NULL DEFAULT 0, ends_at BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'open', fee INTEGER, at TIMESTAMPTZ NOT NULL DEFAULT now(), closed_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS trades (id SERIAL PRIMARY KEY, from_id TEXT NOT NULL, to_id TEXT NOT NULL, give_items BIGINT[] NOT NULL, give_coins INTEGER NOT NULL DEFAULT 0, want_items BIGINT[] NOT NULL, want_coins INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at BIGINT NOT NULL, closed_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS gacha_pity (user_id TEXT PRIMARY KEY, since_epic INTEGER NOT NULL DEFAULT 0, since_legendary INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS gacha_pulls (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, n INTEGER NOT NULL, cost INTEGER NOT NULL, items JSONB NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now());
`;
const iso = (v) => (v instanceof Date ? v.toISOString() : v == null ? null : typeof v === 'string' && /^\d+$/.test(v) ? new Date(Number(v)).toISOString() : typeof v === 'number' ? new Date(v).toISOString() : v);
const pubInv = (r) => r && ({ id: String(r.id), itemId: r.item_id, owner: r.owner, lock: r.lock ?? null, at: iso(r.at) });

export function econPg(base) {
  const P = base._pool;
  const q = (sql, a) => P.query(sql, a);
  async function tx(fn) {
    const c = await P.connect();
    try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
    catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  }
  const lockUsers = async (c, ids) => {
    const { rows } = await c.query('SELECT id, coins FROM users WHERE id = ANY($1) ORDER BY id FOR UPDATE', [[...new Set(ids)]]);
    if (rows.length !== new Set(ids).size) throw E('not_found');
    return Object.fromEntries(rows.map(r => [r.id, Number(r.coins)]));
  };
  const coins = async (c, userId, delta, reason, ref) => {
    const { rows } = await c.query('UPDATE users SET coins = coins + $2 WHERE id=$1 AND coins + $2 >= 0 RETURNING coins', [userId, delta]);
    if (!rows.length) throw E('insufficient');
    await c.query('INSERT INTO ledger (user_id, delta, reason, ref, balance_after) VALUES ($1,$2,$3,$4,$5)', [userId, delta, reason, ref == null ? null : String(ref), rows[0].coins]);
    return Number(rows[0].coins);
  };
  const ownFree = async (c, userId, invId) => {
    const { rows: [it] } = await c.query('SELECT * FROM inventory WHERE id=$1 FOR UPDATE', [invId]);
    if (!it || it.owner !== userId) throw E('not_owner'); if (it.lock) throw E('locked'); return it;
  };
  const ids = (a) => a.map(x => { const n = Number(x); if (!Number.isSafeInteger(n) || n < 1) throw E('bad_item'); return n; });

  return {
    async initEcon() { await q(SCHEMA); },
    async inventory(userId) { return (await q('SELECT * FROM inventory WHERE owner=$1 ORDER BY id DESC', [userId])).rows.map(pubInv); },
    async getInv(invId) { if (!/^\d+$/.test(String(invId))) return null; return pubInv((await q('SELECT * FROM inventory WHERE id=$1', [invId])).rows[0]); },
    async grantItem(userId, itemId, reason = 'admin') {
      if (!itemById(itemId)) throw E('bad_item');
      if (!(await q('SELECT 1 FROM users WHERE id=$1', [userId])).rowCount) throw E('not_found');
      return pubInv((await q('INSERT INTO inventory (item_id, owner, src) VALUES ($1,$2,$3) RETURNING *', [itemId, userId, reason])).rows[0]);
    },
    async removeItem(invId) {
      const r = await q('DELETE FROM inventory WHERE id=$1 AND lock IS NULL', [ids([invId])[0]]);
      if (!r.rowCount) throw E((await q('SELECT 1 FROM inventory WHERE id=$1', [invId])).rowCount ? 'locked' : 'not_found');
      return true;
    },
    async getPity(userId) { const r = (await q('SELECT since_epic, since_legendary FROM gacha_pity WHERE user_id=$1', [userId])).rows[0]; return { sinceEpic: r?.since_epic ?? 0, sinceLegendary: r?.since_legendary ?? 0 }; },

    async gachaPull(userId, { n, cost, roll }) {
      return tx(async (c) => {
        const bal = await lockUsers(c, [userId]);
        if (bal[userId] < cost) throw E('insufficient');
        const pr = (await c.query('SELECT since_epic, since_legendary FROM gacha_pity WHERE user_id=$1 FOR UPDATE', [userId])).rows[0];
        const r = roll({ sinceEpic: pr?.since_epic ?? 0, sinceLegendary: pr?.since_legendary ?? 0 });
        const left = await coins(c, userId, -cost, 'gacha', `x${n}`);
        const { rows } = await c.query(`INSERT INTO inventory (item_id, owner, src) SELECT x, $2, 'gacha' FROM unnest($1::text[]) AS x RETURNING *`, [r.items, userId]);
        await c.query(`INSERT INTO gacha_pity (user_id, since_epic, since_legendary) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET since_epic=$2, since_legendary=$3`, [userId, r.pity.sinceEpic, r.pity.sinceLegendary]);
        await c.query('INSERT INTO gacha_pulls (user_id, n, cost, items) VALUES ($1,$2,$3,$4)', [userId, n, cost, JSON.stringify(r.items)]);
        return { items: rows.map(pubInv), pity: r.pity, coins: left };
      });
    },

    async listItem(userId, invId, price, maxListings) {
      return tx(async (c) => {
        await lockUsers(c, [userId]);
        if ((await c.query(`SELECT COUNT(*)::int n FROM listings WHERE seller=$1 AND status='open'`, [userId])).rows[0].n >= maxListings) throw E('too_many');
        const it = await ownFree(c, userId, ids([invId])[0]);
        await c.query(`UPDATE inventory SET lock='listing' WHERE id=$1`, [it.id]);
        return { id: (await c.query('INSERT INTO listings (seller, inv_id, item_id, price) VALUES ($1,$2,$3,$4) RETURNING id', [userId, it.id, it.item_id, price])).rows[0].id };
      });
    },
    async cancelListing(id, byUserId) {
      return tx(async (c) => {
        const { rows: [l] } = await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [Number(id)]);
        if (!l || l.status !== 'open') throw E('not_open'); if (byUserId && l.seller !== byUserId) throw E('not_owner');
        await c.query('UPDATE listings SET status=$2, closed_at=now() WHERE id=$1', [l.id, byUserId ? 'cancelled' : 'removed']);
        await c.query('UPDATE inventory SET lock=NULL WHERE id=$1', [l.inv_id]); return true;
      });
    },
    async buyListing(buyerId, id, feePct) {
      return tx(async (c) => {
        const { rows: [l] } = await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [Number(id)]);
        if (!l || l.status !== 'open') throw E('not_open'); if (l.seller === buyerId) throw E('own_listing');
        await lockUsers(c, [buyerId, l.seller]);
        const fee = Math.floor(l.price * feePct / 100);
        const left = await coins(c, buyerId, -l.price, 'market_buy', l.id);
        await coins(c, l.seller, l.price - fee, 'market_sale', l.id);
        const { rows: [it] } = await c.query('UPDATE inventory SET owner=$2, lock=NULL WHERE id=$1 RETURNING *', [l.inv_id, buyerId]);
        await c.query(`UPDATE listings SET status='sold', buyer=$2, fee=$3, closed_at=now() WHERE id=$1`, [l.id, buyerId, fee]);
        return { coins: left, item: pubInv(it), fee };
      });
    },
    async listListings({ status = 'open', itemId, seller, limit = 100 } = {}) {
      const { rows } = await q(`SELECT l.*, COALESCE(s.global_name, s.username) seller_name, COALESCE(b.global_name, b.username) buyer_name FROM listings l LEFT JOIN users s ON s.id=l.seller LEFT JOIN users b ON b.id=l.buyer
        WHERE ($1::text IS NULL OR l.status=$1) AND ($2::text IS NULL OR l.item_id=$2) AND ($3::text IS NULL OR l.seller=$3) ORDER BY l.id DESC LIMIT $4`, [status || null, itemId ?? null, seller ?? null, limit]);
      return rows.map(l => ({ id: l.id, seller: l.seller, invId: String(l.inv_id), itemId: l.item_id, price: l.price, status: l.status, buyer: l.buyer, fee: l.fee, at: iso(l.at), closedAt: iso(l.closed_at), sellerName: l.seller_name, buyerName: l.buyer_name }));
    },

    async createAuction(userId, invId, startPrice, endsAt) {
      return tx(async (c) => {
        const it = await ownFree(c, userId, ids([invId])[0]);
        await c.query(`UPDATE inventory SET lock='auction' WHERE id=$1`, [it.id]);
        return { id: (await c.query('INSERT INTO auctions (seller, inv_id, item_id, start, ends_at) VALUES ($1,$2,$3,$4,$5) RETURNING id', [userId, it.id, it.item_id, startPrice, endsAt])).rows[0].id };
      });
    },
    async bid(userId, id, amount, minIncPct, now = Date.now()) {
      return tx(async (c) => {
        const { rows: [a] } = await c.query('SELECT * FROM auctions WHERE id=$1 FOR UPDATE', [Number(id)]);
        if (!a || a.status !== 'open' || Number(a.ends_at) <= now) throw E('not_open');
        if (a.seller === userId) throw E('own_auction'); if (a.bidder === userId) throw E('already_top');
        const min = a.bidder ? a.bid + Math.max(1, Math.ceil(a.bid * minIncPct / 100)) : a.start;
        if (amount < min) throw Object.assign(E('bid_too_low'), { min });
        await lockUsers(c, a.bidder ? [userId, a.bidder] : [userId]);
        const left = await coins(c, userId, -amount, 'auction_bid', a.id);
        if (a.bidder) await coins(c, a.bidder, a.bid, 'auction_refund', a.id);
        const endsAt = Number(a.ends_at) - now < 60000 ? now + 60000 : Number(a.ends_at);
        await c.query('UPDATE auctions SET bid=$2, bidder=$3, bids=bids+1, ends_at=$4 WHERE id=$1', [a.id, amount, userId, endsAt]);
        return { coins: left, prevBidder: a.bidder, endsAt };
      });
    },
    async settleAuctions(feePct, now = Date.now()) {
      const due = (await q(`SELECT id FROM auctions WHERE status='open' AND ends_at <= $1`, [now])).rows;
      const done = [];
      for (const { id } of due) {
        const r = await tx(async (c) => {
          const { rows: [a] } = await c.query('SELECT * FROM auctions WHERE id=$1 FOR UPDATE', [id]);
          if (!a || a.status !== 'open' || Number(a.ends_at) > now) return null;     // سبقنا طلب آخر
          if (a.bidder) {
            const fee = Math.floor(a.bid * feePct / 100);
            await coins(c, a.seller, a.bid - fee, 'auction_sale', a.id);
            await c.query('UPDATE inventory SET owner=$2, lock=NULL WHERE id=$1', [a.inv_id, a.bidder]);
            await c.query(`UPDATE auctions SET status='sold', fee=$2, closed_at=now() WHERE id=$1`, [a.id, fee]);
            return { ...a, status: 'sold', fee, invId: a.inv_id, itemId: a.item_id };
          }
          await c.query('UPDATE inventory SET lock=NULL WHERE id=$1', [a.inv_id]);
          await c.query(`UPDATE auctions SET status='expired', closed_at=now() WHERE id=$1`, [a.id]);
          return { ...a, status: 'expired', invId: a.inv_id, itemId: a.item_id };
        });
        if (r) done.push(r);
      }
      return done;
    },
    async cancelAuction(id, byUserId) {
      return tx(async (c) => {
        const { rows: [a] } = await c.query('SELECT * FROM auctions WHERE id=$1 FOR UPDATE', [Number(id)]);
        if (!a || a.status !== 'open') throw E('not_open');
        if (byUserId && (a.seller !== byUserId || a.bidder)) throw E(a.seller !== byUserId ? 'not_owner' : 'has_bids');
        if (a.bidder) await coins(c, a.bidder, a.bid, 'auction_refund', a.id);
        await c.query('UPDATE inventory SET lock=NULL WHERE id=$1', [a.inv_id]);
        await c.query('UPDATE auctions SET status=$2, closed_at=now() WHERE id=$1', [a.id, byUserId ? 'cancelled' : 'removed']); return true;
      });
    },
    async listAuctions({ status = 'open', limit = 100 } = {}) {
      const { rows } = await q(`SELECT a.*, COALESCE(s.global_name, s.username) seller_name, COALESCE(b.global_name, b.username) bidder_name FROM auctions a LEFT JOIN users s ON s.id=a.seller LEFT JOIN users b ON b.id=a.bidder
        WHERE ($1::text IS NULL OR a.status=$1) ORDER BY a.id DESC LIMIT $2`, [status || null, limit]);
      return rows.map(a => ({ id: a.id, seller: a.seller, invId: String(a.inv_id), itemId: a.item_id, start: a.start, bid: a.bid, bidder: a.bidder, bids: a.bids, endsAt: iso(Number(a.ends_at)), status: a.status, fee: a.fee, at: iso(a.at), closedAt: iso(a.closed_at), sellerName: a.seller_name, bidderName: a.bidder_name }));
    },

    async createTrade(fromId, toId, give, want, expiresAt) {
      if (fromId === toId) throw E('bad_target');
      return tx(async (c) => {
        const bal = await lockUsers(c, [fromId, toId]);
        const g = ids(give.items), w = ids(want.items);
        for (const i of g) await ownFree(c, fromId, i);
        if (w.length && (await c.query('SELECT COUNT(*)::int n FROM inventory WHERE id = ANY($1) AND owner=$2', [w, toId])).rows[0].n !== w.length) throw E('not_owner');
        if (bal[fromId] < give.coins) throw E('insufficient');
        if (g.length) await c.query(`UPDATE inventory SET lock='trade' WHERE id = ANY($1)`, [g]);
        return { id: (await c.query('INSERT INTO trades (from_id, to_id, give_items, give_coins, want_items, want_coins, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [fromId, toId, g, give.coins, w, want.coins, expiresAt])).rows[0].id };
      });
    },
    async acceptTrade(userId, id, now = Date.now()) {
      return tx(async (c) => {
        const { rows: [t] } = await c.query('SELECT * FROM trades WHERE id=$1 FOR UPDATE', [Number(id)]);
        if (!t || t.status !== 'open') throw E('not_open'); if (t.to_id !== userId) throw E('not_owner'); if (Number(t.expires_at) <= now) throw E('expired');
        const bal = await lockUsers(c, [t.from_id, t.to_id]);
        const all = [...t.give_items, ...t.want_items].map(Number);
        const inv = all.length ? (await c.query('SELECT * FROM inventory WHERE id = ANY($1) ORDER BY id FOR UPDATE', [all])).rows : [];
        const by = Object.fromEntries(inv.map(i => [String(i.id), i]));
        if (t.give_items.some(i => by[i]?.owner !== t.from_id || by[i]?.lock !== 'trade')) throw E('items_changed');
        if (t.want_items.some(i => by[i]?.owner !== t.to_id || by[i]?.lock)) throw E('items_changed');
        if (bal[t.from_id] < t.give_coins || bal[t.to_id] < t.want_coins) throw E('insufficient');
        if (t.give_coins) { await coins(c, t.from_id, -t.give_coins, 'trade_out', t.id); await coins(c, t.to_id, t.give_coins, 'trade_in', t.id); }
        if (t.want_coins) { await coins(c, t.to_id, -t.want_coins, 'trade_out', t.id); await coins(c, t.from_id, t.want_coins, 'trade_in', t.id); }
        if (t.give_items.length) await c.query('UPDATE inventory SET owner=$2, lock=NULL WHERE id = ANY($1)', [t.give_items, t.to_id]);
        if (t.want_items.length) await c.query('UPDATE inventory SET owner=$2 WHERE id = ANY($1)', [t.want_items, t.from_id]);
        await c.query(`UPDATE trades SET status='accepted', closed_at=now() WHERE id=$1`, [t.id]); return true;
      });
    },
    async closeTrade(id, byUserId, status) {
      return tx(async (c) => {
        const { rows: [t] } = await c.query('SELECT * FROM trades WHERE id=$1 FOR UPDATE', [Number(id)]);
        if (!t || t.status !== 'open') throw E('not_open');
        if (byUserId && ((status === 'declined' && t.to_id !== byUserId) || (status === 'cancelled' && t.from_id !== byUserId))) throw E('not_owner');
        if (t.give_items.length) await c.query(`UPDATE inventory SET lock=NULL WHERE id = ANY($1) AND lock='trade'`, [t.give_items]);
        await c.query('UPDATE trades SET status=$2, closed_at=now() WHERE id=$1', [t.id, status]); return true;
      });
    },
    async expireTrades(now = Date.now()) {
      const due = (await q(`SELECT id FROM trades WHERE status='open' AND expires_at <= $1`, [now])).rows;
      for (const { id } of due) await this.closeTrade(id, null, 'expired').catch(() => {});
      return due.length;
    },
    async listTrades({ userId, status, limit = 100 } = {}) {
      const { rows } = await q(`SELECT t.*, COALESCE(f.global_name, f.username) from_name, COALESCE(u.global_name, u.username) to_name,
          (SELECT json_agg(i.item_id ORDER BY i.id) FROM inventory i WHERE i.id = ANY(t.give_items)) give_ids, (SELECT json_agg(i.item_id ORDER BY i.id) FROM inventory i WHERE i.id = ANY(t.want_items)) want_ids
        FROM trades t LEFT JOIN users f ON f.id=t.from_id LEFT JOIN users u ON u.id=t.to_id
        WHERE ($1::text IS NULL OR t.from_id=$1 OR t.to_id=$1) AND ($2::text IS NULL OR t.status=$2) ORDER BY t.id DESC LIMIT $3`, [userId ?? null, status ?? null, limit]);
      return rows.map(t => ({ id: t.id, from: t.from_id, to: t.to_id, give: { items: t.give_items.map(String), coins: t.give_coins }, want: { items: t.want_items.map(String), coins: t.want_coins },
        status: t.status, at: iso(t.at), expiresAt: iso(Number(t.expires_at)), closedAt: iso(t.closed_at), fromName: t.from_name, toName: t.to_name, giveItems: t.give_ids ?? [], wantItems: t.want_ids ?? [] }));
    },
    async econStats() {
      const { rows: [r] } = await q(`SELECT (SELECT COUNT(*)::int FROM inventory) items,
        (SELECT COALESCE(SUM(n),0)::int FROM gacha_pulls WHERE at > now() - interval '24 hours') "pulls24h", (SELECT COALESCE(SUM(cost),0)::int FROM gacha_pulls WHERE at > now() - interval '24 hours') "gachaSpent24h",
        (SELECT COUNT(*)::int FROM listings WHERE status='open') "openListings", (SELECT COUNT(*)::int FROM auctions WHERE status='open') "openAuctions", (SELECT COUNT(*)::int FROM trades WHERE status='open') "openTrades",
        (SELECT COUNT(*)::int FROM listings WHERE status='sold' AND closed_at > now() - interval '24 hours') "sold24h",
        (SELECT COALESCE(SUM(fee),0)::int FROM (SELECT fee FROM listings WHERE status='sold' AND closed_at > now() - interval '24 hours' UNION ALL SELECT fee FROM auctions WHERE status='sold' AND closed_at > now() - interval '24 hours') x) "fees24h"`);
      const by = (await q('SELECT item_id, COUNT(*)::int n FROM inventory GROUP BY item_id')).rows;
      return { ...r, byItem: Object.fromEntries(by.map(b => [b.item_id, b.n])) };
    },
    async recentPulls(limit = 50) {
      const { rows } = await q(`SELECT p.*, COALESCE(u.global_name, u.username) name FROM gacha_pulls p LEFT JOIN users u ON u.id=p.user_id ORDER BY p.id DESC LIMIT $1`, [limit]);
      return rows.map(p => ({ user: p.user_id, name: p.name, n: p.n, cost: p.cost, items: p.items, at: iso(p.at) }));
    },
  };
}
