import 'dotenv/config';
import { ALLOW_GUEST as GUEST_OK, DISCORD_API } from './config.js';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import compression from 'compression';
import { Server as SocketServer } from 'socket.io';
import { store, levelOf } from './store.js';
import { GAMES, CATEGORIES, ENGINES } from './games.js';
import * as Rooms from './rooms.js';
import * as Social from './social.js';
import * as Platform from './platform.js';
import { mountAdmin } from './admin/routes.js';
import { rateLimit, clientIp } from './admin/security.js';
import { cleanText } from './engines/framework/social.js';
import * as Econ from './economy/service.js';
import * as Prog from './progression/service.js';
import * as Solo from './solo/service.js';

const { DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET } = process.env;
const PORT = Number(process.env.PORT || 3001);
const ALLOW_GUEST = GUEST_OK;

if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET) {
  console.warn('⚠️  DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET غير موجودة في server/.env — تسجيل الدخول عبر Discord لن يعمل');
}

await store.init();
await Platform.loadPlatform();
console.log(`🗄️  التخزين: ${store.kind}`);
const app = express();
app.disable('x-powered-by');
app.use(compression());   // ضغط gzip للواجهة والـ API (مهم للجوال عبر بروكسي Discord)
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);
// لوحة الإدارة لها محلّل JSON خاص بها (حجم أكبر للشعار) — نتخطاها هنا
const json16 = express.json({ limit: '16kb' });
app.use((req, res, next) => (req.path.startsWith('/admin') ? next() : json16(req, res, next)));
mountAdmin(app);

// ---------- الجلسات ----------
// نصدر رمز جلسة خاصاً بنا بعد التحقق من Discord، ولا نرسل access_token لأي مكان آخر
const sessions = new Map(); // token -> { user, exp }
const SESSION_TTL = 12 * 60 * 60 * 1000;
function newSession(user) {
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, { user, exp: Date.now() + SESSION_TTL });
  return token;
}
function getSession(token) {
  const s = token && sessions.get(token);
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(token); return null; }
  return s;
}
setInterval(() => { const now = Date.now(); for (const [t, s] of sessions) if (s.exp < now) sessions.delete(t); }, 10 * 60 * 1000).unref();

const publicUser = (u) => ({
  id: u.id, username: u.username, name: u.global_name || u.username,
  avatar: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : null,
  guest: !!u.guest,
});

async function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const s = getSession(token);
  if (!s) return res.status(401).json({ error: 'unauthorized' });
  // الحظر يُفحص في الخادم مع كل طلب — لا يكفي إخفاء الواجهة
  const ban = await store.getBan(s.user.id);
  if (ban) { sessions.delete(token); return res.status(403).json({ error: 'banned', until: ban.until ?? null, reason: ban.reason }); }
  req.user = s.user; next();
}
const banReply = (res, ban) => res.status(403).json({ error: 'banned', until: ban.until ?? null, reason: ban.reason });

