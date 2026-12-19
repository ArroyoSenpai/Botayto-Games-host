// حالة المنصة التي تتحكم بها لوحة الإدارة: الإعدادات، الألعاب، الاقتصاد، الصيانة، الفعاليات.
// تُخزَّن في قاعدة البيانات وتُحفظ نسخة في الذاكرة للقراءة السريعة أثناء اللعب.
import { store, REWARD } from './store.js';
import { GACHA_DEFAULTS, ECON_DEFAULTS } from './economy/gacha.js';
import { PROG_DEFAULTS, SHOP_DEFAULTS } from './progression/defaults.js';
import { setCustomItems } from './economy/items.js';

const w = (ar, en) => ({ ar, en });
export const DEFAULTS = {
  platform: { name: 'Botayto Games', logo: null, colors: { brand: '#7c3aed', brand2: '#ec4899' }, defaultLang: 'ar', langs: ['ar', 'en'] },
  economy: { ...REWARD, daily: { base: 25, streakBonus: 10, maxStreak: 7 }, suspiciousThreshold: 2000 },
  gacha: { ...GACHA_DEFAULTS },
  progression: structuredClone(PROG_DEFAULTS),
  shop: { offers: SHOP_DEFAULTS },
  items: { list: [] },
  codes: { list: [] },
  seasons: { current: null, history: [] },
  market: { ...ECON_DEFAULTS },
  games: {}, // { [gameId]: { enabled, maintenance, minPlayers, maxPlayers } }
  solo: {},  // SOLO GAMES: { games: { [id]: { enabled, order, coins, xp, par, difficulty } }, caps, daily } — القيم الافتراضية في solo/service.js
  maintenance: { enabled: false, message: w('المنصة تحت الصيانة، نعود قريباً', 'The platform is under maintenance, back soon') },
  notifications: { announceEvents: true, rewardToasts: true },
  discord: { inviteUrl: '', supportUrl: '' },
};

// العروض الافتراضية قبل إضافة defaultsSeen (كانت معروفة للمسؤول إذا حفظ المتجر)
const LEGACY_DEFAULT_OFFERS = ['s-box-basic', 's-box-rare', 's-box-frame', 's-frame-neon', 's-frame-mint', 's-frame-sunset', 's-frame-ice', 's-frame-fire', 's-frame-galaxy', 's-frame-gold', 's-frame-vip', 's-neon-ninja', 's-moon-fox', 's-void-samurai'];
export const defaultOfferIds = () => SHOP_DEFAULTS.map(o => o.id);
let cache = structuredClone(DEFAULTS);
let events = [];

export async function loadPlatform() {
  const s = await store.getSettings();
  cache = structuredClone(DEFAULTS);
  for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) cache[k] = typeof DEFAULTS[k] === 'object' && !Array.isArray(DEFAULTS[k]) ? { ...DEFAULTS[k], ...s[k] } : s[k];
  if (s.shop?.offers) {                                     // عروض افتراضية جديدة بعد تحديث → تُضاف لمتجر محفوظ قديم
    const seen = new Set(s.shop.defaultsSeen ?? LEGACY_DEFAULT_OFFERS), have = new Set(cache.shop.offers.map(o => o.id));
    cache.shop = { ...cache.shop, offers: [...cache.shop.offers, ...SHOP_DEFAULTS.filter(o => !seen.has(o.id) && !have.has(o.id))] };
  }
  if (cache.platform.name === 'GAMES STREAMER') cache.platform.name = DEFAULTS.platform.name; // الاسم القديم المحفوظ من قبل ← الاسم الجديد
  events = await store.listEvents();
  setCustomItems(cache.items.list);
}
export const settings = () => cache;
export async function saveSection(section, value) { await store.setSetting(section, value); await loadPlatform(); }
export async function reloadEvents() { events = await store.listEvents(); }

// ---------- الألعاب ----------
export function gameGate(gameId) {
  if (cache.maintenance.enabled) return 'maintenance';
  const g = cache.games[gameId];
  if (g?.enabled === false) return 'game_disabled';
  if (g?.maintenance) return 'game_maintenance';
  return null;
}
/** حدود اللاعبين: الإدارة تضيّق فقط ضمن حدود المحرّك (لا يمكن كسر قواعد اللعبة) */
export function playerLimits(gameId, engine) {
  const g = cache.games[gameId] ?? {};
  const min = Math.max(engine.minPlayers, Math.min(engine.maxPlayers, Number(g.minPlayers) || engine.minPlayers));
  const max = Math.min(engine.maxPlayers, Math.max(min, Number(g.maxPlayers) || engine.maxPlayers));
  return { min, max };
}

// ---------- الفعاليات ----------
const isActive = (e, now) => e.active !== false && Date.parse(e.startsAt) <= now && now <= Date.parse(e.endsAt);
export const activeEvents = (now = Date.now()) => events.filter(e => isActive(e, now));
export function multiplierFor(gameId, now = Date.now()) {
  return Math.max(1, ...activeEvents(now).filter(e => !e.gameId || e.gameId === gameId).map(e => Number(e.multiplier) || 1));
}
export function periodKey(type, now = Date.now()) {
  const d = new Date(now);
  if (type === 'daily') return d.toISOString().slice(0, 10);
  if (type === 'weekly') { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return `${t.getUTCFullYear()}-W${Math.ceil(((t - y) / 86400000 + 1) / 7)}`; }
  return 'all';
}

/** بعد كل مباراة: تحديث التحديات وصرف مكافأة الإكمال مرة واحدة. يعيد قائمة الإنجازات للإشعار. */
export async function onMatch({ gameId, players, winners = [] }, now = Date.now()) {
  const done = [];
  for (const e of activeEvents(now)) {
    if (!e.goal || (e.gameId && e.gameId !== gameId)) continue;
    const period = periodKey(e.type, now);
    for (const p of players) {
      if (e.entryFee > 0 && !(await store.hasClaim('eventjoin', `${e.id}:${p}`))) continue;   // مسابقة برسوم: للمشتركين فقط
      const n = e.goal.kind === 'wins' ? (winners.includes(p) ? 1 : 0) : 1;
      if (!n) continue;
      const r = await store.bumpProgress(p, e.id, period, n, Number(e.goal.count) || 1);
      if (r.justCompleted && Number(e.reward) > 0) {
        await store.grant(p, Number(e.reward), 'challenge', `${e.id}:${period}`).catch(() => {});
        done.push({ userId: p, event: e, reward: Number(e.reward) });
      }
    }
  }
  return done;
}

// ---------- المكافأة اليومية ----------
export function dailyReward(streak) {
  const d = cache.economy.daily ?? DEFAULTS.economy.daily;
  return Math.max(0, Math.round(d.base + d.streakBonus * (Math.min(streak, d.maxStreak) - 1)));
}

/** ما يُرسل للاعبين (عام وآمن) */
export function publicPlatform() {
  return { ...cache.platform, maintenance: cache.maintenance, discord: cache.discord,
    games: Object.fromEntries(Object.entries(cache.games).map(([id, g]) => [id, { enabled: g.enabled !== false, maintenance: !!g.maintenance }])) };
}
