// تخزين PostgreSQL (للإنتاج). يُفعَّل عند وجود DATABASE_URL.
// العملات: رصيد لا يمكن أن يصبح سالباً (CHECK) + سجل حركات (ledger) لا يُعدَّل، وكل مكافأة داخل معاملة واحدة.
import pgPkg from 'pg';
import { computeRewards } from './rewards.js';
const { Pool } = pgPkg;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL, global_name TEXT, avatar TEXT, guest BOOLEAN NOT NULL DEFAULT false,
  first_seen TIMESTAMPTZ NOT NULL DEFAULT now(), last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0), xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0)
);
CREATE TABLE IF NOT EXISTS matches (
  id BIGSERIAL PRIMARY KEY, game_id TEXT NOT NULL, room_id TEXT, winners JSONB NOT NULL DEFAULT '[]', draw BOOLEAN NOT NULL DEFAULT false,
  reason TEXT, points JSONB NOT NULL DEFAULT '{}', at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS matches_game_idx ON matches (game_id);
CREATE TABLE IF NOT EXISTS match_players (
  match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  result TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0, xp INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (match_id, user_id)
);
CREATE TABLE IF NOT EXISTS user_game_stats (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, game_id TEXT NOT NULL,
  played INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, game_id)
);
CREATE TABLE IF NOT EXISTS ledger (
  id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, delta INTEGER NOT NULL,
  reason TEXT NOT NULL, ref TEXT, balance_after INTEGER NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ledger_user_idx ON ledger (user_id, id DESC);
`;

export function createPgStore(url) {
  const pool = new Pool({ connectionString: url, max: 10 });
  const row = (r) => r && { ...r, guest: r.guest, coins: Number(r.coins), xp: Number(r.xp) };
  return {
    kind: 'postgres',
    _pool: pool,
    async init() { await pool.query(SCHEMA); },
    async upsertUser(u) {
      const { rows } = await pool.query(
        `INSERT INTO users (id, username, global_name, avatar, guest) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET username=EXCLUDED.username, global_name=EXCLUDED.global_name, avatar=EXCLUDED.avatar, last_seen=now()
         RETURNING *`, [u.id, u.username, u.global_name ?? null, u.avatar ?? null, !!u.guest]);
      return row(rows[0]);
    },
    async getUser(id) {
      const { rows } = await pool.query('SELECT * FROM users WHERE id=$1', [id]);
      if (!rows[0]) return null;
      const s = await pool.query('SELECT game_id, played, wins, losses, draws, points FROM user_game_stats WHERE user_id=$1', [id]);
      const byGame = Object.fromEntries(s.rows.map(r => [r.game_id, { played: r.played, wins: r.wins, losses: r.losses, draws: r.draws, points: r.points }]));
      return { ...row(rows[0]), stats: { byGame, games_played: s.rows.reduce((a, r) => a + r.played, 0), wins: s.rows.reduce((a, r) => a + r.wins, 0) } };
    },
    async recordMatch(m, { cfg, multiplier } = {}) {
      const rewards = computeRewards(m, cfg, multiplier);
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const { rows: [mr] } = await c.query('INSERT INTO matches (game_id, room_id, winners, draw, reason, points) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
          [m.gameId, m.roomId ?? null, JSON.stringify(m.winners ?? []), !!m.draw, m.reason ?? null, JSON.stringify(m.points ?? {})]);
        for (const [id, r] of Object.entries(rewards)) {
          const exists = await c.query('SELECT 1 FROM users WHERE id=$1', [id]);
          if (!exists.rowCount) continue;
          await c.query('INSERT INTO match_players (match_id, user_id, result, points, coins, xp) VALUES ($1,$2,$3,$4,$5,$6)', [mr.id, id, r.result, r.points, r.coins, r.xp]);
          await c.query(`INSERT INTO user_game_stats (user_id, game_id, played, wins, losses, draws, points) VALUES ($1,$2,1,$3,$4,$5,$6)
            ON CONFLICT (user_id, game_id) DO UPDATE SET played=user_game_stats.played+1, wins=user_game_stats.wins+$3, losses=user_game_stats.losses+$4, draws=user_game_stats.draws+$5, points=user_game_stats.points+$6`,
            [id, m.gameId, +(r.result === 'win'), +(r.result === 'loss'), +(r.result === 'draw'), r.points]);
          const { rows: [u] } = await c.query('UPDATE users SET coins=coins+$2, xp=xp+$3 WHERE id=$1 RETURNING coins', [id, r.coins, r.xp]);
          await c.query('INSERT INTO ledger (user_id, delta, reason, ref, balance_after) VALUES ($1,$2,$3,$4,$5)', [id, r.coins, 'match_reward', String(mr.id), u.coins]);
        }
        await c.query('COMMIT');
        return { matchId: Number(mr.id), rewards };
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    },
    async leaderboard(gameId, limit = 10) {
      const { rows } = await pool.query(`SELECT u.id, COALESCE(u.global_name, u.username) AS name, s.played, s.wins, s.losses, s.draws, s.points
        FROM user_game_stats s JOIN users u ON u.id=s.user_id WHERE s.game_id=$1 AND s.played>0 ORDER BY s.wins DESC, s.points DESC, s.losses ASC LIMIT $2`, [gameId, limit]);
      return rows;
    },
    async gamePlays() { const { rows } = await pool.query('SELECT game_id, COUNT(*)::int AS n FROM matches GROUP BY game_id'); return Object.fromEntries(rows.map(r => [r.game_id, r.n])); },
    async wallet(id) { const { rows } = await pool.query('SELECT coins, xp FROM users WHERE id=$1', [id]); return rows[0] ? { coins: Number(rows[0].coins), xp: Number(rows[0].xp) } : null; },
    async ledger(id, limit = 20) {
      const { rows } = await pool.query('SELECT delta, reason, ref, balance_after AS balance, at FROM ledger WHERE user_id=$1 ORDER BY id DESC LIMIT $2', [id, limit]);
      return rows;
    },
    // حذف الحساب بطلب صاحبه: الوحيد المسموح له بحذف سجل العملات (Trigger)
    async deleteUser(id) {
      const c = await pool.connect();
      try { await c.query('BEGIN'); await c.query("SET LOCAL gs.allow_ledger_delete = 'on'"); await c.query('DELETE FROM claims WHERE user_id=$1', [id]).catch(() => {}); await c.query('DELETE FROM users WHERE id=$1', [id]); await c.query('COMMIT'); }
      catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    },
    async close() { await pool.end(); },
  };
}