// ---------- OAuth2: تبادل الـ code بـ access_token (Embedded App SDK) ----------
app.post('/api/token', async (req, res) => {
  try {
    const code = String(req.body?.code || '');
    if (!code) return res.status(400).json({ error: 'missing code' });

    if (code.length > 200) return res.status(400).json({ error: 'bad_code' });
    if (!rateLimit('token:' + clientIp(req), 30, 60000)) return res.status(429).json({ error: 'rate_limited' });
    const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID, client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code', code,
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok) return res.status(400).json({ error: 'token_exchange_failed', details: tokenData.error });

    // التحقق من هوية المستخدم من Discord مباشرة (لا نثق ببيانات العميل)
    const meRes = await fetch(`${DISCORD_API}/users/@me`, { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
    if (!meRes.ok) return res.status(401).json({ error: 'identify_failed' });
    const me = await meRes.json();
    if (!me || typeof me.id !== 'string' || !/^\d{5,25}$/.test(me.id)) return res.status(401).json({ error: 'identify_failed' });

    const ban = await store.getBan(me.id);
    if (ban) return banReply(res, ban);
    const user = publicUser(await store.upsertUser(me));
    res.json({ access_token: tokenData.access_token, session: newSession(user), user });
  } catch (e) {
    // تعذر الوصول إلى Discord (شبكة/مهلة) — ليس خطأ داخلياً
    console.error('[token]', e.message);
    res.status(502).json({ error: 'discord_unreachable' });
  }
});

// دخول كضيف — للتطوير خارج Discord فقط
app.post('/api/guest', async (req, res) => {
  if (!ALLOW_GUEST) return res.status(403).json({ error: 'guest_disabled' });
  if (!rateLimit('guest:' + clientIp(req), Number(process.env.GUEST_RATE) || 60, 60000)) return res.status(429).json({ error: 'rate_limited' });
  const n = String(req.body?.name || '').replace(/[<>]/g, '').trim().slice(0, 20) || 'ضيف';
  const id = 'guest_' + crypto.randomBytes(4).toString('hex');
  const user = publicUser(await store.upsertUser({ id, username: n, global_name: n, guest: true }));
  res.json({ session: newSession(user), user });
});

// قياس الذاكرة الفعلية للاختبارات فقط (PERF_DEBUG + --expose-gc) — غير متاح في الإنتاج
if (process.env.PERF_DEBUG === 'true' && process.env.NODE_ENV !== 'production') app.get('/api/_mem', (_req, res) => { globalThis.gc?.(); const m = process.memoryUsage(); res.json({ heapMB: +(m.heapUsed / 1048576).toFixed(1), rssMB: +(m.rss / 1048576).toFixed(1), sessions: sessions.size }); });
// معرّف التطبيق عام (ليس سراً) — تحتاجه الواجهة المبنية مسبقاً
app.get('/api/client-config', (_req, res) => res.json({ clientId: DISCORD_CLIENT_ID || '' }));
app.get('/api/health', (_req, res) => res.json({ ok: true, store: store.kind, ...Rooms.stats() }));
app.get('/api/games', async (_req, res) => {
  const plays = await store.gamePlays(), now = Rooms.playingNow();
  res.json({
    categories: CATEGORIES,
    games: GAMES.map(g => {
      const e = ENGINES[g.id], lim = e ? Platform.playerLimits(g.id, e) : null;
      return { ...g, ...(lim ? { minPlayers: lim.min, maxPlayers: lim.max } : {}), options: e?.options ?? {}, plays: plays[g.id] ?? 0, playingNow: now[g.id] ?? 0, gate: Platform.gameGate(g.id) };
    }),
  });
});
app.get('/api/games/:id/updates', async (req, res) => res.json({ updates: await store.listGameUpdates(String(req.params.id), 5) }));

// ---------- المنصة (عام): الاسم والشعار والألوان والصيانة والفعاليات النشطة ----------
const publicEvent = (e) => ({ entryFee: e.entryFee ?? 0, id: e.id, type: e.type, title: e.title, description: e.description, startsAt: e.startsAt, endsAt: e.endsAt, gameId: e.gameId, multiplier: e.multiplier, goal: e.goal, reward: e.reward, prizes: e.prizes });
app.get('/api/platform', (_req, res) => res.json({ platform: Platform.publicPlatform(), events: Platform.activeEvents().map(publicEvent) }));

// ---------- خاص باللاعب ----------
const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
app.get('/api/daily', auth, async (req, res) => {
  const d = await store.getDaily(req.user.id), today = dayKey(Date.now()), yesterday = dayKey(Date.now() - 86400000);
  const streakNext = d?.last === yesterday ? d.streak + 1 : d?.last === today ? d.streak + 1 : 1;
  res.json({ claimed: d?.last === today, streak: d?.last === today || d?.last === yesterday ? d.streak : 0, next: Platform.dailyReward(streakNext) });
});
app.post('/api/daily', auth, async (req, res) => {
  if (req.user.guest && process.env.ECON_ALLOW_GUEST !== 'true') return res.status(403).json({ error: 'guest' });
  if (!rateLimit('daily:' + req.user.id, 5, 60000)) return res.status(429).json({ error: 'rate_limited' });
  try {
    const r = await store.claimDaily(req.user.id, dayKey(Date.now()), dayKey(Date.now() - 86400000), Platform.dailyReward);
    const bonus = await Prog.afterDaily(req.user.id, r.streak, dayKey(Date.now()));   // مكافأة خاصة كل 7 أيام
    res.json({ ok: true, ...r, bonus });
  } catch (e) { res.status(e.code === 'already_claimed' ? 409 : 500).json({ error: e.code ?? 'server_error' }); }
});
app.get('/api/events', auth, async (req, res) => {
  const evs = Platform.activeEvents();
  res.json({ events: await Promise.all(evs.map(async e => ({ ...publicEvent(e), joined: e.entryFee > 0 ? await store.hasClaim('eventjoin', `${e.id}:${req.user.id}`) : true, progress: e.goal ? await store.getProgress(req.user.id, e.id, Platform.periodKey(e.type)) : null }))) });
});
// دخول مسابقة برسوم: تُخصم مرة واحدة فقط (ذري)
app.post('/api/events/:id/join', auth, async (req, res) => {
  const e = Platform.activeEvents().find(x => x.id === Number(req.params.id));
  if (!e || !(e.entryFee > 0)) return res.status(404).json({ error: 'not_found' });
  if (!rateLimit('join:' + req.user.id, 10, 60000)) return res.status(429).json({ error: 'rate_limited' });
  try {
    const r = await store.txn(async (op) => {
      await op.lockUser(req.user.id);
      if (!(await op.once('eventjoin', `${e.id}:${req.user.id}`, req.user.id))) throw Object.assign(new Error('already_joined'), { code: 'already_joined' });
      return { coins: await op.coins(req.user.id, -e.entryFee, 'event_entry', e.id) };
    });
    res.json({ ok: true, ...r });
  } catch (err) { res.status(err.code === 'insufficient' ? 400 : 409).json({ error: err.code ?? 'server_error' }); }
});
app.get('/api/notifications', auth, async (req, res) => {
  const after = Number(req.query.after) || 0;
  res.json({ notifications: (await store.listNotifications({ userId: req.user.id, afterId: after, limit: 20 })).map(n => ({ id: n.id, title: n.title, body: n.body, at: n.at })) });
});
// الإبلاغ عن لاعب: محدود (5 بلاغات بالساعة) ولا يمكن الإبلاغ عن النفس
app.post('/api/report', auth, async (req, res) => {
  const target = String(req.body?.target || ''), reason = cleanText(req.body?.reason, 300), category = ['cheat', 'abuse', 'spam', 'other'].includes(req.body?.category) ? req.body.category : 'other';
  if (!target || target === req.user.id) return res.status(400).json({ error: 'bad_target' });
  if (reason.length < 3) return res.status(400).json({ error: 'reason_required' });
  if (!(await store.getUser(target))) return res.status(404).json({ error: 'not_found' });
  if (!rateLimit('report:' + req.user.id, 10, 60000) || (await store.countReports(req.user.id, Date.now() - 3600000)) >= 5) return res.status(429).json({ error: 'rate_limited' });
  const r = await store.addReport({ reporter: req.user.id, target, category, reason, gameId: req.body?.gameId ? String(req.body.gameId).slice(0, 40) : null });

  res.json({ ok: true, id: r.id });
});

// ---------- اقتصاد المجموعة الثالثة: الجاتشا والمقتنيات والسوق والمزادات والتبادل ----------
const ECON_ERR = { insufficient: 400, not_open: 409, items_changed: 409, locked: 409, already_top: 409, not_owner: 403, guest: 403, market_disabled: 403 };
const econ = (fn) => async (req, res) => {
  if (req.method !== 'GET' && !rateLimit('econ:' + req.user.id, 40, 60000)) return res.status(429).json({ error: 'rate_limited' });
  try { res.json({ ok: true, ...(await fn(req, res)) }); }
  catch (e) {
    if (!e.code) { console.error('[econ]', e); return res.status(500).json({ error: 'server_error' }); }
    res.status(ECON_ERR[e.code] ?? 400).json({ error: e.code, ...(e.min != null ? { min: e.min } : {}), ...(e.max != null ? { max: e.max } : {}) });
  }
};
const marketOn = () => { if (Platform.settings().market.enabled === false) throw Object.assign(new Error('market_disabled'), { code: 'market_disabled' }); };
app.get('/api/econ/catalog', (_req, res) => res.json(Econ.catalog()));
app.get('/api/econ/me', auth, econ(async (req) => {
  const [inventory, u, listings, trades] = await Promise.all([store.inventory(req.user.id), store.getUser(req.user.id), store.listListings({ seller: req.user.id, status: 'open' }), store.listTrades({ userId: req.user.id, status: 'open' })]);
  return { inventory, coins: u?.coins ?? 0, listings, trades };
}));
app.get('/api/econ/inventory/:id', auth, econ(async (req) => ({ inventory: (await store.inventory(String(req.params.id))).filter(i => !i.lock) })));
app.get('/api/econ/market', auth, econ(async () => ({ listings: await store.listListings({ status: 'open', limit: 200 }), auctions: await store.listAuctions({ status: 'open', limit: 200 }) })));
app.post('/api/econ/list', auth, econ(async (req) => { marketOn(); return Econ.list(req.user, req.body?.invId, req.body?.price); }));
app.post('/api/econ/buy', auth, econ(async (req) => { marketOn(); const r = await Econ.buy(req.user, req.body?.listingId); return r; }));
app.post('/api/econ/unlist', auth, econ(async (req) => ({ done: await Econ.unlist(req.user, req.body?.listingId) })));
app.post('/api/econ/auction', auth, econ(async (req) => { marketOn(); return Econ.auction(req.user, req.body?.invId, req.body?.start, req.body?.hours); }));
app.post('/api/econ/bid', auth, econ(async (req) => {
  marketOn();
  const r = await Econ.bid(req.user, req.body?.auctionId, req.body?.amount);
  if (r.prevBidder) Rooms.notifyUser(r.prevBidder, { kind: 'outbid', auctionId: Number(req.body.auctionId) });
  return r;
}));
app.post('/api/econ/auction-cancel', auth, econ(async (req) => ({ done: await Econ.cancelAuction(req.user, req.body?.auctionId) })));
app.post('/api/econ/trade', auth, econ(async (req) => {
  marketOn();
  const r = await Econ.offerTrade(req.user, req.body?.to, req.body?.give, req.body?.want);
  Rooms.notifyUser(String(req.body.to), { kind: 'trade_offer', from: req.user.name, tradeId: r.id });
  return r;
}));
app.post('/api/econ/trade/:id', auth, econ(async (req) => {
  const action = String(req.body?.action || '');
  const before = (await store.listTrades({ userId: req.user.id, status: 'open' })).find(t => t.id === Number(req.params.id));
  await Econ.respondTrade(req.user, req.params.id, action);
  if (before && action !== 'cancel') Rooms.notifyUser(before.from, { kind: 'trade_' + (action === 'accept' ? 'accepted' : 'declined'), by: req.user.name });
  return { done: true };
}));
// ---------- الحسابات والتقدم: الملف الشخصي، الإنجازات، المتجر، الحقيبة، الممر، VIP، الأكواد، الصدارة ----------
const prog = (fn, { write = false } = {}) => async (req, res) => {
  if (write && !rateLimit('prog:' + req.user.id, 40, 60000)) return res.status(429).json({ error: 'rate_limited' });
  if (write && req.user.guest && process.env.ECON_ALLOW_GUEST !== 'true') return res.status(403).json({ error: 'guest' });
  try { res.json({ ok: true, ...(await fn(req)) }); }
  catch (e) { if (!e.code) { console.error('[prog]', e); return res.status(500).json({ error: 'server_error' }); } res.status({ not_found: 404, insufficient: 400 }[e.code] ?? 409).json({ error: e.code }); }
};
app.get('/api/profile/:id', auth, prog(async (req) => { const id = String(req.params.id === 'me' ? req.user.id : req.params.id); return { profile: await Prog.profileView(req.user.id, id), solo: await Solo.profileStats(id) }; }));

// ---------- SOLO GAMES ----------
// الضيف يقدر يلعب ويتحقق الخادم من نتيجته، لكن بدون تسجيل أو مكافآت (إلا في وضع التطوير)
const soloRate = (req, res, next) => (rateLimit('solo:' + req.user.id, 40, 60000) ? next() : res.status(429).json({ error: 'rate_limited' }));
app.get('/api/solo', auth, prog(async (req) => Solo.hub(req.user)));
app.post('/api/solo/start', auth, soloRate, prog(async (req) => Solo.start(req.user, String(req.body?.game ?? ''), String(req.body?.difficulty ?? ''))));
app.post('/api/solo/finish', auth, soloRate, prog(async (req) => Solo.finish(req.user, req.body?.runId, req.body?.log)));
app.get('/api/solo/leaderboard/:game', auth, prog(async (req) => Solo.leaderboard(String(req.params.game), ['week', 'month', 'all'].includes(req.query.period) ? req.query.period : 'week')));
app.get('/api/me/equipables', auth, prog(async (req) => Prog.myEquipables(req.user.id)));
app.put('/api/me/settings', auth, prog(async (req) => Prog.updateSettings(req.user, req.body ?? {}), { write: true }));
app.put('/api/me/equip', auth, prog(async (req) => { const r = await Prog.equip(req.user, req.body ?? {}); Rooms.refreshLook(req.user.id); return r; }, { write: true }));
app.get('/api/achievements/:id', auth, prog(async (req) => {
  const id = String(req.params.id === 'me' ? req.user.id : req.params.id);
  if (id !== req.user.id && (await Prog.privacyOf(id)).hideProfile) throw Object.assign(new Error('private'), { code: 'private' });
  return { achievements: await Prog.achievementsView(id) };
}));
app.get('/api/shop', auth, prog(async (req) => Prog.shopView(req.user.id)));
app.post('/api/shop/buy', auth, prog(async (req) => Prog.buy(req.user, String(req.body?.offerId || '')), { write: true }));
app.get('/api/inventory', auth, prog(async (req) => ({ inventory: (await store.inventory(req.user.id)).map(i => ({ ...i, item: Prog.pubItem(Econ.itemById(i.itemId)) })) })));
app.post('/api/inventory/open', auth, prog(async (req) => Prog.openBox(req.user, String(req.body?.invId || '')), { write: true }));
app.post('/api/vip/buy', auth, prog(async (req) => { const r = await Prog.buyVip(req.user); Rooms.refreshLook(req.user.id); return r; }, { write: true }));
app.post('/api/redeem', auth, prog(async (req) => Prog.redeem(req.user, req.body?.code), { write: true }));
app.get('/api/pass', auth, prog(async (req) => Prog.passView(req.user.id)));
app.post('/api/pass/claim', auth, prog(async (req) => Prog.claimTier(req.user, req.body?.tier, req.body?.track), { write: true }));
// ---------- الأصدقاء ----------
app.get('/api/friends', auth, prog(async (req) => Social.list(req.user)));
app.get('/api/users/search', auth, prog(async (req) => Social.search(req.user, req.query.q)));
app.post('/api/friends/request', auth, prog(async (req) => Social.request(req.user, req.body?.userId), { write: true }));
app.post('/api/friends/respond', auth, prog(async (req) => Social.respond(req.user, req.body?.userId, !!req.body?.accept), { write: true }));
app.delete('/api/friends/:id', auth, prog(async (req) => Social.remove(req.user, req.params.id), { write: true }));
app.post('/api/friends/invite', auth, prog(async (req) => {
  const to = String(req.body?.userId ?? '');
  if (!(await Social.areFriends(req.user.id, to))) throw Object.assign(new Error('not_friends'), { code: 'not_friends' });
  const r = Rooms.inviteToMyRoom(req.user.id, to); if (r.error) throw Object.assign(new Error(r.error), { code: r.error }); return r;
}, { write: true }));
app.post('/api/pass/claim-all', auth, prog(async (req) => Prog.claimAll(req.user), { write: true }));
app.post('/api/pass/mission', auth, prog(async (req) => Prog.claimMission(req.user, req.body?.period, String(req.body?.id || '')), { write: true }));
app.post('/api/pass/premium', auth, prog(async (req) => Prog.buyPremium(req.user), { write: true }));
app.get('/api/leaderboards', auth, prog(async (req) => Prog.leaderboard({ type: String(req.query.type || 'wins'), period: String(req.query.period || 'all'), game: req.query.game ? String(req.query.game) : null, season: req.query.season ?? null })));
app.get('/api/seasons', auth, prog(async () => ({ current: await Prog.ensureSeason(), history: Platform.settings().seasons.history.map(h => ({ id: h.id, name: h.name, startsAt: h.startsAt, endedAt: h.endedAt, top: h.top.slice(0, 3) })) })));
Prog.setNotifier((uid, m) => Rooms.notifyUser(uid, m));
setInterval(() => Prog.housekeeping().catch(e => console.error('[season]', e)), 60000).unref();
setInterval(() => Econ.housekeeping((uid, m) => Rooms.notifyUser(uid, m)).catch(e => console.error('[econ housekeeping]', e)), Number(process.env.ECON_TICK_MS || 15000)).unref();
app.get('/api/leaderboard/:gameId', async (req, res) => res.json({ top: await store.leaderboard(String(req.params.gameId)) }));
app.get('/api/me', auth, async (req, res) => {
  const profile = await store.getUser(req.user.id);
  res.json({ user: req.user, profile, level: levelOf(profile?.xp ?? 0), ledger: await store.ledger(req.user.id, 10) });
});
app.delete('/api/me', auth, async (req, res) => { await store.deleteUser(req.user.id); res.json({ deleted: true }); });

// صفحات قانونية مطلوبة لـ App Verification / Discovery
app.use('/legal', express.static(path.resolve(import.meta.dirname, '../public/legal'), { extensions: ['html'] }));

// في الإنتاج: الخادم يقدم الواجهة المبنية
const dist = path.resolve(import.meta.dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  // الملفات ذات البصمة (assets/*-hash.js) تُخزن مؤقتاً سنة؛ صفحات HTML بدون تخزين حتى يصل التحديث فوراً
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '365d', index: false }));
  app.use(express.static(dist, { index: false, setHeaders: (res, f) => { if (f.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
  // لوحة الإدارة صفحة منفصلة (admin.html) — الحماية الحقيقية في /admin/api وليست في إخفاء الصفحة
  if (fs.existsSync(path.join(dist, 'admin.html'))) app.get(/^\/admin\/?$/, (_req, res) => res.sendFile(path.join(dist, 'admin.html')));
  app.get(/^\/(?!api|socket\.io|legal|admin).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
else {
  // بدل شاشة بيضاء: صفحة تشرح السبب والحل
  app.get(/^\/(?!api|socket\.io|legal|admin\/api).*/, (_req, res) => res.status(503).type('html').send(`<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;background:#0b0918;color:#eee;padding:30px;text-align:center" dir="rtl">
    <h2>⚠️ الواجهة غير مبنية</h2><p>شغّل <b>setup.bat</b> مرة واحدة (أو <code>npm run build</code>) ثم أعد تشغيل <b>start.bat</b>.</p>
    <p dir="ltr">The interface is not built. Run <b>setup.bat</b> once (or <code>npm run build</code>), then restart <b>start.bat</b>.</p></body>`));
}

// أخطاء الطلبات (JSON معطوب، حجم زائد): رد JSON واضح بدون تفاصيل داخلية
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('[http]', err);
  res.status(status).json({ error: err.type === 'entity.too.large' ? 'payload_too_large' : err.type === 'entity.parse.failed' ? 'bad_json' : status >= 500 ? 'server_error' : 'bad_request' });
});

// ---------- Socket.IO: المزامنة اللحظية ----------
// داخل Discord يتصل العميل على /.proxy/socket.io ويحذف Discord البادئة قبل الوصول هنا
const server = http.createServer(app);
const io = new SocketServer(server, {
  path: '/socket.io',
  maxHttpBufferSize: 8 * 1024,
  pingInterval: 5000, pingTimeout: 5000, // كشف الانقطاع خلال ~10 ثوانٍ
});

// التحقق من نشاط Discord من الخادم (اختياري: يحتاج DISCORD_BOT_TOKEN)
// بدونه نعتمد instanceId/guildId القادمة من الـ SDK في المتصفح — وهي قابلة للتزوير (موثق في التقرير)
const instanceCache = new Map();
async function verifyInstance(instanceId, userId) {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token || !instanceId) return null;
  const hit = instanceCache.get(instanceId);
  let data = hit && hit.exp > Date.now() ? hit.data : null;
  if (!data) {
    if (!/^[\w-]{1,100}$/.test(instanceId)) return { ok: false };
    const r = await fetch(`${DISCORD_API}/applications/${DISCORD_CLIENT_ID}/activity-instances/${encodeURIComponent(instanceId)}`, { headers: { Authorization: `Bot ${token}` } }).catch(() => null);
    data = r?.ok ? await r.json() : { missing: true };
    instanceCache.set(instanceId, { data, exp: Date.now() + 30000 });
    if (instanceCache.size > 5000) instanceCache.delete(instanceCache.keys().next().value);
  }
  if (data.missing || !Array.isArray(data.users) || !data.users.includes(userId)) { instanceCache.delete(instanceId); return { ok: false }; }
  return { ok: true, guildId: data.location?.guild_id ?? null };
}

// التحقق من الهوية قبل قبول أي اتصال
io.use(async (socket, next) => {
  const s = getSession(socket.handshake.auth?.session);
  if (!s) return next(new Error('bad_session'));
  try { if (await store.getBan(s.user.id)) { sessions.delete(socket.handshake.auth.session); return next(new Error('banned')); } } catch {}
  socket.data.user = s.user;
  const raw = socket.handshake.auth ?? {};
  let instanceId = raw.instanceId ? String(raw.instanceId).slice(0, 100) : null, guildId = raw.guildId ? String(raw.guildId).slice(0, 30) : null;
  const v = await verifyInstance(instanceId, s.user.id);
  if (v) { if (v.ok) guildId = v.guildId; else { instanceId = null; guildId = null; } }   // نشاط غير موثّق: بدون غرفة صوتية ولا نطاق سيرفر
  socket.data.ctx = { instanceId, guildId, verified: !!v?.ok };
  next();
});

io.on('connection', (socket) => {
  const user = socket.data.user;
  const { instanceId, guildId } = socket.data.ctx ?? {};
  let count = 0;
  const rate = setInterval(() => { count = 0; }, 1000);
  Rooms.attach(socket, user, { instanceId: instanceId ? String(instanceId) : null, guildId: guildId ? String(guildId) : null });

  socket.on('cmd', (msg, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (++count > 25) return reply({ error: 'rate_limited' }); // حد ضد الإغراق
    try { reply(Rooms.handle(user.id, msg) ?? { ok: true }); }
    catch (e) { console.error('[cmd]', msg?.type, e); reply({ error: 'server_error' }); }
  });
  socket.on('ping2', (t, ack) => typeof ack === 'function' && ack(t));
  // قياس زمن الاستجابة من جهة الخادم (لا نثق بقياس العميل)
  const rttTimer = setInterval(() => {
    const t0 = Date.now();
    socket.timeout(3000).emit('sping', t0, (err) => { if (!err) Rooms.setRtt(user.id, Math.min(1000, Date.now() - t0)); });
  }, 3000);
  socket.on('disconnect', () => { clearInterval(rate); clearInterval(rttTimer); Rooms.detach(socket, user.id); });
});

// HOST=127.0.0.1 على السيرفر السحابي: الخادم لا يُفتح للإنترنت مباشرة، فقط عبر Caddy (HTTPS)
const HOST = process.env.HOST || undefined;
server.listen(PORT, HOST, () => {
  console.log(`🎮 Botayto Games backend على http://${HOST ?? 'localhost'}:${PORT}`);
  console.log(fs.existsSync(dist) ? '   يقدم الواجهة من client/dist' : '   (الواجهة غير مبنية — شغّل npm run build أو وضع التطوير)');
  if (ALLOW_GUEST) console.log('   وضع الضيف مفعّل (للتطوير فقط)');
});

// إيقاف نظيف (systemd stop / إعادة تشغيل السيرفر): نوقف استقبال الاتصالات ثم نخرج
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => {
  if (stopping) return; stopping = true;
  console.log(`⏹️  ${sig}: إيقاف الخادم…`);
  io.close(); server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});
