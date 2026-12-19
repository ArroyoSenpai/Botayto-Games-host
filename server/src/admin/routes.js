// مسارات لوحة الإدارة: تسجيل الدخول بـ Discord OAuth2 + واجهة /admin/api
// كل مسار: مصادقة → صلاحية → تحقق من المدخلات → (تأكيد للحساس) → تنفيذ → سجل تدقيق
import express from 'express';
import crypto from 'node:crypto';
import { store, levelOf } from '../store.js';
import { GAMES, CATEGORIES, ENGINES } from '../games.js';
import * as Rooms from '../rooms.js';
import * as Platform from '../platform.js';
import * as Solo from '../solo/service.js';
import { OWNER_IDS, RANK, ROLES, can, permsFor, roleOf, createSession, destroySession, revokeUserSessions, parseCookies, setCookie, clientIp, rateLimit,
  limiter, requireAdmin, requirePerm, confirmGate, audit, canTouch } from './security.js';
import { cleanText } from '../engines/framework/social.js';
import * as Prog from '../progression/service.js';
import { DISCORD_API } from '../config.js';
import { validateGacha, GACHA_DEFAULTS, ECON_DEFAULTS } from '../economy/gacha.js';
import { ITEMS, FRAMES, TITLES, BOXES, RARITY_INFO, CATEGORIES as ITEM_CATS, itemById, gachaPool, allItems } from '../economy/items.js';
import { achievements } from '../progression/achievements.js';

const { DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET } = process.env;
const ADMIN_URL = (process.env.ADMIN_PUBLIC_URL || '').replace(/\/$/, '');
// بدون ADMIN_PUBLIC_URL نستخدم عنوان الطلب نفسه (مناسب لرابط cloudflared المتغير). Discord يقبل فقط Redirect URIs المسجلة في Developer Portal
const adminBase = (req) => {
  if (ADMIN_URL) return ADMIN_URL;
  const local = /^(::1|127\.|::ffff:127\.)/.test(req.socket?.remoteAddress || '');
  const proto = local && req.headers['x-forwarded-proto'] ? String(req.headers['x-forwarded-proto']).split(',')[0] : (req.secure ? 'https' : 'http');
  const host = String(req.headers.host || '').replace(/[^\w.:-]/g, '');
  return `${host.endsWith('trycloudflare.com') ? 'https' : proto}://${host}`;
};
const DEV_LOGIN = process.env.DEV_ADMIN_LOGIN === 'true' && process.env.NODE_ENV !== 'production';   // config.js يفرض false في الإنتاج
const bad = (res, error = 'bad_request', code = 400) => res.status(code).json({ error });
const int = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
const txt2 = (o, max = 200) => (o && typeof o === 'object' ? { ar: cleanText(o.ar, max), en: cleanText(o.en, max) } : null);

// إضافة أسماء المستخدمين لصفوف تحمل معرّفات فقط
async function nameMap(ids) {
  const out = {};
  await Promise.all([...new Set(ids.filter(Boolean))].map(async id => { const u = await store.getUser(id); out[id] = u ? (u.global_name || u.username) : id; }));
  return out;
}
async function withNames(matches) {
  const n = await nameMap(matches.flatMap(m => m.players ?? []));
  return matches.map(m => ({ ...m, playerNames: (m.players ?? []).map(id => ({ id, name: n[id] })), winnerNames: (m.winners ?? []).map(id => n[id] ?? id) }));
}
async function auditNames(rows) {
  const n = await nameMap(rows.flatMap(a => [a.actor, a.target]));
  return rows.map(a => ({ ...a, actorName: n[a.actor] ?? a.actor, targetName: a.target ? n[a.target] ?? a.target : null }));
}

