// خدمة التقدم الموحدة لكل الألعاب: المستويات، الإنجازات، المهام، الموسم والممر، المتجر، الصناديق، VIP، الأكواد، لوحات الصدارة
// كل عملية مالية داخل store.txn (ذرية). كل مكافأة لمرة واحدة عبر claims (مفتاح أساسي فريد).
import crypto from 'node:crypto';
import { store, levelOf } from '../store.js';
import * as Platform from '../platform.js';
import { itemById, allItems, ITEMS, RARITIES, CATEGORIES, RARITY_INFO } from '../economy/items.js';
import { achievements } from './achievements.js';
import { LEVEL_TITLES } from './defaults.js';
import { ENGINES } from '../engines/index.js';
import { GAMES } from '../games.js';

const E = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });
const cfg = () => Platform.settings().progression;
const DAY = 86400000;
export const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
export const monthKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 7);
export function weekKey(t = Date.now()) {
  const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const y = d.getUTCFullYear(), w1 = new Date(Date.UTC(y, 0, 4));
  return `${y}-W${String(1 + Math.round(((d - w1) / DAY - 3 + ((w1.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`;
}
let notify = () => {};
export function setNotifier(fn) { notify = fn; }

// ---------- الموسم ----------
export function currentSeason() { return Platform.settings().seasons.current; }
export async function ensureSeason(now = Date.now()) {
  const s = Platform.settings().seasons;
  if (s.current && Date.parse(s.current.endsAt) > now) return s.current;
  return rollSeason(null, now);
}
/** إنهاء الموسم الحالي (يحفظ الترتيب النهائي في السجل) وبدء موسم جديد — التاريخ لا يُحذف */
export async function rollSeason(opts, now = Date.now()) {
  const s = structuredClone(Platform.settings().seasons), p = cfg().pass;
  if (s.current) {
    const top = (await store.topCounters('sp:' + s.current.id, 50)).slice(0, 50).map((r, i) => ({ rank: i + 1, id: r.id, name: r.name, sp: r.value }));
    const wins = (await store.topCounters('wins:s:' + s.current.id, 20)).slice(0, 20).map((r, i) => ({ rank: i + 1, id: r.id, name: r.name, wins: r.value }));
    s.history.unshift({ ...s.current, endedAt: new Date(now).toISOString(), top, wins }); s.history = s.history.slice(0, 24);
  }
  const id = (s.current?.id ?? s.history[0]?.id ?? 0) + 1;
  const days = opts?.days ?? p.seasonDays;
  s.current = { id, name: opts?.name ?? { ar: `الموسم ${id}`, en: `Season ${id}` }, startsAt: new Date(now).toISOString(), endsAt: new Date(now + days * DAY).toISOString() };
  await Platform.saveSection('seasons', s);
  return s.current;
}
export function passReward(tier) {
  const free = { coins: 20 + tier * 5 }, premium = { coins: 40 + tier * 10 };
  if (tier % 5 === 0) { free.item = 'box-basic'; premium.item = tier === 30 ? 'frame-season1' : 'box-rare'; }
  if (tier === 10) premium.item = 'frame-sunset';
  if (tier === 20) premium.item = 'box-frame';
  return { free, premium };
}

