// تخزين JSON (افتراضي للتطوير). نفس واجهة PostgreSQL تماماً.
import fs from 'node:fs';
import path from 'node:path';
import { computeRewards } from './rewards.js';

export function createJsonStore() {
  const DATA_DIR = process.env.DATA_DIR || path.resolve(import.meta.dirname, '../../data');
  const FILE = path.join(DATA_DIR, 'db.json');
  let db = { users: {}, matches: [], ledger: [], seq: 0 };
  let timer = null;
  const save = () => { clearTimeout(timer); timer = setTimeout(() => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, FILE); }, 300); };
  const stat = (u, g) => ((u.stats.byGame ??= {})[g] ??= { played: 0, wins: 0, losses: 0, draws: 0, points: 0 });

  return {
    kind: 'json',
    _ctx: { get db() { return db; }, save },
    async init() {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (fs.existsSync(FILE)) try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch (e) { console.error('[store] db.json تالف', e.message); }
    },
    async upsertUser(u) {
      const now = new Date().toISOString(), prev = db.users[u.id];
      db.users[u.id] = { id: u.id, username: u.username, global_name: u.global_name ?? null, avatar: u.avatar ?? null, guest: !!u.guest,
        first_seen: prev?.first_seen ?? now, last_seen: now, coins: prev?.coins ?? 0, xp: prev?.xp ?? 0, stats: prev?.stats ?? { games_played: 0, wins: 0, byGame: {} } };
      save(); return db.users[u.id];
    },
    async getUser(id) { return db.users[id] ?? null; },
    async recordMatch(m, { cfg, multiplier } = {}) {
      const rewards = computeRewards(m, cfg, multiplier);
      const matchId = ++db.seq;
      db.matches.push({ id: matchId, gameId: m.gameId, roomId: m.roomId, players: m.players, winners: m.winners ?? [], draw: !!m.draw, reason: m.reason ?? null, points: m.points ?? {}, at: new Date().toISOString() });
      if (db.matches.length > 20000) db.matches.splice(0, db.matches.length - 20000);
      for (const [id, r] of Object.entries(rewards)) {
        const u = db.users[id]; if (!u) continue;
        const s = stat(u, m.gameId);
        s.played++; s.points += r.points; if (r.result === 'win') s.wins++; if (r.result === 'loss') s.losses++; if (r.result === 'draw') s.draws++;
        u.stats.games_played = (u.stats.games_played ?? 0) + 1; if (r.result === 'win') u.stats.wins = (u.stats.wins ?? 0) + 1;
        u.coins += r.coins; u.xp += r.xp;
        db.ledger.push({ user: id, delta: r.coins, reason: 'match_reward', ref: String(matchId), balance: u.coins, at: Date.now() });
      }
      if (db.ledger.length > 50000) db.ledger.splice(0, db.ledger.length - 50000);
      save(); return { matchId, rewards };
    },
    async leaderboard(gameId, limit = 10) {
      return Object.values(db.users).map(u => ({ id: u.id, name: u.global_name || u.username, ...(u.stats.byGame?.[gameId] ?? { played: 0, wins: 0, losses: 0, draws: 0, points: 0 }) }))
        .filter(x => x.played > 0).sort((a, b) => b.wins - a.wins || b.points - a.points || a.losses - b.losses).slice(0, limit);
    },
    async gamePlays() { const c = {}; for (const m of db.matches) c[m.gameId] = (c[m.gameId] ?? 0) + 1; return c; },
    async wallet(id) { const u = db.users[id]; return u ? { coins: u.coins, xp: u.xp } : null; },
    async ledger(id, limit = 20) { return db.ledger.filter(l => l.user === id).slice(-limit).reverse(); },
    async deleteUser(id) { delete db.users[id]; db.ledger = db.ledger.filter(l => l.user !== id); if (db.profiles) delete db.profiles[id]; if (db.counters) delete db.counters[id]; if (db.claims) for (const [k, c] of Object.entries(db.claims)) if (c.user === id) delete db.claims[k]; if (db.inv) for (const [k, i] of Object.entries(db.inv)) if (i.owner === id) delete db.inv[k]; db.matches = db.matches.map(m => ({ ...m, players: m.players.filter(p => p !== id) })); save(); },
    async close() {},
  };
}
