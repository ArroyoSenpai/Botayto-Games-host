// أمان لوحة الإدارة — كل شيء على الخادم. إخفاء الأزرار في الواجهة ليس حماية.
import crypto from 'node:crypto';
import { store } from '../store.js';

// المالكون: Discord User IDs موثوقة من متغير بيئة على الخادم فقط (لا يمكن تعديلها من اللوحة)
export const OWNER_IDS = new Set(String(process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean));
export const RANK = { support: 1, moderator: 2, admin: 3, owner: 4 };
export const ROLES = ['support', 'moderator', 'admin'];

// الحد الأدنى من الدور لكل صلاحية
export const PERMS = {
  'overview.view': 'support', 'users.view': 'support', 'matches.view': 'support', 'rooms.view': 'support', 'games.view': 'support',
  'reports.view': 'support', 'reports.handle': 'support', 'events.view': 'support',
  'users.warn': 'moderator', 'users.ban': 'moderator', 'rooms.manage': 'moderator',
  'wallet.adjust': 'admin', 'economy.view': 'admin', 'economy.edit': 'admin', 'games.edit': 'admin', 'events.edit': 'admin',
  'notify.send': 'admin', 'settings.view': 'admin', 'settings.edit': 'admin', 'security.view': 'admin', 'staff.view': 'admin', 'staff.edit': 'admin',
  'settings.discord': 'owner',
};
export const can = (role, perm) => !!role && RANK[role] >= RANK[PERMS[perm] ?? 'owner'];
export const permsFor = (role) => Object.keys(PERMS).filter(p => can(role, p));

/** الدور الحالي — يُقرأ من الخادم في كل طلب (السحب فوري) */
export async function roleOf(userId) {
  if (OWNER_IDS.has(userId)) return 'owner';
  const r = await store.getRole(userId);
  return ROLES.includes(r) ? r : null;
}

// ---------- الجلسات ----------
const sessions = new Map(); // sha256(token) -> { userId, name, avatar, csrf, exp, ip }
const TTL = 8 * 3600 * 1000;
const h = (t) => crypto.createHash('sha256').update(t).digest('hex');
export function createSession(user, ip) {
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(h(token), { userId: user.id, name: user.name, avatar: user.avatar ?? null, csrf: crypto.randomBytes(24).toString('base64url'), exp: Date.now() + TTL, ip });
  return token;
}
export function destroySession(token) { if (token) sessions.delete(h(token)); }
export function revokeUserSessions(userId) { for (const [k, s] of sessions) if (s.userId === userId) sessions.delete(k); }
function getSession(token) {
  const s = token && sessions.get(h(token));
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(h(token)); return null; }
  return s;
}
setInterval(() => { const n = Date.now(); for (const [k, s] of sessions) if (s.exp < n) sessions.delete(k); }, 600000).unref();

export function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
const isHttps = (req) => req.secure || req.headers['x-forwarded-proto'] === 'https';
export function setCookie(res, req, name, value, { maxAge, path = '/admin', sameSite = 'Strict' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, 'HttpOnly', `SameSite=${sameSite}`];
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.floor(maxAge / 1000)}`);
  if (isHttps(req)) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}
// نثق بترويسات الوكيل فقط إذا جاء الاتصال من الجهاز نفسه (cloudflared / وكيل محلي) — وإلا يمكن تزويرها لتجاوز تحديد المعدل
const LOOPBACK = /^(::1|127\.|::ffff:127\.)/;
export const clientIp = (req) => {
  const remote = String(req.socket?.remoteAddress || '');
  if (!LOOPBACK.test(remote)) return remote;
  return String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || remote).split(',')[0].trim();
};

// ---------- تحديد المعدل ----------
const buckets = new Map();
export function rateLimit(key, limit, windowMs) {
  const now = Date.now(), b = buckets.get(key);
  if (!b || b.reset < now) { buckets.set(key, { n: 1, reset: now + windowMs }); return true; }
  return ++b.n <= limit;
}
setInterval(() => { const n = Date.now(); for (const [k, b] of buckets) if (b.reset < n) buckets.delete(k); }, 60000).unref();
export const limiter = (name, limit, windowMs) => (req, res, next) =>
  rateLimit(`${name}:${req.admin?.userId ?? clientIp(req)}`, limit, windowMs) ? next() : res.status(429).json({ error: 'rate_limited' });

// ---------- المصادقة + CSRF ----------
export function requireAdmin() {
  return async (req, res, next) => {
    const s = getSession(parseCookies(req).gs_admin);
    if (!s) return res.status(401).json({ error: 'unauthorized' });
    const role = await roleOf(s.userId);
    if (!role) { revokeUserSessions(s.userId); return res.status(403).json({ error: 'not_staff' }); }
    // CSRF: كل طلب يغيّر البيانات يجب أن يحمل الرمز الخاص بالجلسة في الترويسة
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const t = String(req.headers['x-csrf-token'] || '');
      if (t.length !== s.csrf.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(s.csrf))) return res.status(403).json({ error: 'csrf' });
    }
    req.admin = { ...s, role };
    next();
  };
}
export const requirePerm = (perm) => (req, res, next) => (can(req.admin?.role, perm) ? next() : res.status(403).json({ error: 'forbidden', perm }));

// ---------- تأكيد العمليات الحساسة (يفرضه الخادم) ----------
// أول طلب → 428 مع confirmId وملخص. الطلب الثاني بنفس البيانات + confirmId → يُنفَّذ. صالح دقيقتين ولمرة واحدة.
const confirms = new Map();
const digest = (o) => h(JSON.stringify(o));
export function confirmGate(req, res, action, params, summary) {
  const key = digest({ a: req.admin.userId, action, params });
  const id = req.body?.confirmId;
  if (id) {
    const c = confirms.get(id);
    confirms.delete(id);
    if (c && c.key === key && c.exp > Date.now()) return true;
    res.status(409).json({ error: 'confirm_mismatch' }); return false;
  }
  const cid = crypto.randomBytes(16).toString('base64url');
  confirms.set(cid, { key, exp: Date.now() + 120000 });
  res.status(428).json({ confirm: { id: cid, action, summary } });
  return false;
}
setInterval(() => { const n = Date.now(); for (const [k, c] of confirms) if (c.exp < n) confirms.delete(k); }, 60000).unref();

// ---------- سجل التدقيق ----------
export async function audit(req, action, target = null, details = {}) {
  try { await store.addAudit({ actor: req.admin.userId, role: req.admin.role, action, target, details, ip: clientIp(req) }); }
  catch (e) { console.error('[audit]', e.message); }
}

/** هل يحق للمنفّذ التصرف على هذا الهدف؟ (لا أحد يمس المالك، ولا مشرف يمس من هو أعلى أو مساوٍ له) */
export async function canTouch(actorRole, targetId) {
  if (OWNER_IDS.has(targetId)) return false; // المالك محمي تماماً (حظر وصلاحيات)
  const tr = await roleOf(targetId);
  return !tr || RANK[actorRole] > RANK[tr];
}