// ---------- المهام اليومية والأسبوعية ----------
const MISSIONS = {
  d: [
    { id: 'play3', metric: 'plays', target: 3, sp: 50, coins: 30, ar: 'العب 3 مباريات', en: 'Play 3 matches' },
    { id: 'win1', metric: 'wins', target: 1, sp: 60, coins: 40, ar: 'افز بمباراة', en: 'Win a match' },
    { id: 'win3', metric: 'wins', target: 3, sp: 120, coins: 80, ar: 'افز 3 مباريات', en: 'Win 3 matches' },
    { id: 'daily', metric: 'daily', target: 1, sp: 30, coins: 20, ar: 'استلم المكافأة اليومية', en: 'Claim the daily reward' },
    { id: 'game', metric: 'game', target: 2, sp: 70, coins: 40, ar: 'العب {g} مرتين', en: 'Play {g} twice' },
  ],
  w: [
    { id: 'play20', metric: 'plays', target: 20, sp: 300, coins: 150, ar: 'العب 20 مباراة', en: 'Play 20 matches' },
    { id: 'win10', metric: 'wins', target: 10, sp: 400, coins: 200, ar: 'افز 10 مباريات', en: 'Win 10 matches' },
    { id: 'games4', metric: 'games', target: 4, sp: 300, coins: 150, ar: 'العب 4 ألعاب مختلفة', en: 'Play 4 different games' },
    { id: 'market1', metric: 'deals', target: 1, sp: 200, coins: 100, ar: 'أكمل بيعاً أو تبادلاً', en: 'Complete a sale or trade' },
  ],
};
const roomGames = () => GAMES.filter(g => ENGINES[g.id] && g.status === 'ready' && !g.page && g.id !== 'sync-test').map(g => g.id);
const seeded = (s) => crypto.createHash('sha256').update(s).digest().readUInt32BE(0);
/** 3 مهام لكل لاعب لكل فترة — ثابتة طوال الفترة (تُشتق من المعرف والتاريخ) */
export function missionsFor(userId, period, now = Date.now()) {
  const key = period === 'd' ? dayKey(now) : weekKey(now);
  const pool = [...MISSIONS[period]], out = [];
  let h = seeded(`${userId}:${key}`);
  while (out.length < 3 && pool.length) { out.push(pool.splice(h % pool.length, 1)[0]); h = Math.floor(h / 7) + 13; }
  return out.map(m => {
    if (m.metric !== 'game') return { ...m, key };
    const gs = roomGames(), g = gs[seeded(`${userId}:${key}:g`) % gs.length];
    return { ...m, id: `game-${g}`, game: g, key };
  });
}
const pfx = (period, key) => `m:${period}:${key}:`;
function missionProgress(m, period, counters) {
  const p = pfx(period, m.key);
  if (m.metric === 'game') return counters[p + 'g:' + m.game] ?? 0;
  if (m.metric === 'games') return Object.keys(counters).filter(k => k.startsWith(p + 'g:')).length;
  return counters[p + m.metric] ?? 0;
}
async function bumpPeriod(op, userId, metric, n = 1, now = Date.now()) {
  await op.counter(userId, pfx('d', dayKey(now)) + metric, n);
  await op.counter(userId, pfx('w', weekKey(now)) + metric, n);
}

// ---------- المستويات ----------
export const titleForLevel = (lvl) => [...LEVEL_TITLES].reverse().find(t => lvl >= t.level) ?? LEVEL_TITLES[0];
/** مكافأة كل مستوى جديد لمرة واحدة (حتى لو تأخر الفحص) */
async function levelRewards(op, userId) {
  const u = await op.lockUser(userId), lvl = levelOf(u.xp).level, L = cfg().levels, gained = [];
  for (let l = 2; l <= Math.min(lvl, 200); l++) {
    if (!(await op.once('level', `${userId}:${l}`, userId))) continue;
    const coins = L.coinPerLevel * l; await op.coins(userId, coins, 'level_up', l);
    let item = null;
    if (L.boxEvery && l % L.boxEvery === 0 && itemById(L.box)) item = (await op.give(userId, L.box, 'level')).itemId;
    gained.push({ level: l, coins, item, title: LEVEL_TITLES.find(t => t.level === l) ?? null });
  }
  return gained;
}

// ---------- الإنجازات ----------
async function statsFor(userId, counters) {
  const u = await store.getUser(userId), inv = await store.inventory(userId);
  const chars = new Set(inv.filter(i => itemById(i.itemId)?.category === 'character').map(i => i.itemId));
  return { c: counters, level: levelOf(u?.xp ?? 0).level, uniqueChars: chars.size, legendaryChars: [...chars].filter(id => itemById(id)?.rarity === 'legendary').length, uniqueBase: ITEMS.filter(i => chars.has(i.id)).length,
    gamesPlayed: Object.keys(counters).filter(k => k.startsWith('plays:g:')).length };
}
async function checkAchievements(userId) {
  const counters = await store.countersOf(userId), s = await statsFor(userId, counters);
  const due = achievements().filter(a => a.test(s) >= a.target);
  if (!due.length) return [];
  return store.txn(async (op) => {
    const got = [];
    for (const a of due) {
      if (!(await op.once('ach', `${userId}:${a.id}`, userId))) continue;
      if (a.reward.coins) await op.coins(userId, a.reward.coins, 'achievement', a.id);
      if (a.reward.xp) await op.xp(userId, a.reward.xp);
      got.push(a);
    }
    return got;
  });
}
/** بعد أي تقدم: إنجازات ثم مستويات (وقد تفتح الإنجازات مستويات) */
export async function settle(userId) {
  if (!(await store.getUser(userId))) return { achievements: [], levels: [] };
  const ach = await checkAchievements(userId);
  const levels = await store.txn((op) => levelRewards(op, userId));
  const more = levels.length ? await checkAchievements(userId) : [];
  for (const a of [...ach, ...more]) notify(userId, { kind: 'achievement', id: a.id, icon: a.icon, name: a.name, rarity: a.rarity, reward: a.reward });
  for (const l of levels) notify(userId, { kind: 'level_up', level: l.level, coins: l.coins, item: l.item ? itemById(l.item)?.name : null, title: l.title ? { ar: l.title.ar, en: l.title.en } : null });
  return { achievements: [...ach, ...more].map(a => a.id), levels };
}

