// إضافات الإدارة لـ PostgreSQL — نفس واجهة admin-json.js
const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS bans (user_id TEXT PRIMARY KEY, until BIGINT, reason TEXT, by TEXT, at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS warnings (id SERIAL PRIMARY KEY, user_id TEXT NOT NULL, reason TEXT, by TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS warnings_user_idx ON warnings (user_id);
CREATE TABLE IF NOT EXISTS audit (id BIGSERIAL PRIMARY KEY, actor TEXT, role TEXT, action TEXT NOT NULL, target TEXT, details JSONB, ip TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS logins (id BIGSERIAL PRIMARY KEY, user_id TEXT, name TEXT, ok BOOLEAN NOT NULL, ip TEXT, reason TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS staff (user_id TEXT PRIMARY KEY, role TEXT NOT NULL, by TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS events (id SERIAL PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS event_progress (user_id TEXT NOT NULL, event_id INTEGER NOT NULL, period TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0, completed BOOLEAN NOT NULL DEFAULT false, PRIMARY KEY (user_id, event_id, period));
CREATE TABLE IF NOT EXISTS notifications (id BIGSERIAL PRIMARY KEY, user_id TEXT, title JSONB, body JSONB, by TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY, reporter TEXT NOT NULL, target TEXT NOT NULL, reason TEXT, room_id TEXT, game_id TEXT, status TEXT NOT NULL DEFAULT 'open', handled_by TEXT, note TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now(), updated TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS daily (user_id TEXT PRIMARY KEY, last_day TEXT NOT NULL, streak INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS game_updates (id SERIAL PRIMARY KEY, game_id TEXT NOT NULL, version TEXT, notes JSONB, by TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
`;
const iso = (r, k = 'at') => ({ ...r, [k]: r[k] instanceof Date ? r[k].toISOString() : r[k] });

export function adminPg(base) {
  const P = base._pool;
  const q = (sql, args) => P.query(sql, args);
  return {
    async initAdmin() { await q(SCHEMA); },
    async listUsers({ q: s = '', limit = 50, offset = 0, sort = 'last_seen' } = {}) {
      const col = { coins: 'coins', xp: 'xp', last_seen: 'last_seen', first_seen: 'first_seen' }[sort] ?? 'last_seen';
      const like = `%${s.trim().toLowerCase()}%`;
      const where = s.trim() ? `WHERE u.id LIKE $1 OR lower(COALESCE(u.global_name,'')) LIKE $1 OR lower(u.username) LIKE $1` : `WHERE $1::text IS NOT NULL`;
      const total = (await q(`SELECT COUNT(*)::int n FROM users u ${where}`, [like])).rows[0].n;
      const { rows } = await q(`SELECT u.*, (b.user_id IS NOT NULL AND (b.until IS NULL OR b.until > $4)) AS banned FROM users u LEFT JOIN bans b ON b.user_id=u.id ${where} ORDER BY ${col} DESC LIMIT $2 OFFSET $3`, [like, limit, offset, Date.now()]);
      return { total, rows: rows.map(u => ({ id: u.id, name: u.global_name || u.username, username: u.username, avatar: u.avatar, guest: u.guest, coins: Number(u.coins), xp: Number(u.xp), last_seen: u.last_seen.toISOString(), first_seen: u.first_seen.toISOString(), banned: u.banned })) };
    },
    async overview() {
      const { rows: [r] } = await q(`SELECT (SELECT COUNT(*)::int FROM users) users, (SELECT COUNT(*)::int FROM users WHERE last_seen > now() - interval '24 hours') active24h,
        (SELECT COUNT(*)::int FROM matches WHERE at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') "matchesToday",
        (SELECT COALESCE(SUM(coins),0)::bigint FROM users) coins, (SELECT COALESCE(SUM(xp),0)::bigint FROM users) xp`);
      return { ...r, coins: Number(r.coins), xp: Number(r.xp) };
    },
    async matchesByDay(days = 14) {
      const { rows } = await q(`SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT COUNT(*)::int FROM matches m WHERE m.at >= d AND m.at < d + interval '1 day') n
        FROM generate_series(date_trunc('day', now() AT TIME ZONE 'UTC') - ($1::int - 1) * interval '1 day', date_trunc('day', now() AT TIME ZONE 'UTC'), interval '1 day') d`, [days]);
      return rows;
    },
    async topGames(days = 30, limit = 10) {
      const { rows } = await q(`SELECT game_id AS "gameId", COUNT(*)::int n FROM matches WHERE at > now() - ($1::int * interval '1 day') GROUP BY game_id ORDER BY n DESC LIMIT $2`, [days, limit]);
      return rows;
    },
    async gameStats(gameId) {
      const { rows: [r] } = await q(`SELECT COUNT(*)::int plays, COUNT(*) FILTER (WHERE at > now() - interval '7 days')::int last7, COUNT(*) FILTER (WHERE draw)::int draws,
        (SELECT COUNT(DISTINCT mp.user_id)::int FROM match_players mp JOIN matches m2 ON m2.id=mp.match_id WHERE m2.game_id=$1) players FROM matches WHERE game_id=$1`, [gameId]);
      return r;
    },
    async listMatches({ gameId, userId, limit = 50 } = {}) {
      const { rows } = await q(`SELECT m.id, m.game_id AS "gameId", m.room_id AS "roomId", m.winners, m.draw, m.reason, m.at,
        (SELECT json_agg(user_id) FROM match_players WHERE match_id=m.id) AS players FROM matches m
        WHERE ($1::text IS NULL OR m.game_id=$1) AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM match_players x WHERE x.match_id=m.id AND x.user_id=$2))
        ORDER BY m.id DESC LIMIT $3`, [gameId ?? null, userId ?? null, limit]);
      return rows.map(r => ({ ...iso(r), id: Number(r.id), players: r.players ?? [] }));
    },
    // تعديل المحفظة داخل معاملة واحدة، والرصيد لا يصبح سالباً (CHECK في الجدول + فحص صريح)
    async adjustWallet(userId, { coins = 0, xp = 0, reason, ref }) {
      const c = await P.connect();
      try {
        await c.query('BEGIN');
        const { rows: [u] } = await c.query('SELECT coins, xp FROM users WHERE id=$1 FOR UPDATE', [userId]);
        if (!u) throw Object.assign(new Error('not_found'), { code: 'not_found' });
        if (Number(u.coins) + coins < 0 || Number(u.xp) + xp < 0) throw Object.assign(new Error('insufficient'), { code: 'insufficient' });
        const { rows: [n] } = await c.query('UPDATE users SET coins=coins+$2, xp=xp+$3 WHERE id=$1 RETURNING coins, xp', [userId, coins, xp]);
        if (coins) await c.query('INSERT INTO ledger (user_id, delta, reason, ref, balance_after) VALUES ($1,$2,$3,$4,$5)', [userId, coins, reason, ref ?? null, n.coins]);
        await c.query('COMMIT');
        return { coins: Number(n.coins), xp: Number(n.xp) };
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    },
    async listLedger({ userId, reason, limit = 100 } = {}) {
      const { rows } = await q(`SELECT user_id AS "user", delta, reason, ref, balance_after AS balance, at FROM ledger WHERE ($1::text IS NULL OR user_id=$1) AND ($2::text IS NULL OR reason=$2) ORDER BY id DESC LIMIT $3`, [userId ?? null, reason ?? null, limit]);
      return rows.map(r => iso(r));
    },
    async suspicious({ threshold = 2000, adminThreshold = 1000 } = {}) {
      const a = await q(`SELECT l.user_id AS "user", COALESCE(u.global_name, u.username) AS name, 'earnings_24h' AS kind, SUM(l.delta)::int AS value FROM ledger l JOIN users u ON u.id=l.user_id
        WHERE l.at > now() - interval '24 hours' AND l.delta > 0 GROUP BY l.user_id, u.global_name, u.username HAVING SUM(l.delta) >= $1`, [threshold]);
      const b = await q(`SELECT l.user_id AS "user", COALESCE(u.global_name, u.username) AS name, 'admin_adjust' AS kind, l.delta AS value, l.ref AS by FROM ledger l JOIN users u ON u.id=l.user_id
        WHERE l.reason='admin_adjust' AND abs(l.delta) >= $1 ORDER BY l.id DESC LIMIT 50`, [adminThreshold]);
      return [...a.rows, ...b.rows];
    },
    async grant(userId, coins, reason, ref) { return this.adjustWallet(userId, { coins, reason, ref }); },
    async setBan(userId, { until = null, reason = '', by }) {
      await q(`INSERT INTO bans (user_id, until, reason, by, at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO UPDATE SET until=$2, reason=$3, by=$4, at=$5`, [userId, until, reason, by, Date.now()]);
      return { userId, until, reason, by };
    },
    async removeBan(userId) { await q('DELETE FROM bans WHERE user_id=$1', [userId]); },
    async getBan(userId) {
      const { rows: [b] } = await q('SELECT user_id AS "userId", until, reason, by, at FROM bans WHERE user_id=$1 AND (until IS NULL OR until > $2)', [userId, Date.now()]);
      return b ? { ...b, until: b.until == null ? null : Number(b.until), at: Number(b.at) } : null;
    },
    async listBans() { const { rows } = await q('SELECT user_id AS "userId", until, reason, by, at FROM bans WHERE until IS NULL OR until > $1', [Date.now()]); return rows.map(b => ({ ...b, until: b.until == null ? null : Number(b.until), at: Number(b.at) })); },
    async addWarning({ userId, reason, by }) { const { rows: [w] } = await q('INSERT INTO warnings (user_id, reason, by) VALUES ($1,$2,$3) RETURNING id, user_id AS "userId", reason, by, at', [userId, reason, by]); return iso(w); },
    async listWarnings(userId) { const { rows } = await q('SELECT id, user_id AS "userId", reason, by, at FROM warnings WHERE user_id=$1 ORDER BY id DESC', [userId]); return rows.map(r => iso(r)); },
    async deleteWarning(id) { await q('DELETE FROM warnings WHERE id=$1', [Number(id)]); },
    async addAudit(e) { const { rows: [a] } = await q('INSERT INTO audit (actor, role, action, target, details, ip) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [e.actor, e.role, e.action, e.target ?? null, JSON.stringify(e.details ?? {}), e.ip ?? null]); return iso({ ...a, id: Number(a.id) }); },
    async listAudit({ limit = 100, actor, action } = {}) {
      const { rows } = await q(`SELECT * FROM audit WHERE ($1::text IS NULL OR actor=$1) AND ($2::text IS NULL OR action LIKE $2 || '%') ORDER BY id DESC LIMIT $3`, [actor ?? null, action ?? null, limit]);
      return rows.map(r => iso({ ...r, id: Number(r.id) }));
    },
    async addLogin(e) { await q('INSERT INTO logins (user_id, name, ok, ip, reason) VALUES ($1,$2,$3,$4,$5)', [e.userId ?? null, e.name ?? null, !!e.ok, e.ip ?? null, e.reason ?? null]); },
    async listLogins(limit = 100) { const { rows } = await q('SELECT id, user_id AS "userId", name, ok, ip, reason, at FROM logins ORDER BY id DESC LIMIT $1', [limit]); return rows.map(r => iso({ ...r, id: Number(r.id) })); },
    async getRole(userId) { const { rows: [r] } = await q('SELECT role FROM staff WHERE user_id=$1', [userId]); return r?.role ?? null; },
    async listStaff() { const { rows } = await q('SELECT s.user_id AS "userId", s.role, s.by, s.at, COALESCE(u.global_name, u.username) AS name FROM staff s LEFT JOIN users u ON u.id=s.user_id ORDER BY s.at'); return rows.map(r => iso(r)); },
    async setRole(userId, role, by) {
      if (role) await q('INSERT INTO staff (user_id, role, by) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET role=$2, by=$3, at=now()', [userId, role, by]);
      else await q('DELETE FROM staff WHERE user_id=$1', [userId]);
    },
    async getSettings() { const { rows } = await q('SELECT key, value FROM settings'); return Object.fromEntries(rows.map(r => [r.key, r.value])); },
    async setSetting(section, value) { await q('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [section, JSON.stringify(value)]); },
    async listEvents() { const { rows } = await q('SELECT id, data, created_at FROM events ORDER BY id DESC'); return rows.map(r => ({ ...r.data, id: r.id, createdAt: r.created_at.toISOString() })); },
    async createEvent(e) { const { rows: [r] } = await q('INSERT INTO events (data) VALUES ($1) RETURNING id, created_at', [JSON.stringify(e)]); return { ...e, id: r.id, createdAt: r.created_at.toISOString() }; },
    async updateEvent(id, patch) {
      const { rows: [r] } = await q('UPDATE events SET data = data || $2::jsonb WHERE id=$1 RETURNING id, data, created_at', [Number(id), JSON.stringify(patch)]);
      return r ? { ...r.data, id: r.id, createdAt: r.created_at.toISOString() } : null;
    },
    async deleteEvent(id) { await q('DELETE FROM events WHERE id=$1', [Number(id)]); await q('DELETE FROM event_progress WHERE event_id=$1', [Number(id)]); },
    // تحديث ذري: الإكمال يحدث مرة واحدة فقط حتى مع طلبات متزامنة
    async bumpProgress(userId, eventId, period, n, goal) {
      const { rows: [r] } = await q(`INSERT INTO event_progress (user_id, event_id, period, progress, completed) VALUES ($1,$2,$3,$4::int,$4::int>=$5::int)
        ON CONFLICT (user_id, event_id, period) DO UPDATE SET progress = CASE WHEN event_progress.completed THEN event_progress.progress ELSE event_progress.progress + $4::int END,
          completed = event_progress.completed OR event_progress.progress + $4::int >= $5::int
        RETURNING progress, completed, (xmax = 0) AS inserted, (SELECT completed FROM event_progress WHERE user_id=$1 AND event_id=$2 AND period=$3) AS was`, [userId, Number(eventId), period, n, goal]);
      // "was" يقرأ لقطة ما قبل التحديث داخل نفس العبارة
      const before = r.inserted ? false : r.was;
      return { progress: r.progress, completed: r.completed, justCompleted: r.completed && !before };
    },
    async getProgress(userId, eventId, period) { const { rows: [r] } = await q('SELECT progress, completed FROM event_progress WHERE user_id=$1 AND event_id=$2 AND period=$3', [userId, Number(eventId), period]); return r ?? { progress: 0, completed: false }; },
    async eventLeaderboard({ gameId, from, to, limit = 10 }) {
      const { rows } = await q(`SELECT w.id, COALESCE(u.global_name, u.username) AS name, COUNT(*)::int wins FROM matches m CROSS JOIN LATERAL jsonb_array_elements_text(m.winners) AS w(id)
        LEFT JOIN users u ON u.id=w.id WHERE ($1::text IS NULL OR m.game_id=$1) AND m.at >= to_timestamp($2/1000.0) AND m.at <= to_timestamp($3/1000.0)
        GROUP BY w.id, u.global_name, u.username ORDER BY wins DESC LIMIT $4`, [gameId ?? null, from, to, limit]);
      return rows;
    },
    async addNotification(n) { const { rows: [r] } = await q('INSERT INTO notifications (user_id, title, body, by) VALUES ($1,$2,$3,$4) RETURNING id, at', [n.userId ?? null, JSON.stringify(n.title), JSON.stringify(n.body ?? null), n.by ?? null]); return { ...n, userId: n.userId ?? null, id: Number(r.id), at: r.at.toISOString() }; },
    async listNotifications({ userId, afterId = 0, limit = 20 } = {}) {
      const { rows } = await q('SELECT id, user_id AS "userId", title, body, by, at FROM notifications WHERE id > $1 AND ($2::text IS NULL OR user_id IS NULL OR user_id=$2) ORDER BY id DESC LIMIT $3', [afterId, userId ?? null, limit]);
      return rows.reverse().map(r => iso({ ...r, id: Number(r.id) }));
    },
    async addReport(r) { const { rows: [x] } = await q('INSERT INTO reports (reporter, target, reason, room_id, game_id) VALUES ($1,$2,$3,$4,$5) RETURNING *', [r.reporter, r.target, r.reason, r.roomId ?? null, r.gameId ?? null]); return iso(x); },
    async listReports({ status } = {}) {
      const { rows } = await q(`SELECT r.*, COALESCE(a.global_name, a.username) AS "reporterName", COALESCE(b.global_name, b.username) AS "targetName" FROM reports r
        LEFT JOIN users a ON a.id=r.reporter LEFT JOIN users b ON b.id=r.target WHERE ($1::text IS NULL OR r.status=$1) ORDER BY r.id DESC LIMIT 200`, [status ?? null]);
      return rows.map(r => ({ ...iso(r), roomId: r.room_id, gameId: r.game_id, handledBy: r.handled_by }));
    },
    async setReport(id, { status, handledBy, note }) { const { rows: [r] } = await q('UPDATE reports SET status=$2, handled_by=$3, note=$4, updated=now() WHERE id=$1 RETURNING *', [Number(id), status, handledBy, note ?? null]); return r ? iso(r) : null; },
    async countReports(reporter, sinceMs) { const { rows: [r] } = await q('SELECT COUNT(*)::int n FROM reports WHERE reporter=$1 AND at >= to_timestamp($2/1000.0)', [reporter, sinceMs]); return r.n; },
    async claimDaily(userId, day, yesterday, rewardFor) {
      const c = await P.connect();
      try {
        await c.query('BEGIN');
        const { rows: [d] } = await c.query('SELECT last_day, streak FROM daily WHERE user_id=$1 FOR UPDATE', [userId]);
        if (d?.last_day === day) throw Object.assign(new Error('already'), { code: 'already_claimed' });
        const streak = d?.last_day === yesterday ? d.streak + 1 : 1;
        const coins = rewardFor(streak);
        const { rows: [u] } = await c.query('UPDATE users SET coins=coins+$2 WHERE id=$1 RETURNING coins, xp', [userId, coins]);
        if (!u) throw Object.assign(new Error('not_found'), { code: 'not_found' });
        await c.query('INSERT INTO ledger (user_id, delta, reason, ref, balance_after) VALUES ($1,$2,$3,$4,$5)', [userId, coins, 'daily', day, u.coins]);
        await c.query('INSERT INTO daily (user_id, last_day, streak) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET last_day=$2, streak=$3', [userId, day, streak]);
        await c.query('COMMIT');
        return { streak, coins, wallet: { coins: Number(u.coins), xp: Number(u.xp) } };
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    },
    async getDaily(userId) { const { rows: [d] } = await q('SELECT last_day AS last, streak FROM daily WHERE user_id=$1', [userId]); return d ?? null; },
    async addGameUpdate(u) { const { rows: [r] } = await q('INSERT INTO game_updates (game_id, version, notes, by) VALUES ($1,$2,$3,$4) RETURNING id, at', [u.gameId, u.version ?? null, JSON.stringify(u.notes), u.by ?? null]); return { ...u, id: r.id, at: r.at.toISOString() }; },
    async listGameUpdates(gameId, limit = 10) { const { rows } = await q('SELECT id, game_id AS "gameId", version, notes, by, at FROM game_updates WHERE ($1::text IS NULL OR game_id=$1) ORDER BY id DESC LIMIT $2', [gameId ?? null, limit]); return rows.map(r => iso(r)); },
    async deleteGameUpdate(id) { await q('DELETE FROM game_updates WHERE id=$1', [Number(id)]); },
  };
}
