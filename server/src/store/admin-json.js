// إضافات الإدارة لتخزين JSON — نفس واجهة admin-pg.js تماماً
import crypto from 'node:crypto';
const DAY = 86400000;
const name = (u) => u?.global_name || u?.username || '—';

export function adminJson(base) {
  const C = base._ctx;
  const D = () => {
    const db = C.db;
    db.bans ??= {}; db.warnings ??= []; db.audit ??= []; db.logins ??= []; db.staff ??= {}; db.settings ??= {};
    db.events ??= []; db.progress ??= {}; db.notifications ??= []; db.reports ??= []; db.daily ??= {}; db.gameUpdates ??= []; db.ids ??= {};
    return db;
  };
  const nextId = (k) => { const db = D(); db.ids[k] = (db.ids[k] ?? 0) + 1; return db.ids[k]; };
  const cap = (arr, n) => { if (arr.length > n) arr.splice(0, arr.length - n); };
  const ledgerAdd = (u, delta, reason, ref) => { C.db.ledger.push({ user: u.id, delta, reason, ref: ref ?? null, balance: u.coins, at: Date.now() }); cap(C.db.ledger, 50000); };

  return {
    async initAdmin() { D(); },
    // ---------- المستخدمون والإحصائيات ----------
    async listUsers({ q = '', limit = 50, offset = 0, sort = 'last_seen' } = {}) {
      const qq = q.trim().toLowerCase();
      let rows = Object.values(C.db.users).filter(u => !qq || u.id.includes(qq) || name(u).toLowerCase().includes(qq) || (u.username ?? '').toLowerCase().includes(qq));
      const key = { coins: (u) => u.coins, xp: (u) => u.xp, last_seen: (u) => u.last_seen, first_seen: (u) => u.first_seen }[sort] ?? ((u) => u.last_seen);
      rows.sort((a, b) => (key(b) > key(a) ? 1 : key(b) < key(a) ? -1 : 0));
      const bans = D().bans;
      return { total: rows.length, rows: rows.slice(offset, offset + limit).map(u => ({ id: u.id, name: name(u), username: u.username, avatar: u.avatar, guest: u.guest, coins: u.coins, xp: u.xp, last_seen: u.last_seen, first_seen: u.first_seen, banned: !!activeBan(bans[u.id]) })) };
    },
    async overview() {
      const users = Object.values(C.db.users), now = Date.now();
      const today = new Date(); today.setUTCHours(0, 0, 0, 0);
      return {
        users: users.length, active24h: users.filter(u => now - Date.parse(u.last_seen) < DAY).length,
        matchesToday: C.db.matches.filter(m => Date.parse(m.at) >= today.getTime()).length,
        coins: users.reduce((a, u) => a + (u.coins ?? 0), 0), xp: users.reduce((a, u) => a + (u.xp ?? 0), 0),
      };
    },
    async matchesByDay(days = 14) {
      const out = {}; const start = Date.now() - (days - 1) * DAY;
      for (let i = 0; i < days; i++) out[new Date(start + i * DAY).toISOString().slice(0, 10)] = 0;
      for (const m of C.db.matches) { const k = m.at.slice(0, 10); if (k in out) out[k]++; }
      return Object.entries(out).map(([day, n]) => ({ day, n }));
    },
    async topGames(days = 30, limit = 10) {
      const since = Date.now() - days * DAY, c = {};
      for (const m of C.db.matches) if (Date.parse(m.at) >= since) c[m.gameId] = (c[m.gameId] ?? 0) + 1;
      return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([gameId, n]) => ({ gameId, n }));
    },
    async gameStats(gameId) {
      const ms = C.db.matches.filter(m => m.gameId === gameId);
      const players = new Set(ms.flatMap(m => m.players));
      return { plays: ms.length, players: players.size, last7: ms.filter(m => Date.now() - Date.parse(m.at) < 7 * DAY).length, draws: ms.filter(m => m.draw).length };
    },
    async listMatches({ gameId, userId, limit = 50 } = {}) {
      return C.db.matches.filter(m => (!gameId || m.gameId === gameId) && (!userId || m.players.includes(userId))).slice(-limit).reverse()
        .map(m => ({ id: m.id, gameId: m.gameId, roomId: m.roomId, players: m.players, winners: m.winners, draw: m.draw, reason: m.reason, at: m.at }));
    },
    // ---------- المحفظة ----------
    async adjustWallet(userId, { coins = 0, xp = 0, reason, ref }) {
      const u = C.db.users[userId]; if (!u) throw Object.assign(new Error('not_found'), { code: 'not_found' });
      if (u.coins + coins < 0 || u.xp + xp < 0) throw Object.assign(new Error('insufficient'), { code: 'insufficient' });
      u.coins += coins; u.xp += xp;
      if (coins) ledgerAdd(u, coins, reason, ref);
      C.save(); return { coins: u.coins, xp: u.xp };
    },
    async listLedger({ userId, reason, limit = 100 } = {}) {
      return C.db.ledger.filter(l => (!userId || l.user === userId) && (!reason || l.reason === reason)).slice(-limit).reverse()
        .map(l => ({ user: l.user, delta: l.delta, reason: l.reason, ref: l.ref, balance: l.balance, at: new Date(l.at).toISOString() }));
    },
    // مراجعة مشبوهة: أرباح ضخمة خلال 24 ساعة، أو تعديلات إدارية كبيرة
    async suspicious({ threshold = 2000, adminThreshold = 1000 } = {}) {
      const since = Date.now() - DAY, sums = {};
      for (const l of C.db.ledger) if (l.at >= since && l.delta > 0) sums[l.user] = (sums[l.user] ?? 0) + l.delta;
      const big = Object.entries(sums).filter(([, s]) => s >= threshold).map(([user, sum]) => ({ user, name: name(C.db.users[user]), kind: 'earnings_24h', value: sum }));
      const adm = C.db.ledger.filter(l => l.reason === 'admin_adjust' && Math.abs(l.delta) >= adminThreshold).slice(-50).map(l => ({ user: l.user, name: name(C.db.users[l.user]), kind: 'admin_adjust', value: l.delta, by: l.ref }));
      return [...big, ...adm];
    },
    async grant(userId, coins, reason, ref) { return this.adjustWallet(userId, { coins, reason, ref }); },
    // ---------- الحظر والتحذيرات ----------
    async setBan(userId, { until = null, reason = '', by }) { D().bans[userId] = { userId, until, reason, by, at: Date.now() }; C.save(); return D().bans[userId]; },
    async removeBan(userId) { delete D().bans[userId]; C.save(); },
    async getBan(userId) { return activeBan(D().bans[userId]); },
    async listBans() { return Object.values(D().bans).filter(activeBan); },
    async addWarning({ userId, reason, by }) { const w = { id: nextId('w'), userId, reason, by, at: new Date().toISOString() }; D().warnings.push(w); C.save(); return w; },
    async listWarnings(userId) { return D().warnings.filter(w => w.userId === userId).reverse(); },
    async deleteWarning(id) { const db = D(); db.warnings = db.warnings.filter(w => w.id !== Number(id)); C.save(); },
    // ---------- السجلات ----------
    async addAudit(e) { const a = { id: nextId('a'), at: new Date().toISOString(), ...e }; D().audit.push(a); cap(D().audit, 20000); C.save(); return a; },
    async listAudit({ limit = 100, actor, action } = {}) { return D().audit.filter(a => (!actor || a.actor === actor) && (!action || a.action.startsWith(action))).slice(-limit).reverse(); },
    async addLogin(e) { D().logins.push({ id: nextId('l'), at: new Date().toISOString(), ...e }); cap(D().logins, 5000); C.save(); },
    async listLogins(limit = 100) { return D().logins.slice(-limit).reverse(); },
    // ---------- الطاقم ----------
    async getRole(userId) { return D().staff[userId]?.role ?? null; },
    async listStaff() { return Object.values(D().staff).map(s => ({ ...s, name: name(C.db.users[s.userId]) })); },
    async setRole(userId, role, by) { if (role) D().staff[userId] = { userId, role, by, at: new Date().toISOString() }; else delete D().staff[userId]; C.save(); },
    // ---------- الإعدادات ----------
    async getSettings() { return structuredClone(D().settings); },
    async setSetting(section, value) { D().settings[section] = value; C.save(); },
    // ---------- الفعاليات والتحديات ----------
    async listEvents() { return [...D().events].reverse(); },
    async createEvent(e) { const ev = { ...e, id: nextId('e'), createdAt: new Date().toISOString() }; D().events.push(ev); C.save(); return ev; },
    async updateEvent(id, patch) { const ev = D().events.find(x => x.id === Number(id)); if (!ev) return null; Object.assign(ev, patch, { id: ev.id }); C.save(); return ev; },
    async deleteEvent(id) { const db = D(); db.events = db.events.filter(x => x.id !== Number(id)); C.save(); },
    // تقدم التحدي: يُكمل مرة واحدة فقط لكل فترة
    async bumpProgress(userId, eventId, period, n, goal) {
      const k = `${userId}|${eventId}|${period}`, p = (D().progress[k] ??= { progress: 0, completed: false });
      if (p.completed) return { ...p, justCompleted: false };
      p.progress += n; let just = false;
      if (p.progress >= goal) { p.completed = true; just = true; }
      C.save(); return { ...p, justCompleted: just };
    },
    async getProgress(userId, eventId, period) { return D().progress[`${userId}|${eventId}|${period}`] ?? { progress: 0, completed: false }; },
    async eventLeaderboard({ gameId, from, to, limit = 10 }) {
      const c = {};
      for (const m of C.db.matches) { const t = Date.parse(m.at); if ((!gameId || m.gameId === gameId) && t >= from && t <= to) for (const w of m.winners ?? []) c[w] = (c[w] ?? 0) + 1; }
      return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id, wins]) => ({ id, name: name(C.db.users[id]), wins }));
    },
    // ---------- الإشعارات والبلاغات ----------
    async addNotification(n) { const x = { id: nextId('n'), at: new Date().toISOString(), userId: null, ...n }; D().notifications.push(x); cap(D().notifications, 2000); C.save(); return x; },
    async listNotifications({ userId, afterId = 0, limit = 20 } = {}) { return D().notifications.filter(n => n.id > afterId && (!userId || n.userId === null || n.userId === userId)).slice(-limit); },
    async addReport(r) { const x = { id: nextId('r'), status: 'open', at: new Date().toISOString(), ...r }; D().reports.push(x); C.save(); return x; },
    async listReports({ status } = {}) { return D().reports.filter(r => !status || r.status === status).reverse().map(r => ({ ...r, reporterName: name(C.db.users[r.reporter]), targetName: name(C.db.users[r.target]) })); },
    async setReport(id, { status, handledBy, note }) { const r = D().reports.find(x => x.id === Number(id)); if (!r) return null; Object.assign(r, { status, handledBy, note, updated: new Date().toISOString() }); C.save(); return r; },
    async countReports(reporter, sinceMs) { return D().reports.filter(r => r.reporter === reporter && Date.parse(r.at) >= sinceMs).length; },
    // ---------- المكافأة اليومية ----------
    async claimDaily(userId, day, yesterday, rewardFor) {
      const d = D().daily[userId];
      if (d?.last === day) throw Object.assign(new Error('already'), { code: 'already_claimed' });
      const streak = d?.last === yesterday ? d.streak + 1 : 1;
      const coins = rewardFor(streak);
      // نحجز اليوم قبل أي await حتى لا يمر طلبان متزامنان
      D().daily[userId] = { last: day, streak };
      try {
        const w = await this.adjustWallet(userId, { coins, reason: 'daily', ref: day });
        C.save(); return { streak, coins, wallet: w };
      } catch (e) { if (d) D().daily[userId] = d; else delete D().daily[userId]; throw e; }
    },
    async getDaily(userId) { return D().daily[userId] ?? null; },
    // ---------- تحديثات الألعاب ----------
    async addGameUpdate(u) { const x = { id: nextId('gu'), at: new Date().toISOString(), ...u }; D().gameUpdates.push(x); C.save(); return x; },
    async listGameUpdates(gameId, limit = 10) { return D().gameUpdates.filter(u => !gameId || u.gameId === gameId).slice(-limit).reverse(); },
    async deleteGameUpdate(id) { const db = D(); db.gameUpdates = db.gameUpdates.filter(u => u.id !== Number(id)); C.save(); },
  };
}
function activeBan(b) { if (!b) return null; if (b.until && b.until < Date.now()) return null; return b; }
export const newToken = () => crypto.randomBytes(32).toString('base64url');
