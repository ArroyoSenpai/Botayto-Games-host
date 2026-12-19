// طبقة التقدم (PostgreSQL): معاملات حقيقية مع قفل صفوف المستخدمين + سجل عملات غير قابل للتعديل (Trigger)
const E = (code) => Object.assign(new Error(code), { code });
const SCHEMA = `
CREATE TABLE IF NOT EXISTS profiles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS counters (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, value BIGINT NOT NULL DEFAULT 0, PRIMARY KEY (user_id, key));
CREATE INDEX IF NOT EXISTS counters_key_idx ON counters (key, value DESC);
CREATE TABLE IF NOT EXISTS claims (kind TEXT NOT NULL, key TEXT NOT NULL, user_id TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (kind, key));
CREATE INDEX IF NOT EXISTS claims_user_idx ON claims (user_id, kind);
-- فهارس للاستعلامات المتكررة (بحث بالبادئة، الفترات الزمنية، الحالات المفتوحة)
CREATE INDEX IF NOT EXISTS claims_prefix_idx ON claims (kind, key text_pattern_ops);
CREATE INDEX IF NOT EXISTS ledger_at_idx ON ledger (at);
CREATE INDEX IF NOT EXISTS matches_at_idx ON matches (at);
CREATE INDEX IF NOT EXISTS match_players_user_idx ON match_players (user_id);
CREATE INDEX IF NOT EXISTS listings_status_idx ON listings (status, id DESC);
CREATE INDEX IF NOT EXISTS auctions_status_idx ON auctions (status, ends_at);
CREATE INDEX IF NOT EXISTS trades_status_idx ON trades (status, expires_at);
-- سجل العملات: إضافة فقط. لا تعديل، ولا حذف إلا عند حذف الحساب بطلب صاحبه
CREATE OR REPLACE FUNCTION ledger_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'ledger is append-only'; END IF;
  IF current_setting('gs.allow_ledger_delete', true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'ledger is append-only'; END IF;
  RETURN OLD;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS ledger_guard ON ledger;
CREATE TRIGGER ledger_guard BEFORE UPDATE OR DELETE ON ledger FOR EACH ROW EXECUTE FUNCTION ledger_guard();
`;
export function progPg(base) {
  const P = base._pool;
  const q = (sql, a) => P.query(sql, a);
  const makeOp = (c) => ({
    async lockUser(id) {
      const { rows: [u] } = await c.query('SELECT id, coins, xp, guest FROM users WHERE id=$1 FOR UPDATE', [id]);
      if (!u) throw E('not_found'); return { id: u.id, coins: Number(u.coins), xp: Number(u.xp), guest: u.guest };
    },
    async coins(id, delta, reason, ref) {
      if (!Number.isInteger(delta)) throw E('bad_amount');
      if (!delta) return Number((await c.query('SELECT coins FROM users WHERE id=$1', [id])).rows[0]?.coins ?? 0);
      const { rows } = await c.query('UPDATE users SET coins=coins+$2 WHERE id=$1 AND coins+$2 >= 0 RETURNING coins', [id, delta]);
      if (!rows.length) throw E('insufficient');
      await c.query('INSERT INTO ledger (user_id, delta, reason, ref, balance_after) VALUES ($1,$2,$3,$4,$5)', [id, delta, reason, ref == null ? null : String(ref), rows[0].coins]);
      return Number(rows[0].coins);
    },
    async xp(id, delta) { const { rows } = await c.query('UPDATE users SET xp=xp+$2 WHERE id=$1 AND xp+$2 >= 0 RETURNING xp', [id, delta]); if (!rows.length) throw E('insufficient'); return Number(rows[0].xp); },
    async give(id, itemId, src) {
      const { rows: [r] } = await c.query('INSERT INTO inventory (item_id, owner, src) VALUES ($1,$2,$3) RETURNING *', [itemId, id, src]);
      return { id: String(r.id), itemId: r.item_id, owner: r.owner, lock: null, at: r.at.toISOString() };
    },
    async ownedCount(id, itemId) { return (await c.query('SELECT COUNT(*)::int n FROM inventory WHERE owner=$1 AND item_id=$2', [id, itemId])).rows[0].n; },
    async consume(id, invId) {
      if (!/^\d+$/.test(String(invId))) throw E('not_owner');
      const { rows: [it] } = await c.query('SELECT * FROM inventory WHERE id=$1 FOR UPDATE', [invId]);
      if (!it || it.owner !== id) throw E('not_owner'); if (it.lock) throw E('locked');
      await c.query('DELETE FROM inventory WHERE id=$1', [invId]); return { id: String(it.id), itemId: it.item_id };
    },
    async once(kind, key, userId = null) { return (await c.query('INSERT INTO claims (kind, key, user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [kind, String(key), userId])).rowCount === 1; },
    async counter(id, key, delta) {
      return Number((await c.query('INSERT INTO counters (user_id, key, value) VALUES ($1,$2,$3) ON CONFLICT (user_id, key) DO UPDATE SET value = counters.value + $3 RETURNING value', [id, key, delta])).rows[0].value);
    },
    async lockKey(key) { await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [String(key)]); },
    async claimCount(kind, prefix = '') { return (await c.query('SELECT COUNT(*)::int n FROM claims WHERE kind=$1 AND key LIKE $2', [kind, prefix.replace(/[%_\\]/g, '\\$&') + '%'])).rows[0].n; },
    async profile(id) { return (await c.query('SELECT data FROM profiles WHERE user_id=$1 FOR UPDATE', [id])).rows[0]?.data ?? {}; },
    async setProfile(id, data) { await c.query('INSERT INTO profiles (user_id, data) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET data=$2', [id, JSON.stringify(data)]); },
  });
  const nmRow = (r) => ({ id: r.id, name: r.global_name || r.username, avatar: r.avatar, value: Number(r.value), xp: r.xp != null ? Number(r.xp) : undefined, guest: r.guest });
  return {
    async initProg() { await q(SCHEMA); },
    async txn(fn) {
      const c = await P.connect();
      try { await c.query('BEGIN'); const r = await fn(makeOp(c)); await c.query('COMMIT'); return r; }
      catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    },
    async getProfile(id) { return (await q('SELECT data FROM profiles WHERE user_id=$1', [id])).rows[0]?.data ?? {}; },
    async profilesOf(ids) { const { rows } = await q('SELECT user_id, data FROM profiles WHERE user_id = ANY($1)', [ids]); const m = Object.fromEntries(ids.map(i => [i, {}])); for (const r of rows) m[r.user_id] = r.data; return m; },
    async countersOf(id) { const { rows } = await q('SELECT key, value FROM counters WHERE user_id=$1', [id]); return Object.fromEntries(rows.map(r => [r.key, Number(r.value)])); },
    async counterOf(id, key) { return Number((await q('SELECT value FROM counters WHERE user_id=$1 AND key=$2', [id, key])).rows[0]?.value ?? 0); },
    async topCounters(key, limit = 20) {
      const { rows } = await q(`SELECT u.id, u.username, u.global_name, u.avatar, u.guest, c.value FROM counters c JOIN users u ON u.id=c.user_id WHERE c.key=$1 AND c.value > 0 ORDER BY c.value DESC, u.id LIMIT $2`, [key, limit * 3]);
      return rows.map(nmRow);
    },
    async topUsers(by = 'coins', limit = 20) {
      const col = by === 'xp' ? 'xp' : 'coins';
      const { rows } = await q(`SELECT id, username, global_name, avatar, guest, xp, ${col} AS value FROM users WHERE ${col} > 0 ORDER BY ${col} DESC, id LIMIT $1`, [limit * 3]);
      return rows.map(nmRow);
    },
    async claimsOf(userId, kind) { return (await q('SELECT key, at FROM claims WHERE user_id=$1 AND kind=$2 ORDER BY at', [userId, kind])).rows.map(r => ({ key: r.key, at: r.at.toISOString() })); },
    async claimCount(kind, keyPrefix = '') { return (await q('SELECT COUNT(*)::int n FROM claims WHERE kind=$1 AND key LIKE $2', [kind, keyPrefix.replace(/[%_]/g, '\\$&') + '%'])).rows[0].n; },
    async listClaims(kind, prefix = '') { return (await q('SELECT key, user_id, at FROM claims WHERE kind=$1 AND key LIKE $2 ORDER BY at', [kind, prefix.replace(/[%_\\]/g, '\\$&') + '%'])).rows.map(r => ({ key: r.key, user: r.user_id, at: r.at.toISOString() })); },
    async hasClaim(kind, key) { return (await q('SELECT 1 FROM claims WHERE kind=$1 AND key=$2', [kind, String(key)])).rowCount === 1; },
    async ledgerSummary(days = 7) {
      const { rows } = await q(`SELECT reason, COALESCE(SUM(delta) FILTER (WHERE delta > 0),0)::bigint "in", COALESCE(-SUM(delta) FILTER (WHERE delta < 0),0)::bigint "out", COUNT(*)::int n
        FROM ledger WHERE at > now() - make_interval(days => $1) GROUP BY reason ORDER BY SUM(abs(delta)) DESC`, [days]);
      return rows.map(r => ({ reason: r.reason, in: Number(r.in), out: Number(r.out), n: r.n }));
    },
    async backfillCounters() {
      if (!(await q(`INSERT INTO claims (kind, key) VALUES ('migration', 'counters_v1') ON CONFLICT DO NOTHING`)).rowCount) return;
      await q(`INSERT INTO counters (user_id, key, value) SELECT user_id, 'wins:g:' || game_id, wins FROM user_game_stats WHERE wins > 0 ON CONFLICT (user_id, key) DO UPDATE SET value = counters.value + EXCLUDED.value`);
      await q(`INSERT INTO counters (user_id, key, value) SELECT user_id, 'plays:g:' || game_id, played FROM user_game_stats WHERE played > 0 ON CONFLICT (user_id, key) DO UPDATE SET value = counters.value + EXCLUDED.value`);
      await q(`INSERT INTO counters (user_id, key, value) SELECT user_id, 'wins', SUM(wins) FROM user_game_stats GROUP BY user_id HAVING SUM(wins) > 0 ON CONFLICT (user_id, key) DO UPDATE SET value = counters.value + EXCLUDED.value`);
      await q(`INSERT INTO counters (user_id, key, value) SELECT user_id, 'plays', SUM(played) FROM user_game_stats GROUP BY user_id HAVING SUM(played) > 0 ON CONFLICT (user_id, key) DO UPDATE SET value = counters.value + EXCLUDED.value`);
    },
  };
}
