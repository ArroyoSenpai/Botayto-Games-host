// الأصدقاء (PostgreSQL): صف واحد لكل زوج (a < b)، يتحذف تلقائياً لو انحذف أحد الحسابين
const SCHEMA = `
CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL, from_id TEXT NOT NULL, at BIGINT NOT NULL, PRIMARY KEY (a, b), CHECK (a < b));
CREATE INDEX IF NOT EXISTS friends_b_idx ON friends (b);
`;
export function socialPg(base) {
  const q = (sql, args) => base._pool.query(sql, args);
  const ord = (x, y) => (x < y ? [x, y] : [y, x]);
  const row = (r) => (r ? { a: r.a, b: r.b, status: r.status, from: r.from_id, at: Number(r.at) } : null);
  return {
    async initSocial() { await q(SCHEMA); },
    async friendGet(x, y) { const [a, b] = ord(x, y); return row((await q('SELECT * FROM friends WHERE a=$1 AND b=$2', [a, b])).rows[0]); },
    async friendPut(x, y, r) { const [a, b] = ord(x, y); await q('INSERT INTO friends (a,b,status,from_id,at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (a,b) DO UPDATE SET status=EXCLUDED.status, from_id=EXCLUDED.from_id, at=EXCLUDED.at', [a, b, r.status, r.from, r.at]); },
    async friendDel(x, y) { const [a, b] = ord(x, y); return (await q('DELETE FROM friends WHERE a=$1 AND b=$2', [a, b])).rowCount > 0; },
    async friendsOf(id) {
      const { rows } = await q('SELECT * FROM friends WHERE a=$1 OR b=$1', [id]);
      return rows.map(r => ({ other: r.a === id ? r.b : r.a, status: r.status, from: r.from_id, at: Number(r.at) }));
    },
    async searchUsers(s, limit = 10) {
      const t = String(s ?? '').trim(); if (t.length < 2) return [];
      const { rows } = await q(`SELECT u.id, u.global_name, u.username, u.avatar FROM users u LEFT JOIN bans b ON b.user_id = u.id AND (b.until IS NULL OR b.until > $3)
        WHERE (u.guest = false OR $4) AND b.user_id IS NULL AND (u.global_name ILIKE $1 OR u.username ILIKE $1) ORDER BY u.last_seen DESC LIMIT $2`, ['%' + t.replace(/[%_\\]/g, '\\$&') + '%', limit, Date.now(), process.env.ECON_ALLOW_GUEST === 'true']);
      return rows.map(r => ({ id: r.id, name: r.global_name || r.username, avatar: r.avatar ?? null }));
    },
  };
}