// ---------- أحداث من كل الألعاب ----------
/** يُستدعى بعد حفظ نتيجة أي مباراة — يعمل تلقائياً مع أي لعبة جديدة */
export async function afterMatch({ gameId, players, winners = [], draw, meta = {} }, now = Date.now()) {
  const season = await ensureSeason(now), p = cfg().pass, wk = weekKey(now), mo = monthKey(now);
  for (const id of players) {
    if (!(await store.getUser(id))) continue;
    const won = !draw && winners.includes(id);
    await store.txn(async (op) => {
      const inc = (k, n = 1) => op.counter(id, k, n);
      await inc('plays'); await inc('plays:g:' + gameId);
      await bumpPeriod(op, id, 'plays', 1, now); await bumpPeriod(op, id, 'g:' + gameId, 1, now);
      if (won) {
        for (const k of ['wins', 'wins:g:' + gameId, 'wins:w:' + wk, 'wins:m:' + mo, 'wins:s:' + season.id, `wins:gw:${gameId}:${wk}`, `wins:gm:${gameId}:${mo}`]) await inc(k);
        await bumpPeriod(op, id, 'wins', 1, now);
        if (gameId === 'boss-raid' && meta.difficulty === 'hard') await inc('bossHard');
      }
      if (gameId === 'roulette' && (meta.points?.[id] ?? 0) >= 50) await inc('rouletteBig');
      await inc('sp:' + season.id, p.spPlay + (won ? p.spWin : 0));
    });
    await settle(id);
  }
}
export async function afterDeal(userId, kind /* trades | sales */) {
  await store.txn(async (op) => { await op.counter(userId, kind, 1); await bumpPeriod(op, userId, 'deals', 1); });
  return settle(userId);
}
/** بعد مطالبة يومية ناجحة (claimDaily ذري): مكافأة خاصة كل 7 أيام لمرة واحدة */
export async function afterDaily(userId, streak, day = dayKey()) {
  const d7 = cfg().daily7;
  const bonus = await store.txn(async (op) => {
    await bumpPeriod(op, userId, 'daily', 1);
    const best = await op.counter(userId, 'bestStreak', 0);
    if (streak > best) await op.counter(userId, 'bestStreak', streak - best);
    if (streak % 7 !== 0 || !(await op.once('daily7', `${userId}:${day}`, userId))) return null;
    if (d7.bonusCoins) await op.coins(userId, d7.bonusCoins, 'daily7', day);
    const it = d7.box && itemById(d7.box) ? await op.give(userId, d7.box, 'daily7') : null;
    return { coins: d7.bonusCoins, item: it?.itemId ?? null };
  });
  await settle(userId);
  return bonus;
}