export function mountAdmin(app) {
  // ترويسات أمان للوحة (لا تُعرض داخل iframe)
  app.use('/admin', (req, res, next) => {
    res.set({ 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://cdn.discordapp.com; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
    next();
  });

  // ---------- تسجيل الدخول بـ Discord OAuth2 ----------
  app.get('/admin/login', (req, res) => {
    if (!rateLimit('login:' + clientIp(req), 20, 60000)) return res.status(429).send('Too many requests');
    if (!DISCORD_CLIENT_ID) return res.status(500).send('DISCORD_CLIENT_ID not configured');
    const state = crypto.randomBytes(24).toString('base64url');
    setCookie(res, req, 'gs_oauth_state', state, { maxAge: 600000, sameSite: 'Lax' });
    const u = new URL('https://discord.com/oauth2/authorize');
    u.search = new URLSearchParams({ client_id: DISCORD_CLIENT_ID, response_type: 'code', scope: 'identify', state, redirect_uri: adminBase(req) + '/admin/callback', prompt: 'none' });
    res.redirect(u.toString());
  });

  app.get('/admin/callback', async (req, res) => {
    const ip = clientIp(req);
    if (!rateLimit('login:' + ip, 20, 60000)) return res.status(429).send('Too many requests');
    const state = parseCookies(req).gs_oauth_state;
    setCookie(res, req, 'gs_oauth_state', '', { maxAge: 0, sameSite: 'Lax' });
    if (!state || state !== req.query.state) { await store.addLogin({ ok: false, ip, reason: 'bad_state' }); return res.redirect('/admin/#/login?e=state'); }
    try {
      const tr = await fetch(`${DISCORD_API}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: DISCORD_CLIENT_ID, client_secret: DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code: String(req.query.code || ''), redirect_uri: adminBase(req) + '/admin/callback' }) });
      const tok = await tr.json();
      if (!tr.ok) { await store.addLogin({ ok: false, ip, reason: 'token' }); return res.redirect('/admin/#/login?e=token'); }
      const me = await (await fetch(`${DISCORD_API}/users/@me`, { headers: { Authorization: `Bearer ${tok.access_token}` } })).json();
      if (!me || typeof me.id !== 'string' || !/^\d{5,25}$/.test(me.id)) { await store.addLogin({ ok: false, ip, reason: 'identify' }); return res.redirect('/admin/#/login?e=token'); }
      await finishLogin(req, res, { id: me.id, name: me.global_name || me.username, avatar: me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=64` : null }, ip);
    } catch (e) { console.error('[admin login]', e); await store.addLogin({ ok: false, ip, reason: 'error' }); res.redirect('/admin/#/login?e=error'); }
  });

  async function finishLogin(req, res, user, ip, { json = false } = {}) {
    const role = await roleOf(user.id);
    if (!role) { await store.addLogin({ userId: user.id, name: user.name, ok: false, ip, reason: 'not_staff' }); return json ? bad(res, 'not_staff', 403) : res.redirect('/admin/#/login?e=denied'); }
    const ban = await store.getBan(user.id);
    if (ban) { await store.addLogin({ userId: user.id, name: user.name, ok: false, ip, reason: 'banned' }); return json ? bad(res, 'banned', 403) : res.redirect('/admin/#/login?e=denied'); }
    const token = createSession(user, ip);
    setCookie(res, req, 'gs_admin', token, { maxAge: 8 * 3600 * 1000 });
    await store.addLogin({ userId: user.id, name: user.name, ok: true, ip, reason: role });
    return json ? res.json({ ok: true, role }) : res.redirect('/admin/');
  }

  const api = express.Router();
  api.use(express.json({ limit: '400kb' }));
  api.use(limiter('api', 240, 60000));

  api.get('/config', (req, res) => res.json({ oauth: !!DISCORD_CLIENT_ID, devLogin: DEV_LOGIN, redirect: adminBase(req) + '/admin/callback' }));

  // دخول تجريبي للتطوير فقط (معطّل افتراضياً، ومرفوض تماماً في الإنتاج)
  api.post('/dev-login', async (req, res) => {
    if (!DEV_LOGIN) return bad(res, 'not_found', 404);
    if (!rateLimit('devlogin:' + clientIp(req), 30, 60000)) return bad(res, 'rate_limited', 429);
    const id = String(req.body?.userId || '');
    const u = await store.getUser(id);
    return finishLogin(req, res, { id, name: u ? (u.global_name || u.username) : id, avatar: u?.avatar ?? null }, clientIp(req), { json: true });
  });

  api.use(requireAdmin());
  const P = requirePerm;

  api.post('/logout', async (req, res) => { destroySession(parseCookies(req).gs_admin); setCookie(res, req, 'gs_admin', '', { maxAge: 0 }); res.json({ ok: true }); });
  api.get('/me', (req, res) => res.json({ user: { id: req.admin.userId, name: req.admin.name, avatar: req.admin.avatar }, role: req.admin.role, csrf: req.admin.csrf, perms: permsFor(req.admin.role) }));

  // ---------- نظرة عامة ----------
  api.get('/overview', P('overview.view'), async (req, res) => {
    const [ov, byDay, top] = await Promise.all([store.overview(), store.matchesByDay(14), store.topGames(30, 8)]);
    const rooms = Rooms.listRooms();
    res.json({ ...ov, online: Rooms.onlineCount(), rooms: rooms.length, playing: rooms.filter(r => r.status === 'playing').length,
      byDay, topGames: top.map(t => ({ ...t, name: GAMES.find(g => g.id === t.gameId)?.name ?? { ar: t.gameId, en: t.gameId } })),
      recentAudit: can(req.admin.role, 'security.view') ? await auditNames(await store.listAudit({ limit: 8 })) : [], recentMatches: await withNames(await store.listMatches({ limit: 8 })),
      openReports: (await store.listReports({ status: 'open' })).length, events: Platform.activeEvents().length });
  });

  // ---------- المستخدمون ----------
  api.get('/users', P('users.view'), async (req, res) => {
    const r = await store.listUsers({ q: String(req.query.q || '').slice(0, 64), limit: int(req.query.limit, 1, 200) ?? 50, offset: int(req.query.offset, 0, 1e7) ?? 0, sort: String(req.query.sort || 'last_seen') });
    const staff = Object.fromEntries((await store.listStaff()).map(s => [s.userId, s.role]));
    res.json({ ...r, rows: r.rows.map(u => ({ ...u, role: OWNER_IDS.has(u.id) ? 'owner' : staff[u.id] ?? null, level: levelOf(u.xp).level })) });
  });
  api.get('/users/:id', P('users.view'), async (req, res) => {
    const id = String(req.params.id);
    const u = await store.getUser(id);
    if (!u) return bad(res, 'not_found', 404);
    const [ledger, matches, warnings, ban, daily, role, reports] = await Promise.all([store.listLedger({ userId: id, limit: 30 }), store.listMatches({ userId: id, limit: 30 }).then(withNames),
      store.listWarnings(id), store.getBan(id), store.getDaily(id), roleOf(id), store.listReports({})]);
    res.json({ user: { id: u.id, name: u.global_name || u.username, username: u.username, avatar: u.avatar, guest: u.guest, first_seen: u.first_seen, last_seen: u.last_seen },
      wallet: { coins: u.coins, xp: u.xp }, level: levelOf(u.xp), stats: u.stats, ledger, matches, warnings, ban, daily, role,
      reports: reports.filter(r => r.target === id).slice(0, 20), inventory: { available: true, items: await store.inventory(id) }, pity: await store.getPity(id) });
  });
  api.post('/users/:id/wallet', P('wallet.adjust'), limiter('wallet', 30, 60000), async (req, res) => {
    const id = String(req.params.id), coins = int(req.body?.coins ?? 0, -1e7, 1e7), xp = int(req.body?.xp ?? 0, -1e7, 1e7), reason = cleanText(req.body?.reason, 200);
    if (coins === null || xp === null || (!coins && !xp)) return bad(res, 'bad_amount');
    if (reason.length < 3) return bad(res, 'reason_required');
    if (OWNER_IDS.has(id) && req.admin.role !== 'owner') return bad(res, 'forbidden', 403);
    if (!(await store.getUser(id))) return bad(res, 'not_found', 404);
    if (!confirmGate(req, res, 'wallet.adjust', { id, coins, xp, reason }, { userId: id, coins, xp, reason })) return;
    try {
      const w = await store.adjustWallet(id, { coins, xp, reason: 'admin_adjust', ref: req.admin.userId });
      await audit(req, 'wallet.adjust', id, { coins, xp, reason, after: w });
      if (xp > 0) await Prog.settle(id).catch(() => {});   // مكافآت المستويات الجديدة
      res.json({ ok: true, wallet: w });
    } catch (e) { bad(res, e.code ?? 'error', e.code === 'insufficient' ? 400 : 500); }
  });
  api.post('/users/:id/ban', P('users.ban'), async (req, res) => {
    const id = String(req.params.id), minutes = req.body?.minutes == null ? null : int(req.body.minutes, 1, 60 * 24 * 365), reason = cleanText(req.body?.reason, 200);
    if (req.body?.minutes != null && minutes === null) return bad(res, 'bad_duration');
    if (reason.length < 3) return bad(res, 'reason_required');
    if (id === req.admin.userId || !(await canTouch(req.admin.role, id))) return bad(res, 'forbidden', 403);
    if (!confirmGate(req, res, 'users.ban', { id, minutes, reason }, { userId: id, minutes, reason })) return;
    const until = minutes ? Date.now() + minutes * 60000 : null;
    await store.setBan(id, { until, reason, by: req.admin.userId });
    const kicked = Rooms.disconnectUser(id, 'banned'); revokeUserSessions(id);
    await audit(req, 'users.ban', id, { minutes, reason, kicked });
    res.json({ ok: true, until, kicked });
  });
  api.delete('/users/:id/ban', P('users.ban'), async (req, res) => {
    const id = String(req.params.id);
    await store.removeBan(id); await audit(req, 'users.unban', id); res.json({ ok: true });
  });
  api.post('/users/:id/warn', P('users.warn'), async (req, res) => {
    const id = String(req.params.id), reason = cleanText(req.body?.reason, 300);
    if (reason.length < 3) return bad(res, 'reason_required');
    if (!(await canTouch(req.admin.role, id))) return bad(res, 'forbidden', 403);
    const w = await store.addWarning({ userId: id, reason, by: req.admin.userId });
    Rooms.notifyUser(id, { kind: 'warning', reason });
    await audit(req, 'users.warn', id, { reason }); res.json({ ok: true, warning: w });
  });
  api.delete('/warnings/:id', P('users.warn'), async (req, res) => { await store.deleteWarning(req.params.id); await audit(req, 'users.warn.delete', String(req.params.id)); res.json({ ok: true }); });

  // ---------- الألعاب ----------
  api.get('/games', P('games.view'), async (req, res) => {
    const rooms = Rooms.listRooms(), cfg = Platform.settings().games, plays = await store.gamePlays();
    res.json({ categories: CATEGORIES, games: GAMES.map(g => ({ id: g.id, name: g.name, category: g.category, status: g.status, group: g.group ?? 0, cover: g.cover,
      engine: ENGINES[g.id] ? { minPlayers: ENGINES[g.id].minPlayers, maxPlayers: ENGINES[g.id].maxPlayers, options: ENGINES[g.id].options } : null,
      config: { enabled: cfg[g.id]?.enabled !== false, maintenance: !!cfg[g.id]?.maintenance, minPlayers: cfg[g.id]?.minPlayers ?? null, maxPlayers: cfg[g.id]?.maxPlayers ?? null },
      plays: plays[g.id] ?? 0, liveRooms: rooms.filter(r => r.gameId === g.id).length, livePlaying: rooms.filter(r => r.gameId === g.id && r.status === 'playing').length })) });
  });
  api.get('/games/:id', P('games.view'), async (req, res) => {
    const g = GAMES.find(x => x.id === req.params.id); if (!g) return bad(res, 'not_found', 404);
    res.json({ stats: await store.gameStats(g.id), leaderboard: await store.leaderboard(g.id), matches: await withNames(await store.listMatches({ gameId: g.id, limit: 20 })), updates: await store.listGameUpdates(g.id) });
  });
  api.put('/games/:id', P('games.edit'), async (req, res) => {
    const g = GAMES.find(x => x.id === req.params.id), e = ENGINES[req.params.id];
    if (!g || !e) return bad(res, 'not_found', 404);
    const b = req.body ?? {};
    const next = { enabled: b.enabled !== false, maintenance: !!b.maintenance,
      minPlayers: b.minPlayers == null ? null : int(b.minPlayers, e.minPlayers, e.maxPlayers), maxPlayers: b.maxPlayers == null ? null : int(b.maxPlayers, e.minPlayers, e.maxPlayers) };
    if ((b.minPlayers != null && next.minPlayers === null) || (b.maxPlayers != null && next.maxPlayers === null)) return bad(res, 'bad_limits');
    if (next.minPlayers && next.maxPlayers && next.minPlayers > next.maxPlayers) return bad(res, 'bad_limits');
    const sensitive = !next.enabled || next.maintenance;
    if (sensitive && !confirmGate(req, res, 'games.edit', { id: g.id, ...next }, { game: g.id, ...next })) return;
    const games = { ...Platform.settings().games, [g.id]: next };
    await Platform.saveSection('games', games);
    await audit(req, 'games.edit', g.id, next); res.json({ ok: true, config: next });
  });
  api.post('/games/:id/updates', P('games.edit'), async (req, res) => {
    const g = GAMES.find(x => x.id === req.params.id); if (!g) return bad(res, 'not_found', 404);
    const notes = txt2(req.body?.notes, 600), version = cleanText(req.body?.version, 20);
    if (!notes || (!notes.ar && !notes.en)) return bad(res, 'notes_required');
    const u = await store.addGameUpdate({ gameId: g.id, version, notes, by: req.admin.userId });
    await audit(req, 'games.update.add', g.id, { version }); res.json({ ok: true, update: u });
  });
  api.delete('/game-updates/:id', P('games.edit'), async (req, res) => { await store.deleteGameUpdate(req.params.id); await audit(req, 'games.update.delete', String(req.params.id)); res.json({ ok: true }); });

  // ---------- SOLO GAMES ----------
  const soloErr = (res, e) => (e.code ? bad(res, e.code, e.code === 'not_found' ? 404 : 400) : (console.error('[solo admin]', e), bad(res, 'server_error', 500)));
  api.get('/solo', P('games.view'), async (req, res) => { try { res.json(await Solo.adminView()); } catch (e) { soloErr(res, e); } });
  api.get('/solo/leaderboard/:game', P('games.view'), async (req, res) => { try { res.json(await Solo.leaderboard(String(req.params.game), ['week', 'month', 'all'].includes(req.query.period) ? req.query.period : 'week', 50)); } catch (e) { soloErr(res, e); } });
  api.put('/solo/games/:id', P('games.edit'), async (req, res) => {
    const id = String(req.params.id), b = req.body ?? {};
    if (b.enabled === false && !confirmGate(req, res, 'solo.disable', { id }, { game: id })) return;
    try { const c = await Solo.setGame(id, b); await audit(req, 'solo.game.edit', id, c); res.json({ ok: true, config: c }); } catch (e) { soloErr(res, e); }
  });
  api.put('/solo/rules', P('economy.edit'), async (req, res) => {
    try { const r = await Solo.setRules(req.body ?? {}); await audit(req, 'solo.rules.edit', 'solo', r); res.json({ ok: true, ...r }); } catch (e) { soloErr(res, e); }
  });
  api.delete('/solo/records/:game/:user', P('users.warn'), async (req, res) => {
    const uid = String(req.params.user);
    if (!(await canTouch(req.admin.role, uid))) return bad(res, 'forbidden', 403);
    if (!confirmGate(req, res, 'solo.record.remove', { game: req.params.game, uid }, { game: req.params.game, user: uid })) return;
    try { await Solo.removeRecord(String(req.params.game), uid); await audit(req, 'solo.record.remove', uid, { game: req.params.game }); res.json({ ok: true }); } catch (e) { soloErr(res, e); }
  });

  // ---------- الغرف والمباريات ----------
  api.get('/rooms', P('rooms.view'), (req, res) => res.json({ rooms: Rooms.listRooms(), online: Rooms.onlineCount() }));
  api.post('/rooms/:id/end', P('rooms.manage'), async (req, res) => {
    if (!confirmGate(req, res, 'rooms.end', { id: req.params.id }, { room: req.params.id })) return;
    const ok = Rooms.adminEndMatch(req.params.id); await audit(req, 'rooms.end', req.params.id); res.json({ ok });
  });
  api.post('/rooms/:id/close', P('rooms.manage'), async (req, res) => {
    if (!confirmGate(req, res, 'rooms.close', { id: req.params.id }, { room: req.params.id })) return;
    const ok = Rooms.adminCloseRoom(req.params.id); await audit(req, 'rooms.close', req.params.id); res.json({ ok });
  });
  api.post('/rooms/:id/kick', P('rooms.manage'), async (req, res) => {
    const uid = String(req.body?.userId || '');
    if (!(await canTouch(req.admin.role, uid))) return bad(res, 'forbidden', 403);
    const ok = Rooms.adminKick(req.params.id, uid); await audit(req, 'rooms.kick', uid, { room: req.params.id }); res.json({ ok });
  });
  api.get('/matches', P('matches.view'), async (req, res) => res.json({ matches: await withNames(await store.listMatches({ gameId: req.query.gameId ? String(req.query.gameId) : undefined, userId: req.query.userId ? String(req.query.userId) : undefined, limit: int(req.query.limit, 1, 200) ?? 50 })) }));

  // ---------- الاقتصاد ----------
  api.get('/economy', P('economy.view'), async (req, res) => {
    const eco = Platform.settings().economy;
    res.json({ config: eco, totals: await store.overview(), ledger: await (async () => { const l = await store.listLedger({ limit: 60 }); const n = await nameMap(l.map(x => x.user)); return l.map(x => ({ ...x, name: n[x.user] })); })(), suspicious: await store.suspicious({ threshold: eco.suspiciousThreshold ?? 2000 }),
      multiplierNow: Platform.multiplierFor(null), modules: { gacha: true, inventory: true, marketplace: true, trading: true, auctions: true }, econ: await store.econStats() });
  });
  api.put('/economy', P('economy.edit'), async (req, res) => {
    const b = req.body ?? {}, cur = Platform.settings().economy;
    const next = { ...cur };
    for (const k of ['play', 'loss', 'draw', 'win', 'pointCoin', 'maxPointCoins', 'xpBase', 'xpWin']) if (b[k] !== undefined) { const v = int(b[k], 0, 1000); if (v === null) return bad(res, 'bad_' + k); next[k] = v; }
    if (b.daily) { const d = { base: int(b.daily.base, 0, 5000), streakBonus: int(b.daily.streakBonus, 0, 1000), maxStreak: int(b.daily.maxStreak, 1, 60) }; if (Object.values(d).includes(null)) return bad(res, 'bad_daily'); next.daily = d; }
    if (b.suspiciousThreshold !== undefined) { const v = int(b.suspiciousThreshold, 100, 1e7); if (v === null) return bad(res, 'bad_threshold'); next.suspiciousThreshold = v; }
    if (!confirmGate(req, res, 'economy.edit', next, { before: cur, after: next })) return;
    await Platform.saveSection('economy', next); await audit(req, 'economy.edit', null, { before: cur, after: next }); res.json({ ok: true, config: next });
  });

  // ---------- الجاتشا والمقتنيات ----------
  api.get('/economy/gacha', P('economy.view'), async (req, res) => {
    const stats = await store.econStats();
    res.json({ config: Platform.settings().gacha, defaults: GACHA_DEFAULTS, items: gachaPool().map(i => ({ ...i, owned: stats.byItem[i.id] ?? 0 })), rarities: RARITY_INFO, stats, recent: await store.recentPulls(40) });
  });
  api.put('/economy/gacha', P('economy.edit'), async (req, res) => {
    const b = req.body ?? {}, cur = Platform.settings().gacha;
    const next = { enabled: b.enabled !== false, cost: Number(b.cost), tenCost: Number(b.tenCost), pityEpic: Number(b.pityEpic), pityLegendary: Number(b.pityLegendary),
      rates: Object.fromEntries(['common', 'rare', 'epic', 'legendary'].map(k => [k, Number(b.rates?.[k])])), disabledItems: Array.isArray(b.disabledItems) ? [...new Set(b.disabledItems.map(String))] : [] };
    const err = validateGacha(next); if (err) return bad(res, err);
    if (!confirmGate(req, res, 'economy.gacha', next, { before: { ...cur, disabledItems: cur.disabledItems.length }, after: { ...next, disabledItems: next.disabledItems.length } })) return;
    await Platform.saveSection('gacha', next); await audit(req, 'economy.gacha', null, { before: cur, after: next }); res.json({ ok: true, config: next });
  });
  api.post('/users/:id/items', P('wallet.adjust'), async (req, res) => {
    const id = String(req.params.id), itemId = String(req.body?.itemId || ''), reason = cleanText(req.body?.reason, 200);
    if (!itemById(itemId)) return bad(res, 'bad_item'); if (reason.length < 3) return bad(res, 'reason_required');
    if (OWNER_IDS.has(id) && req.admin.role !== 'owner') return bad(res, 'forbidden', 403);
    if (!(await store.getUser(id))) return bad(res, 'not_found', 404);
    if (!confirmGate(req, res, 'items.grant', { id, itemId, reason }, { userId: id, itemId, reason })) return;
    const it = await store.grantItem(id, itemId, 'admin');
    await audit(req, 'items.grant', id, { itemId, invId: it.id, reason }); res.json({ ok: true, item: it });
  });
  api.delete('/items/:invId', P('wallet.adjust'), async (req, res) => {
    const it = await store.getInv(String(req.params.invId)); if (!it) return bad(res, 'not_found', 404);
    const reason = cleanText(req.body?.reason ?? req.query.reason, 200);
    if (!confirmGate(req, res, 'items.remove', { invId: it.id }, { userId: it.owner, itemId: it.itemId })) return;
    try { await store.removeItem(it.id); } catch (e) { return bad(res, e.code ?? 'error', 409); }
    await audit(req, 'items.remove', it.owner, { invId: it.id, itemId: it.itemId, reason }); res.json({ ok: true });
  });

  // ---------- المتجر والعناصر والأكواد والمواسم وVIP ----------
  const RAR = ['common', 'rare', 'epic', 'legendary'];
  api.get('/economy/shop', P('economy.view'), async (req, res) => res.json({ offers: Platform.settings().shop.offers, items: allItems().map(i => Prog.pubItem(i)) }));
  api.put('/economy/shop', P('economy.edit'), async (req, res) => {
    const list = Array.isArray(req.body?.offers) ? req.body.offers : null; if (!list || list.length > 200) return bad(res, 'bad_shop');
    const ids = new Set(), out = [];
    for (const o of list) {
      const id = String(o.id ?? '').slice(0, 40), price = int(o.price, 1, 10000000);
      if (!/^[\w-]{2,40}$/.test(id) || ids.has(id) || !itemById(String(o.itemId)) || price === null) return bad(res, 'bad_offer');
      const stock = o.stock == null || o.stock === '' ? null : int(o.stock, 0, 1000000), perUser = o.perUser == null || o.perUser === '' ? null : int(o.perUser, 1, 1000);
      if ((o.stock != null && o.stock !== '' && stock === null) || (o.perUser != null && o.perUser !== '' && perUser === null)) return bad(res, 'bad_offer');
      ids.add(id); out.push({ id, itemId: String(o.itemId), price, stock, perUser, vipOnly: !!o.vipOnly, active: o.active !== false });
    }
    if (!confirmGate(req, res, 'shop.edit', out, { offers: out.length })) return;
    await Platform.saveSection('shop', { offers: out, defaultsSeen: Platform.defaultOfferIds() }); await audit(req, 'shop.edit', null, { offers: out.length }); res.json({ ok: true, offers: out });
  });
  api.get('/economy/items', P('economy.view'), (req, res) => res.json({ builtin: [...ITEMS, ...FRAMES, ...TITLES, ...BOXES].map(i => Prog.pubItem(i)), custom: Platform.settings().items.list, categories: ITEM_CATS, rarities: RARITY_INFO }));
  api.put('/economy/items', P('economy.edit'), async (req, res) => {
    const list = Array.isArray(req.body?.list) ? req.body.list : null; if (!list || list.length > 200) return bad(res, 'bad_item');
    const builtin = new Set([...ITEMS, ...FRAMES, ...TITLES, ...BOXES].map(i => i.id)), seen = new Set(), out = [];
    const hex = /^#[0-9a-f]{6}$/i;
    for (const i of list) {
      const id = String(i.id ?? ''), cat = String(i.category ?? '');
      if (!/^c-[a-z0-9-]{2,30}$/.test(id) || builtin.has(id) || seen.has(id) || !['character', 'frame', 'title'].includes(cat) || !RAR.includes(i.rarity)) return bad(res, 'bad_item');
      const icon = cleanText(i.icon, 8), name = txt2(i.name, 40);
      if (!icon || (!name.ar && !name.en)) return bad(res, 'bad_item');
      const it = { id, category: cat, rarity: i.rarity, icon, name: { ar: name.ar || name.en, en: name.en || name.ar }, stackable: cat === 'character', disabled: !!i.disabled };
      if (cat === 'character') { const pw = int(i.power ?? 10, 1, 999); if (pw === null) return bad(res, 'bad_item'); it.power = pw; }
      if (cat === 'frame') { if (!hex.test(i.frame?.c1 ?? '') || !hex.test(i.frame?.c2 ?? '')) return bad(res, 'bad_item'); it.frame = { c1: i.frame.c1, c2: i.frame.c2, glow: ['epic', 'legendary'].includes(i.rarity) }; }
      seen.add(id); out.push(it);
    }
    if (!confirmGate(req, res, 'items.edit', out, { items: out.length })) return;
    await Platform.saveSection('items', { list: out }); await audit(req, 'items.edit', null, { items: out.map(i => i.id) }); res.json({ ok: true, list: out });
  });
  api.get('/economy/codes', P('economy.edit'), async (req, res) => {
    const list = Platform.settings().codes.list;
    res.json({ list: await Promise.all(list.map(async c => ({ ...c, used: await store.claimCount('code', c.code + ':') }))) });
  });
  api.put('/economy/codes', P('economy.edit'), async (req, res) => {
    const list = Array.isArray(req.body?.list) ? req.body.list : null; if (!list || list.length > 200) return bad(res, 'bad_code');
    const seen = new Set(), out = [];
    for (const c of list) {
      const code = String(c.code ?? '').trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,24}$/.test(code) || seen.has(code)) return bad(res, 'bad_code');
      const coins = int(c.coins ?? 0, 0, 1000000), xp = int(c.xp ?? 0, 0, 1000000), maxUses = int(c.maxUses ?? 0, 0, 1000000);
      if (coins === null || xp === null || maxUses === null || (c.itemId && !itemById(String(c.itemId)))) return bad(res, 'bad_code');
      if (c.expiresAt && !Date.parse(c.expiresAt)) return bad(res, 'bad_code');
      seen.add(code); out.push({ code, coins, xp, itemId: c.itemId ? String(c.itemId) : null, maxUses, expiresAt: c.expiresAt ? new Date(c.expiresAt).toISOString() : null, active: c.active !== false });
    }
    if (!confirmGate(req, res, 'codes.edit', out, { codes: out.map(c => c.code).join(', ') })) return;
    await Platform.saveSection('codes', { list: out }); await audit(req, 'codes.edit', null, { codes: out.map(c => c.code) }); res.json({ ok: true, list: out });
  });
  api.get('/economy/seasons', P('economy.view'), async (req, res) => {
    const cur = await Prog.ensureSeason();
    res.json({ current: cur, history: Platform.settings().seasons.history, top: (await Prog.leaderboard({ type: 'season' })).rows.slice(0, 10), config: Platform.settings().progression });
  });
  api.post('/economy/seasons/end', P('economy.edit'), async (req, res) => {
    const days = int(req.body?.days ?? 30, 1, 365); if (days === null) return bad(res, 'bad_duration');
    const name = req.body?.name ? txt2(req.body.name, 40) : null;
    if (!confirmGate(req, res, 'season.end', { days, name }, { current: Platform.settings().seasons.current?.id, days })) return;
    const cur = await Prog.rollSeason({ days, name: name && (name.ar || name.en) ? { ar: name.ar || name.en, en: name.en || name.ar } : undefined });
    await audit(req, 'season.end', String(cur.id - 1), { newSeason: cur.id, days }); res.json({ ok: true, current: cur });
  });
  api.put('/economy/progression', P('economy.edit'), async (req, res) => {
    const b = req.body ?? {}, cur = Platform.settings().progression, n = structuredClone(cur);
    const set = (sec, k, mn, mx) => { if (b[sec]?.[k] === undefined) return true; const v = int(b[sec][k], mn, mx); if (v === null) return false; n[sec][k] = v; return true; };
    const okAll = [set('levels', 'coinPerLevel', 0, 10000), set('levels', 'boxEvery', 0, 100), set('daily7', 'bonusCoins', 0, 100000), set('vip', 'price', 1, 10000000), set('vip', 'days', 1, 365),
      set('pass', 'premiumPrice', 1, 10000000), set('pass', 'spPerTier', 10, 100000), set('pass', 'spPlay', 0, 1000), set('pass', 'spWin', 0, 1000), set('pass', 'seasonDays', 1, 365)].every(Boolean);
    if (!okAll) return bad(res, 'bad_value');
    if (b.vip?.enabled !== undefined) n.vip.enabled = !!b.vip.enabled;
    for (const [sec, k] of [['levels', 'box'], ['daily7', 'box']]) if (b[sec]?.[k] !== undefined) { if (b[sec][k] && itemById(b[sec][k])?.category !== 'box') return bad(res, 'bad_item'); n[sec][k] = b[sec][k] || null; }
    if (!confirmGate(req, res, 'economy.progression', n, { before: cur, after: n })) return;
    await Platform.saveSection('progression', n); await audit(req, 'economy.progression', null, { before: cur, after: n }); res.json({ ok: true, config: n });
  });
  api.post('/users/:id/vip', P('wallet.adjust'), async (req, res) => {
    const id = String(req.params.id), days = int(req.body?.days, 0, 3650), reason = cleanText(req.body?.reason, 200);
    if (days === null) return bad(res, 'bad_duration'); if (reason.length < 3) return bad(res, 'reason_required');
    if (!(await store.getUser(id))) return bad(res, 'not_found', 404);
    if (!confirmGate(req, res, 'vip.grant', { id, days, reason }, { userId: id, days, reason })) return;
    const r = await Prog.grantVip(id, days); await audit(req, 'vip.grant', id, { days, reason, until: r.vipUntil }); res.json({ ok: true, ...r });
  });
  api.get('/economy/stats', P('economy.view'), async (req, res) => {
    const days = int(req.query.days ?? 7, 1, 90) ?? 7;
    const counts = {}; for (const c of await store.listClaims('ach', '')) { const id = c.key.split(':').slice(1).join(':'); counts[id] = (counts[id] ?? 0) + 1; }
    const ach = achievements().map(a => ({ id: a.id, icon: a.icon, name: a.name, rarity: a.rarity, secret: !!a.secret, unlocked: counts[a.id] ?? 0 }));
    res.json({ days, flows: await store.ledgerSummary(days), totals: await store.overview(), econ: await store.econStats(), achievements: ach });
  });

  // ---------- السوق والمزادات والتبادل ----------
  api.get('/economy/market', P('economy.view'), async (req, res) => {
    const status = req.query.status ? String(req.query.status) : 'open';
    res.json({ config: Platform.settings().market, defaults: ECON_DEFAULTS, stats: await store.econStats(), listings: await store.listListings({ status: status === 'all' ? null : status, limit: 200 }),
      auctions: await store.listAuctions({ status: status === 'all' ? null : status, limit: 200 }), trades: await store.listTrades({ status: status === 'all' ? undefined : status, limit: 200 }) });
  });
  api.put('/economy/market', P('economy.edit'), async (req, res) => {
    const b = req.body ?? {}, cur = Platform.settings().market, next = { ...cur };
    const lim = { marketFeePct: [0, 30, 'bad_fee'], minPrice: [1, 100000, 'bad_price'], maxPrice: [10, 10000000, 'bad_price'], auctionMinIncPct: [1, 100, 'bad_inc'], auctionMinHours: [0, 72, 'bad_duration'],
      auctionMaxHours: [1, 720, 'bad_duration'], tradeExpireHours: [1, 720, 'bad_duration'], maxListingsPerUser: [1, 500, 'bad_limit'] };
    for (const [k, [mn, mx, e]] of Object.entries(lim)) if (b[k] !== undefined) { const v = int(b[k], mn, mx); if (v === null) return bad(res, e); next[k] = v; }
    if (b.enabled !== undefined) next.enabled = !!b.enabled;
    if (next.minPrice >= next.maxPrice || next.auctionMinHours > next.auctionMaxHours) return bad(res, 'bad_limits');
    if (!confirmGate(req, res, 'economy.market', next, { before: cur, after: next })) return;
    await Platform.saveSection('market', next); await audit(req, 'economy.market', null, { before: cur, after: next }); res.json({ ok: true, config: next });
  });
  const econAct = (perm, action, fn) => api.post(`/economy/${action}`, P(perm), async (req, res) => {
    if (!confirmGate(req, res, 'economy.' + action.split('/')[0], { id: req.params.id }, { id: req.params.id })) return;
    try { await fn(req.params.id); } catch (e) { return bad(res, e.code ?? 'error', 409); }
    await audit(req, { 'listings': 'market.remove', 'auctions': 'auction.remove', 'trades': 'trade.remove' }[action.split('/')[0]], String(req.params.id)); res.json({ ok: true });
  });
  econAct('economy.edit', 'listings/:id/remove', (id) => store.cancelListing(id, null));
  econAct('economy.edit', 'auctions/:id/cancel', (id) => store.cancelAuction(id, null));
  econAct('economy.edit', 'trades/:id/cancel', (id) => store.closeTrade(id, null, 'removed'));

  // ---------- الفعاليات ----------
  const finalizing = new Set();
  const TYPES = ['event', 'tournament', 'daily', 'weekly', 'contest'];
  function parseEvent(b, partial = false) {
    const e = {};
    if (!partial || b.title !== undefined) { e.title = txt2(b.title, 80); if (!e.title?.ar && !e.title?.en) return null; }
    if (!partial || b.description !== undefined) e.description = txt2(b.description ?? {}, 400);
    if (!partial || b.type !== undefined) { if (!TYPES.includes(b.type)) return null; e.type = b.type; }
    for (const k of ['startsAt', 'endsAt']) if (!partial || b[k] !== undefined) { const t = Date.parse(b[k]); if (!t) return null; e[k] = new Date(t).toISOString(); }
    if (e.startsAt && e.endsAt && Date.parse(e.endsAt) <= Date.parse(e.startsAt)) return null;
    if (b.gameId !== undefined) { if (b.gameId && !ENGINES[b.gameId]) return null; e.gameId = b.gameId || null; }
    if (b.multiplier !== undefined) { const m = Number(b.multiplier); if (!(m >= 1 && m <= 5)) return null; e.multiplier = Math.round(m * 10) / 10; }
    if (b.goal !== undefined) { if (b.goal === null) e.goal = null; else { const c = int(b.goal.count, 1, 1000); if (!['wins', 'plays'].includes(b.goal.kind) || !c) return null; e.goal = { kind: b.goal.kind, count: c }; } }
    if (b.reward !== undefined) { const r = int(b.reward, 0, 100000); if (r === null) return null; e.reward = r; }
    if (b.prizes !== undefined) { if (!Array.isArray(b.prizes) || b.prizes.length > 3 || b.prizes.some(p => int(p, 0, 1e6) === null)) return null; e.prizes = b.prizes.map(Number); }
    if (b.active !== undefined) e.active = !!b.active;
    if (b.entryFee !== undefined) { const f = int(b.entryFee, 0, 100000); if (f === null) return null; e.entryFee = f; }
    return e;
  }
  api.get('/events', P('events.view'), async (req, res) => res.json({ events: await store.listEvents(), active: Platform.activeEvents().map(e => e.id) }));
  api.post('/events', P('events.edit'), async (req, res) => {
    const e = parseEvent(req.body ?? {}); if (!e) return bad(res, 'bad_event');
    const ev = await store.createEvent({ active: true, multiplier: 1, gameId: null, goal: null, reward: 0, prizes: [], ...e, createdBy: req.admin.userId });
    await Platform.reloadEvents(); await audit(req, 'events.create', String(ev.id), { title: ev.title, type: ev.type });
    if (Platform.settings().notifications.announceEvents) { const n = await store.addNotification({ title: ev.title, body: ev.description, by: req.admin.userId }); Rooms.notifyAll({ kind: 'notification', n }); }
    res.json({ ok: true, event: ev });
  });
  api.put('/events/:id', P('events.edit'), async (req, res) => {
    const e = parseEvent(req.body ?? {}, true); if (!e) return bad(res, 'bad_event');
    const ev = await store.updateEvent(req.params.id, e); if (!ev) return bad(res, 'not_found', 404);
    await Platform.reloadEvents(); await audit(req, 'events.update', String(ev.id), e); res.json({ ok: true, event: ev });
  });
  api.delete('/events/:id', P('events.edit'), async (req, res) => {
    if (!confirmGate(req, res, 'events.delete', { id: req.params.id }, { event: req.params.id })) return;
    await store.deleteEvent(req.params.id); await Platform.reloadEvents(); await audit(req, 'events.delete', String(req.params.id)); res.json({ ok: true });
  });
  api.get('/events/:id/leaderboard', P('events.view'), async (req, res) => {
    const ev = (await store.listEvents()).find(e => e.id === Number(req.params.id)); if (!ev) return bad(res, 'not_found', 404);
    res.json({ leaderboard: await store.eventLeaderboard({ gameId: ev.gameId, from: Date.parse(ev.startsAt), to: Date.parse(ev.endsAt) }) });
  });
  // توزيع جوائز البطولة على المراكز الأولى — مرة واحدة فقط
  api.post('/events/:id/finalize', P('events.edit'), async (req, res) => {
    const ev = (await store.listEvents()).find(e => e.id === Number(req.params.id)); if (!ev) return bad(res, 'not_found', 404);
    if (!['tournament', 'contest'].includes(ev.type)) return bad(res, 'not_tournament');
    if (ev.finalized) return bad(res, 'already_finalized', 409);
    const lb = await store.eventLeaderboard({ gameId: ev.gameId, from: Date.parse(ev.startsAt), to: Date.parse(ev.endsAt), limit: 50 });
    const joined = ev.entryFee > 0 ? new Set((await store.listClaims('eventjoin', ev.id + ':')).map(c => c.user)) : null;
    const awards = lb.filter(p => !joined || joined.has(p.id)).slice(0, (ev.prizes ?? []).length).map((p, i) => ({ userId: p.id, name: p.name, coins: ev.prizes[i] })).filter(a => a.coins > 0);
    if (!confirmGate(req, res, 'events.finalize', { id: ev.id, awards }, { event: ev.id, awards })) return;
    if (finalizing.has(ev.id)) return bad(res, 'already_finalized', 409);
    finalizing.add(ev.id);
    const fresh = (await store.listEvents()).find(e => e.id === ev.id);
    if (fresh?.finalized) { finalizing.delete(ev.id); return bad(res, 'already_finalized', 409); }
    await store.updateEvent(ev.id, { finalized: true, awards, active: false });
    finalizing.delete(ev.id);
    for (const a of awards) { await store.grant(a.userId, a.coins, 'tournament', String(ev.id)); Rooms.notifyUser(a.userId, { kind: 'prize', coins: a.coins, title: ev.title }); }
    await Platform.reloadEvents(); await audit(req, 'events.finalize', String(ev.id), { awards }); res.json({ ok: true, awards });
  });

  // ---------- الإشعارات ----------
  api.post('/notifications', P('notify.send'), limiter('notify', 10, 60000), async (req, res) => {
    const title = txt2(req.body?.title, 100), body = txt2(req.body?.body ?? {}, 500), userId = req.body?.userId ? String(req.body.userId) : null;
    if (!title?.ar && !title?.en) return bad(res, 'title_required');
    const n = await store.addNotification({ userId, title, body, by: req.admin.userId });
    if (userId) Rooms.notifyUser(userId, { kind: 'notification', n }); else Rooms.notifyAll({ kind: 'notification', n });
    await audit(req, 'notify.send', userId, { title }); res.json({ ok: true, notification: n });
  });
  api.get('/notifications', P('notify.send'), async (req, res) => res.json({ notifications: (await store.listNotifications({ limit: 50 })).reverse() }));

  // ---------- مركز الأمان ----------
  api.get('/security', P('security.view'), async (req, res) => res.json({ audit: await auditNames(await store.listAudit({ limit: 100 })), logins: await store.listLogins(100), bans: await store.listBans(),
    suspicious: await store.suspicious({ threshold: Platform.settings().economy.suspiciousThreshold ?? 2000 }), reports: await store.listReports({ status: 'open' }) }));
  api.get('/audit', P('security.view'), async (req, res) => res.json({ audit: await auditNames(await store.listAudit({ limit: int(req.query.limit, 1, 500) ?? 100, actor: req.query.actor ? String(req.query.actor) : undefined, action: req.query.action ? String(req.query.action) : undefined })) }));
  api.get('/reports', P('reports.view'), async (req, res) => res.json({ reports: await store.listReports({ status: req.query.status ? String(req.query.status) : undefined }) }));
  api.put('/reports/:id', P('reports.handle'), async (req, res) => {
    const status = String(req.body?.status || ''); if (!['open', 'resolved', 'dismissed'].includes(status)) return bad(res, 'bad_status');
    const r = await store.setReport(req.params.id, { status, handledBy: req.admin.userId, note: cleanText(req.body?.note, 300) }); if (!r) return bad(res, 'not_found', 404);
    await audit(req, 'reports.' + status, String(req.params.id)); res.json({ ok: true, report: r });
  });

  // ---------- الطاقم والصلاحيات ----------
  api.get('/staff', P('staff.view'), async (req, res) => res.json({ owners: [...OWNER_IDS], staff: await store.listStaff() }));
  api.put('/staff/:userId', P('staff.edit'), async (req, res) => {
    const id = String(req.params.userId), role = req.body?.role ? String(req.body.role) : null;
    if (role && !ROLES.includes(role)) return bad(res, 'bad_role');
    if (OWNER_IDS.has(id)) return bad(res, 'owner_protected', 403);          // لا أحد يغير صلاحيات المالك
    if (id === req.admin.userId) return bad(res, 'self', 403);
    const current = await roleOf(id);
    // المشرف (admin) يدير فقط moderator/support، والمالك فقط يمنح أو يسحب admin
    if (req.admin.role !== 'owner' && ((role && RANK[role] >= RANK[req.admin.role]) || (current && RANK[current] >= RANK[req.admin.role]))) return bad(res, 'forbidden', 403);
    // يمكن تعيين شخص لم يفتح اللعبة بعد، بشرط أن يكون رقم Discord صحيحاً
    if (role && !/^\d{17,20}$/.test(id) && !(await store.getUser(id))) return bad(res, 'bad_user_id', 400);
    if (!confirmGate(req, res, 'staff.edit', { id, role }, { userId: id, from: current, to: role })) return;
    await store.setRole(id, role, req.admin.userId);
    if (!role) revokeUserSessions(id);
    await audit(req, 'staff.edit', id, { from: current, to: role }); res.json({ ok: true });
  });

  // ---------- إعدادات المنصة ----------
  api.get('/settings', P('settings.view'), (req, res) => {
    const s = Platform.settings();
    // المفاتيح السرية لا تُرسل أبداً
    res.json({ ...s, discordApp: { clientId: DISCORD_CLIENT_ID || null, secretConfigured: !!DISCORD_CLIENT_SECRET, adminUrl: adminBase(req) + '/admin/', owners: OWNER_IDS.size } });
  });
  api.put('/settings/:section', async (req, res) => {
    const section = req.params.section, b = req.body ?? {};
    const perm = section === 'discord' ? 'settings.discord' : 'settings.edit';
    if (!can(req.admin.role, perm)) return bad(res, 'forbidden', 403);
    let next;
    if (section === 'platform') {
      const name = cleanText(b.name, 40), hex = /^#[0-9a-f]{6}$/i;
      if (!name || !hex.test(b.colors?.brand ?? '') || !hex.test(b.colors?.brand2 ?? '')) return bad(res, 'bad_platform');
      const langs = Array.isArray(b.langs) ? b.langs.filter(l => ['ar', 'en'].includes(l)) : ['ar', 'en'];
      if (!langs.length || !langs.includes(b.defaultLang)) return bad(res, 'bad_langs');
      // الشعار: صورة PNG/JPEG/WebP فقط (SVG ممنوع لأنه قد يحمل سكربتات) وحجم أقصى ~200KB
      const logo = b.logo ?? null;
      if (logo && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo)) return bad(res, 'bad_logo');
      if (logo && logo.length > 280000) return bad(res, 'logo_too_large');
      next = { name, logo, colors: { brand: b.colors.brand, brand2: b.colors.brand2 }, defaultLang: b.defaultLang, langs };
    } else if (section === 'maintenance') {
      next = { enabled: !!b.enabled, message: txt2(b.message ?? {}, 200) };
    } else if (section === 'notifications') {
      next = { announceEvents: !!b.announceEvents, rewardToasts: !!b.rewardToasts };
    } else if (section === 'discord') {
      const ok = (u) => !u || /^https:\/\/(discord\.gg|discord\.com)\/[\w\-/]+$/.test(u);
      if (!ok(b.inviteUrl) || !ok(b.supportUrl)) return bad(res, 'bad_url');
      next = { inviteUrl: b.inviteUrl || '', supportUrl: b.supportUrl || '' };
    } else return bad(res, 'not_found', 404);
    const sensitive = section === 'maintenance' || section === 'platform' || section === 'discord';
    if (sensitive && !confirmGate(req, res, 'settings.' + section, next, { section, enabled: next.enabled })) return;
    await Platform.saveSection(section, next);
    await audit(req, 'settings.' + section, null, section === 'platform' ? { ...next, logo: next.logo ? `[${next.logo.length} bytes]` : null } : next);
    if (section === 'maintenance') Rooms.notifyAll({ kind: 'maintenance', ...next });
    res.json({ ok: true, [section]: next });
  });

  app.use('/admin/api', api);
}