// ---------- الملف الشخصي ----------
const PRIVACY = { hideProfile: false, hideInventory: false, showOnLeaderboard: true, allowTrades: true };
export const vipActive = (prof, now = Date.now()) => !!prof.vipUntil && Date.parse(prof.vipUntil) > now;
export async function profileView(viewerId, userId) {
  const u = await store.getUser(userId); if (!u) throw E('not_found');
  const prof = await store.getProfile(userId), privacy = { ...PRIVACY, ...(prof.settings ?? {}) }, self = viewerId === userId;
  const lv = levelOf(u.xp), eq = prof.equipped ?? {};
  const frame0 = eq.frame && itemById(eq.frame)?.category === 'frame' ? itemById(eq.frame) : null;
  const frame = frame0?.vipOnly && !vipActive(prof) ? null : frame0;
  const ach = await store.claimsOf(userId, 'ach'), unlocked = new Set(ach.map(a => a.key.split(':').slice(1).join(':')));
  const owned = eq.title?.startsWith('title-') || eq.title?.startsWith('c-') ? await store.inventory(userId) : [];
  const title = (eq.title && titlesFor(lv.level, unlocked, owned).find(t => t.id === eq.title)) || titleForLevel(lv.level);
  const vip = vipActive(prof);
  const base = { id: u.id, name: u.global_name || u.username, avatar: u.avatar, level: lv, title: { id: title.id, ar: title.ar ?? title.name?.ar, en: title.en ?? title.name?.en, rarity: title.rarity ?? null },
    frame: frame ? { id: frame.id, ...frame.frame } : null, vip, vipUntil: self ? prof.vipUntil ?? null : undefined, accent: vip ? prof.accent ?? null : null, self };
  if (privacy.hideProfile && !self) return { ...base, private: true };
  const counters = await store.countersOf(userId);
  const topGames = Object.entries(counters).filter(([k]) => k.startsWith('plays:g:')).map(([k, v]) => ({ gameId: k.slice(8), plays: v, wins: counters['wins:g:' + k.slice(8)] ?? 0 }))
    .sort((a, b) => b.wins - a.wins || b.plays - a.plays).slice(0, 5);
  const defs = achievements();
  const badges = (eq.badges ?? []).filter(id => unlocked.has(id)).map(id => defs.find(a => a.id === id)).filter(Boolean).map(a => ({ id: a.id, icon: a.icon, name: a.name, rarity: a.rarity }));
  let showcase = [], collection = null;
  if (!privacy.hideInventory || self) {
    const inv = await store.inventory(userId);
    showcase = (eq.showcase ?? []).map(iid => inv.find(i => i.id === String(iid))).filter(Boolean).map(i => ({ invId: i.id, ...pubItem(itemById(i.itemId)) }));
    const chars = new Set(inv.filter(i => itemById(i.itemId)?.category === 'character').map(i => i.itemId));
    collection = { unique: chars.size, total: allItems().filter(i => i.category === 'character').length, items: inv.length };
  }
  return { ...base, bio: prof.bio ?? '', joined: u.first_seen, coins: self ? u.coins : undefined,
    stats: { plays: counters.plays ?? 0, wins: counters.wins ?? 0, winRate: counters.plays ? Math.round(100 * (counters.wins ?? 0) / counters.plays) : 0, bestStreak: counters.bestStreak ?? 0, topGames },
    badges, showcase, collection, achievements: { unlocked: unlocked.size, total: defs.length },
    settings: self ? privacy : undefined, equipped: self ? eq : undefined };
}
/** شكل اللاعب في اللوبي: الإطار واللقب والشارات (خفيف — بدون المخزون الكامل إلا للقب من الأغراض) */
export async function lookOf(userId) {
  const u = await store.getUser(userId); if (!u) return null;
  const prof = await store.getProfile(userId), eq = prof.equipped ?? {}, vip = vipActive(prof);
  const lv = levelOf(u.xp);
  const frame0 = eq.frame && itemById(eq.frame)?.category === 'frame' ? itemById(eq.frame) : null;
  const frame = frame0?.vipOnly && !vip ? null : frame0;
  const ach = await store.claimsOf(userId, 'ach'), unlocked = new Set(ach.map(a => a.key.split(':').slice(1).join(':')));
  const owned = eq.title?.startsWith('title-') || eq.title?.startsWith('c-') ? await store.inventory(userId) : [];
  const title = (eq.title && titlesFor(lv.level, unlocked, owned).find(t => t.id === eq.title)) || titleForLevel(lv.level);
  const defs = achievements();
  const badges = (eq.badges ?? []).filter(id => unlocked.has(id)).map(id => defs.find(a => a.id === id)).filter(Boolean).slice(0, 3).map(a => ({ id: a.id, icon: a.icon, name: a.name, rarity: a.rarity }));
  return { level: lv.level, vip, frame: frame ? { id: frame.id, ...frame.frame } : null,
    title: { ar: title.ar ?? title.name?.ar, en: title.en ?? title.name?.en, rarity: title.rarity ?? null }, badges };
}
export const pubItem = (i) => i && ({ id: i.id, icon: i.icon, name: i.name, rarity: i.rarity, category: i.category, stackable: i.stackable, power: i.power, frame: i.frame, vipOnly: i.vipOnly, passOnly: i.passOnly, contents: i.contents ? { pool: i.contents.pool, rates: i.contents.rates, coins: i.contents.coins } : undefined });
function titlesFor(level, unlocked, inv = []) {
  const t = LEVEL_TITLES.filter(x => level >= x.level).map(x => ({ id: x.id, ar: x.ar, en: x.en, from: 'level' }));
  for (const id of new Set(inv.map(i => i.itemId))) { const it = itemById(id); if (it?.category === 'title' && !it.disabled) t.push({ id: it.id, ar: it.name.ar, en: it.name.en, rarity: it.rarity, from: 'shop' }); }
  for (const a of achievements()) if (unlocked.has(a.id) && ['epic', 'legendary'].includes(a.rarity)) t.push({ id: 'ach-' + a.id, ar: a.name.ar, en: a.name.en, from: 'achievement' });
  return t;
}
export async function myEquipables(userId) {
  const u = await store.getUser(userId), ach = await store.claimsOf(userId, 'ach'), unlocked = new Set(ach.map(a => a.key.split(':').slice(1).join(':')));
  const inv = await store.inventory(userId);
  return { titles: titlesFor(levelOf(u.xp).level, unlocked, inv), frames: [...new Set(inv.filter(i => itemById(i.itemId)?.category === 'frame').map(i => i.itemId))].map(id => pubItem(itemById(id))),
    characters: inv.filter(i => itemById(i.itemId)?.category === 'character').map(i => ({ invId: i.id, ...pubItem(itemById(i.itemId)) })), badges: achievements().filter(a => unlocked.has(a.id)).map(a => ({ id: a.id, icon: a.icon, name: a.name })) };
}
export async function updateSettings(user, b) {
  const cleanBio = (t) => String(t ?? '').normalize('NFKC').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').replace(/(https?:\/\/|www\.|discord\.gg\/)\S+/gi, '🔗').slice(0, 160);
  return store.txn(async (op) => {
    await op.lockUser(user.id);
    const prof = await op.profile(user.id), s = { ...PRIVACY, ...(prof.settings ?? {}) };
    for (const k of Object.keys(PRIVACY)) if (b[k] !== undefined) s[k] = !!b[k];
    prof.settings = s;
    if (b.bio !== undefined) prof.bio = cleanBio(b.bio);
    if (b.accent !== undefined) { if (!vipActive(prof)) throw E('vip_only'); if (b.accent && !/^#[0-9a-f]{6}$/i.test(b.accent)) throw E('bad_color'); prof.accent = b.accent || null; }
    await op.setProfile(user.id, prof); return { settings: s, bio: prof.bio ?? '', accent: prof.accent ?? null };
  });
}
export async function equip(user, b) {
  const eq = await myEquipables(user.id);
  return store.txn(async (op) => {
    const prof = await op.profile(user.id), cur = prof.equipped ?? {};
    if (b.frame !== undefined) { if (b.frame && !eq.frames.some(f => f.id === b.frame)) throw E('not_owner'); if (b.frame && itemById(b.frame)?.vipOnly && !vipActive(prof)) throw E('vip_only'); cur.frame = b.frame || null; }
    if (b.title !== undefined) { if (b.title && !eq.titles.some(t => t.id === b.title)) throw E('locked'); cur.title = b.title || null; }
    if (b.showcase !== undefined) { const ids = [...new Set((b.showcase ?? []).map(String))].slice(0, 3); if (ids.some(i => !eq.characters.some(c => c.invId === i))) throw E('not_owner'); cur.showcase = ids; }
    if (b.badges !== undefined) { const ids = [...new Set((b.badges ?? []).map(String))].slice(0, 3); if (ids.some(i => !eq.badges.some(x => x.id === i))) throw E('locked'); cur.badges = ids; }
    prof.equipped = cur; await op.setProfile(user.id, prof); return { equipped: cur };
  });
}
export async function privacyOf(userId) { const p = await store.getProfile(userId); return { ...PRIVACY, ...(p.settings ?? {}) }; }

// ---------- الإنجازات للاعب ----------
export async function achievementsView(userId) {
  const counters = await store.countersOf(userId), s = await statsFor(userId, counters);
  const got = Object.fromEntries((await store.claimsOf(userId, 'ach')).map(c => [c.key.split(':').slice(1).join(':'), c.at]));
  return achievements().map(a => {
    const done = !!got[a.id], hide = a.secret && !done;
    return { id: a.id, icon: hide ? '❔' : a.icon, rarity: a.rarity, secret: !!a.secret, game: a.game ?? null, name: hide ? { ar: '؟؟؟', en: '???' } : a.name, desc: hide ? { ar: 'إنجاز سري', en: 'Secret achievement' } : a.desc,
      target: a.target, progress: hide ? null : Math.min(a.target, a.test(s)), unlockedAt: got[a.id] ?? null, reward: a.reward };
  });
}

// ---------- المتجر ----------
export const shopOffers = () => Platform.settings().shop.offers.filter(o => o.active && itemById(o.itemId));
export async function shopView(userId) {
  const prof = userId ? await store.getProfile(userId) : {}, vip = vipActive(prof), counters = userId ? await store.countersOf(userId) : {};
  const out = [], ownedIds = userId ? new Set((await store.inventory(userId)).map(i => i.itemId)) : new Set();   // استعلام واحد بدل استعلام لكل عرض
  for (const o of shopOffers()) {
    const it = itemById(o.itemId), sold = o.stock != null ? await store.claimCount('shopbuy', o.id + ':') : null;
    const owned = !it.stackable && ownedIds.has(it.id);
    out.push({ ...o, item: pubItem(it), sold, left: o.stock != null ? Math.max(0, o.stock - sold) : null, bought: counters['shop:' + o.id] ?? 0, owned, locked: o.vipOnly && !vip });
  }
  const v = cfg().vip;
  return { offers: out, vip, vipPrice: v.price, vipDays: v.days, vipEnabled: v.enabled, categories: CATEGORIES, rarities: RARITY_INFO };
}
export async function buy(user, offerId) {
  const o = shopOffers().find(x => x.id === offerId); if (!o) throw E('not_found');
  const it = itemById(o.itemId);
  return store.txn(async (op) => {
    await op.lockUser(user.id); await op.lockKey('shop:' + o.id);
    const prof = await op.profile(user.id);
    if (o.vipOnly && !vipActive(prof)) throw E('vip_only');
    if (!it.stackable && (await op.ownedCount(user.id, it.id)) > 0) throw E('already_owned');
    if (o.perUser != null && (await op.counter(user.id, 'shop:' + o.id, 0)) >= o.perUser) throw E('limit_reached');
    if (o.stock != null && (await op.claimCount('shopbuy', o.id + ':')) >= o.stock) throw E('sold_out');
    const coins = await op.coins(user.id, -o.price, 'shop', o.id);
    const inv = await op.give(user.id, it.id, 'shop');
    await op.counter(user.id, 'shop:' + o.id, 1);
    await op.once('shopbuy', `${o.id}:${inv.id}`, user.id);
    return { coins, item: inv };
  });
}

// ---------- الصناديق ----------
const RNG = (n) => crypto.randomInt(n);
function rollFrom(contents) {
  const pool = (r) => allItems().filter(i => i.category === contents.pool && i.rarity === r && !i.vipOnly && !i.passOnly && !i.disabled);
  let x = RNG(10000) / 100, acc = 0;
  let rar = RARITIES.find(r => (acc += contents.rates[r] ?? 0) > x) ?? 'common';
  if (!pool(rar).length) rar = RARITIES.find(r => pool(r).length);
  const p = pool(rar); return p[RNG(p.length)];
}
export async function openBox(user, invId) {
  return store.txn(async (op) => {
    await op.lockUser(user.id);
    const box = await op.consume(user.id, String(invId)), def = itemById(box.itemId);
    if (def?.category !== 'box') throw E('not_box');
    const got = rollFrom(def.contents);
    let item = null, dupCoins = 0;
    if (!got.stackable && (await op.ownedCount(user.id, got.id)) > 0) dupCoins = { common: 60, rare: 150, epic: 400, legendary: 1000 }[got.rarity] ?? 50;   // مكرر غير قابل للتكديس ← عملات
    else item = await op.give(user.id, got.id, 'box');
    const [lo, hi] = def.contents.coins ?? [0, 0];
    const coins = (hi > 0 ? lo + RNG(hi - lo + 1) : 0) + dupCoins;
    if (coins) await op.coins(user.id, coins, 'box', def.id);
    await op.counter(user.id, 'boxes', 1);
    return { box: def.id, item: item ? { ...item, ...pubItem(got) } : null, duplicate: dupCoins ? pubItem(got) : null, coins };
  }).then(async (r) => { await settle(user.id); return r; });
}

// ---------- VIP ----------
// مزايا الاشتراك: إطار VIP يُعطى تلقائياً (مرة واحدة) ويُجهَّز إذا ما عنده إطار. يظهر فقط وقت ما الاشتراك فعّال
export const VIP_FRAME = 'frame-vip';
async function vipPerks(op, userId, prof) {
  let frameGranted = false;
  if (itemById(VIP_FRAME) && (await op.ownedCount(userId, VIP_FRAME)) === 0) { await op.give(userId, VIP_FRAME, 'vip'); frameGranted = true; }
  const eq = prof.equipped ?? {};
  if (!eq.frame) { prof.equipped = { ...eq, frame: VIP_FRAME }; }
  return { frameGranted };
}
export async function buyVip(user) {
  const v = cfg().vip; if (!v.enabled) throw E('vip_disabled');
  return store.txn(async (op) => {
    await op.lockUser(user.id);
    const prof = await op.profile(user.id), now = Date.now();
    const from = vipActive(prof, now) ? Date.parse(prof.vipUntil) : now;
    const coins = await op.coins(user.id, -v.price, 'vip', `${v.days}d`);
    prof.vipUntil = new Date(from + v.days * DAY).toISOString();
    const perks = await vipPerks(op, user.id, prof); await op.setProfile(user.id, prof);
    return { coins, vipUntil: prof.vipUntil, ...perks };
  });
}
export async function grantVip(userId, days) {
  return store.txn(async (op) => {
    await op.lockUser(userId);
    const prof = await op.profile(userId), now = Date.now();
    const from = vipActive(prof, now) ? Date.parse(prof.vipUntil) : now;
    prof.vipUntil = days > 0 ? new Date(from + days * DAY).toISOString() : null;
    const perks = days > 0 ? await vipPerks(op, userId, prof) : {}; await op.setProfile(userId, prof);
    return { vipUntil: prof.vipUntil, ...perks };
  });
}

// ---------- أكواد المكافآت ----------
export async function redeem(user, code) {
  const c = String(code ?? '').trim().toUpperCase();
  const def = Platform.settings().codes.list.find(x => x.code === c && x.active !== false);
  if (!def) throw E('bad_code');
  if (def.expiresAt && Date.parse(def.expiresAt) < Date.now()) throw E('expired');
  return store.txn(async (op) => {
    await op.lockUser(user.id); await op.lockKey('code:' + c);
    if (def.maxUses && (await op.claimCount('code', c + ':')) >= def.maxUses) throw E('code_used_up');
    if (!(await op.once('code', `${c}:${user.id}`, user.id))) throw E('already_redeemed');
    if (def.coins) await op.coins(user.id, def.coins, 'code', c);
    if (def.xp) await op.xp(user.id, def.xp);
    let item = null;
    if (def.itemId && itemById(def.itemId)) {
      const it = itemById(def.itemId);
      if (!it.stackable && (await op.ownedCount(user.id, it.id)) > 0) await op.coins(user.id, 100, 'code', c + ':dup');
      else item = await op.give(user.id, it.id, 'code');
    }
    return { coins: def.coins ?? 0, xp: def.xp ?? 0, item };
  }).then(async (r) => { await settle(user.id); return r; });
}

// ---------- الممر الموسمي ----------
// المسار المميز: premiumMode = 'vip' (يجي مع اشتراك VIP) | 'coins' (يُشترى بالعملات) | 'both'
// من اشتراه بالعملات لموسم معيّن يبقى له حتى لو تغيّر الوضع. VIP: مفتوح ما دام الاشتراك فعّال
const premiumMode = () => (['vip', 'coins', 'both'].includes(cfg().pass.premiumMode) ? cfg().pass.premiumMode : 'vip');
const premiumVia = (prof, seasonId) => (prof.pass?.[seasonId] === true ? 'bought' : premiumMode() !== 'coins' && vipActive(prof) ? 'vip' : null);
export async function passView(userId, now = Date.now()) {
  const season = await ensureSeason(now), p = cfg().pass, counters = await store.countersOf(userId), prof = await store.getProfile(userId);
  const sp = counters['sp:' + season.id] ?? 0, tier = Math.min(p.tiers, Math.floor(sp / p.spPerTier));
  const claimed = new Set((await store.claimsOf(userId, 'pass')).map(c => c.key.split(':').slice(1).join(':')));
  const via = premiumVia(prof, season.id), premium = !!via;
  const missions = await Promise.all(['d', 'w'].map(async (per) => (await Promise.resolve(missionsFor(userId, per, now))).map(m => ({ id: m.id, period: per, key: m.key, target: m.target, sp: m.sp, coins: m.coins,
    text: { ar: m.ar.replace('{g}', GAMES.find(g => g.id === m.game)?.name.ar ?? ''), en: m.en.replace('{g}', GAMES.find(g => g.id === m.game)?.name.en ?? '') },
    progress: Math.min(m.target, missionProgress(m, per, counters)), claimed: claimed.has(`m:${per}:${m.key}:${m.id}`) }))));
  return { season, sp, tier, tiers: p.tiers, spPerTier: p.spPerTier, premium, premiumVia: via, premiumMode: premiumMode(), vip: vipActive(prof), premiumPrice: p.premiumPrice,
    rewards: Array.from({ length: p.tiers }, (_, i) => { const t = i + 1, r = passReward(t); return { tier: t, free: { ...r.free, item: r.free.item ? pubItem(itemById(r.free.item)) : null, claimed: claimed.has(`${season.id}:${t}:free`) }, premium: { ...r.premium, item: r.premium.item ? pubItem(itemById(r.premium.item)) : null, claimed: claimed.has(`${season.id}:${t}:premium`) } }; }),
    missions: { daily: missions[0], weekly: missions[1] } };
}
/** «اجمع الكل»: يستلم كل المهام المكتملة (تعطي نقاط موسم) ثم كل المستويات المفتوحة (المجاني، والمميز لو عنده) */
export async function claimAll(user, now = Date.now()) {
  const out = { missions: 0, tiers: 0, coins: 0, sp: 0, items: [] };
  const v = await passView(user.id, now);
  for (const m of [...v.missions.daily, ...v.missions.weekly]) {
    if (m.claimed || m.progress < m.target) continue;
    try { const r = await claimMission(user, m.period, m.id, now); out.missions++; out.sp += r.sp; out.coins += r.coins ?? 0; } catch (e) { if (!['already_claimed', 'not_done'].includes(e.code)) throw e; }
  }
  const v2 = await passView(user.id, now);   // المهام ممكن فتحت مستويات جديدة
  for (const r of v2.rewards) {
    if (r.tier > v2.tier) break;
    for (const track of v2.premium ? ['free', 'premium'] : ['free']) {
      if (r[track].claimed) continue;
      try { const g = await claimTier(user, r.tier, track); out.tiers++; out.coins += g.coins ?? 0; if (g.item) out.items.push(g.item.itemId ?? g.item); } catch (e) { if (!['already_claimed', 'tier_locked', 'vip_required', 'premium_required'].includes(e.code)) throw e; }
    }
  }
  return out;
}
export async function claimTier(user, tier, track) {
  const season = await ensureSeason(), p = cfg().pass, t = Number(tier);
  if (!Number.isInteger(t) || t < 1 || t > p.tiers || !['free', 'premium'].includes(track)) throw E('bad_tier');
  const r = passReward(t)[track];
  return store.txn(async (op) => {
    await op.lockUser(user.id);
    const sp = await op.counter(user.id, 'sp:' + season.id, 0);
    if (Math.floor(sp / p.spPerTier) < t) throw E('tier_locked');
    if (track === 'premium' && !premiumVia(await op.profile(user.id), season.id)) throw E(premiumMode() === 'vip' ? 'vip_required' : 'premium_required');
    if (!(await op.once('pass', `${user.id}:${season.id}:${t}:${track}`, user.id))) throw E('already_claimed');
    if (r.coins) await op.coins(user.id, r.coins, 'pass', `${season.id}:${t}:${track}`);
    let item = null;
    if (r.item) { const it = itemById(r.item); if (!it.stackable && (await op.ownedCount(user.id, it.id)) > 0) await op.coins(user.id, 200, 'pass', 'dup'); else item = await op.give(user.id, r.item, 'pass'); }
    return { coins: r.coins, item };
  });
}
export async function claimMission(user, period, id, now = Date.now()) {
  if (!['d', 'w'].includes(period)) throw E('bad_mission');
  const m = missionsFor(user.id, period, now).find(x => x.id === id); if (!m) throw E('bad_mission');
  const season = await ensureSeason(now);
  const r = await store.txn(async (op) => {
    await op.lockUser(user.id);
    const counters = await store.countersOf(user.id);
    if (missionProgress(m, period, counters) < m.target) throw E('not_done');
    if (!(await op.once('pass', `${user.id}:m:${period}:${m.key}:${m.id}`, user.id))) throw E('already_claimed');
    await op.counter(user.id, 'sp:' + season.id, m.sp);
    if (m.coins) await op.coins(user.id, m.coins, 'mission', `${period}:${m.key}:${m.id}`);
    await op.counter(user.id, 'missions', 1);
    return { sp: m.sp, coins: m.coins };
  });
  await settle(user.id); return r;
}
export async function buyPremium(user) {
  const season = await ensureSeason(), price = cfg().pass.premiumPrice;
  if (premiumMode() === 'vip') throw E('vip_required');
  return store.txn(async (op) => {
    await op.lockUser(user.id);
    const prof = await op.profile(user.id);
    if (premiumVia(prof, season.id)) throw E('already_owned');
    const coins = await op.coins(user.id, -price, 'pass_premium', season.id);
    prof.pass = { ...(prof.pass ?? {}), [season.id]: true }; await op.setProfile(user.id, prof);
    return { coins };
  });
}

// ---------- لوحات الصدارة ----------
export async function leaderboard({ type = 'wins', period = 'all', game = null, season = null, limit = 20 }) {
  const cur = await ensureSeason();
  if (type === 'season' && season && Number(season) !== cur.id) {
    const h = Platform.settings().seasons.history.find(x => x.id === Number(season)); if (!h) throw E('not_found');
    return { type, season: h, rows: h.top.slice(0, limit).map(r => ({ rank: r.rank, id: r.id, name: r.name, value: r.sp })), archived: true };
  }
  let rows;
  if (type === 'coins' || type === 'level') rows = await store.topUsers(type === 'coins' ? 'coins' : 'xp', limit);
  else {
    const now = Date.now();
    const key = type === 'season' ? 'sp:' + cur.id
      : type === 'game' ? (period === 'week' ? `wins:gw:${game}:${weekKey(now)}` : period === 'month' ? `wins:gm:${game}:${monthKey(now)}` : 'wins:g:' + game)
      : period === 'week' ? 'wins:w:' + weekKey(now) : period === 'month' ? 'wins:m:' + monthKey(now) : period === 'season' ? 'wins:s:' + cur.id : 'wins';
    if (type === 'game' && !ENGINES[game]) throw E('bad_game');
    rows = await store.topCounters(key, limit);
  }
  const prof = await store.profilesOf(rows.map(r => r.id));
  rows = rows.filter(r => (prof[r.id]?.settings?.showOnLeaderboard ?? true) !== false).slice(0, limit);
  return { type, period, game, season: cur, rows: rows.map((r, i) => {
    const eq = prof[r.id]?.equipped ?? {}, fr0 = eq.frame ? itemById(eq.frame) : null, fr = fr0?.vipOnly && !vipActive(prof[r.id] ?? {}) ? null : fr0;
    return { rank: i + 1, id: r.id, name: r.name, avatar: r.avatar, value: type === 'level' ? levelOf(r.value).level : r.value, xp: type === 'level' ? r.value : undefined, frame: fr?.frame ?? null, vip: vipActive(prof[r.id] ?? {}) };
  }) };
}
export async function housekeeping() { await ensureSeason(); }
