// SOLO GAMES — الخادم هو المرجع:
// 1) start: يصدر جلسة لعب بمعرّف وبذرة عشوائية (للاستخدام مرة واحدة)
// 2) finish: يستلم سجل المدخلات فقط، يعيد تشغيل اللعبة كاملة بنفس البذرة ويحسب النتيجة بنفسه
// 3) المكافآت (XP/عملات) والإحصائيات ولوحات الترتيب والتحديات اليومية تُسجل عبر أنظمة المنصة الحالية (counters/claims/ledger)
import crypto from 'node:crypto';
import { SOLO, SOLO_CATS, SOLO_PAR, replay } from '../../../shared/solo/index.js';
import { store } from '../store.js';
import * as Platform from '../platform.js';
import { dayKey, weekKey, monthKey, settle, ensureSeason } from '../progression/service.js';
import { itemById } from '../economy/items.js';

const E = (code) => Object.assign(new Error(code), { code });
export { SOLO_PAR };
export const SOLO_DEFAULTS = { games: {}, caps: { coinsPerDay: 300, xpPerDay: 600, coinsPerRun: 40, xpPerRun: 80 }, daily: { enabled: true, count: 3, coins: 40, xp: 50, allBonusCoins: 60, allBonusBox: 'box-rare', custom: [] } };
const cfg = () => ({ ...SOLO_DEFAULTS, ...(Platform.settings().solo ?? {}), caps: { ...SOLO_DEFAULTS.caps, ...(Platform.settings().solo?.caps ?? {}) }, daily: { ...SOLO_DEFAULTS.daily, ...(Platform.settings().solo?.daily ?? {}) } });
export function gameCfg(id) {
  const c = cfg().games[id] ?? {}, m = SOLO[id].meta;
  return { enabled: c.enabled !== false, order: Number.isInteger(c.order) ? c.order : (Object.keys(SOLO).indexOf(id) + 1) * 10, difficulty: m.diffs.includes(c.difficulty) ? c.difficulty : 'normal',
    coins: Number.isFinite(c.coins) ? c.coins : 20, xp: Number.isFinite(c.xp) ? c.xp : 40, par: Number.isFinite(c.par) && c.par > 0 ? c.par : SOLO_PAR[id] ?? 100 };
}
export const soloIds = () => Object.keys(SOLO);
const guestBlocked = (user) => user.guest && process.env.ECON_ALLOW_GUEST !== 'true';

// ---------- الجلسات (في الذاكرة، مدة 3 ساعات، 4 مفتوحة كحد أقصى لكل لاعب) ----------
const runs = new Map();
const RUN_TTL = 3 * 3600e3;
setInterval(() => { const now = Date.now(); for (const [k, r] of runs) if (now - r.at > RUN_TTL) runs.delete(k); }, 600e3).unref();
export function start(user, gameId, diff) {
  const g = SOLO[gameId]; if (!g) throw E('bad_game');
  const gc = gameCfg(gameId); if (!gc.enabled) throw E('game_disabled');
  const difficulty = g.meta.diffs.includes(diff) ? diff : gc.difficulty;
  const mine = [...runs.values()].filter(r => r.user === user.id).sort((a, b) => a.at - b.at);
  while (mine.length >= 4) runs.delete(mine.shift().id);
  const id = crypto.randomBytes(16).toString('base64url'), seed = crypto.randomInt(1, 2 ** 31);
  runs.set(id, { id, user: user.id, game: gameId, diff: difficulty, seed, at: Date.now() });
  return { runId: id, seed, difficulty };
}

/** يتحقق من السجل ويحسب النتيجة ويسجلها ويمنح المكافآت (مرة واحدة لكل جلسة) */
export async function finish(user, runId, log, now = Date.now()) {
  const run = runs.get(String(runId ?? ''));
  if (!run || run.user !== user.id) throw E('bad_run');
  runs.delete(run.id);                                    // جلسة واحدة = إرسال واحد (منع إعادة الإرسال)
  const g = SOLO[run.game], elapsed = now - run.at;
  const size = JSON.stringify(log ?? null).length; if (size > 400_000) throw E('log_too_big');
  const r = replay(run.game, run.seed, run.diff, log);
  if (r.error) throw E(r.error);
  // لا يمكن اللعب أسرع من الوقت الحقيقي
  if (g.meta.kind === 'realtime' && (r.steps / 60) * 1000 > elapsed + 3000) throw E('too_fast');
  if (g.meta.kind === 'turn' && r.steps > elapsed / 60 + 25) throw E('too_fast');
  const st = r.st;
  const score = Math.max(0, Math.floor(g.finalScore ? g.finalScore(st, elapsed) : st.score));
  const levels = Math.max(0, Math.floor(st.levels ?? 0));
  const base = { score, levels, game: run.game, difficulty: run.diff, over: !!st.over };
  if (guestBlocked(user) || !(await store.getUser(user.id))) return { ...base, recorded: false, reason: 'guest' };
  if (r.steps < (g.meta.kind === 'realtime' ? 30 : 1)) return { ...base, recorded: false, reason: 'too_short' };

  const gc = gameCfg(run.game), caps = cfg().caps, day = dayKey(now), wk = weekKey(now), mo = monthKey(now);
  const ratio = Math.min(2, score / gc.par);
  let coins = Math.min(caps.coinsPerRun, Math.round(gc.coins * ratio)), xp = Math.min(caps.xpPerRun, 5 + Math.round(gc.xp * ratio));
  const season = await ensureSeason(now);
  const out = await store.txn(async (op) => {
    if (!(await op.once('solo', run.id, user.id))) throw E('already_claimed');
    await op.lockKey('solo:' + user.id);
    const cur = (k) => store.counterOf(user.id, k);
    const setMax = async (k, v) => { const c = await cur(k); if (v > c) { await op.counter(user.id, k, v - c); return true; } return false; };
    const setVal = async (k, v) => { const c = await cur(k); if (v !== c) await op.counter(user.id, k, v - c); };
    const prevBest = await cur('solo:best:g:' + run.game);
    // حد يومي للمكافآت
    const coinsToday = await cur('solo:coins:d:' + day), xpToday = await cur('solo:xp:d:' + day);
    coins = Math.max(0, Math.min(coins, caps.coinsPerDay - coinsToday)); xp = Math.max(0, Math.min(xp, caps.xpPerDay - xpToday));
    if (coins) { await op.coins(user.id, coins, 'solo', `${run.game}:${run.id}`); await op.counter(user.id, 'solo:coins:d:' + day, coins); }
    if (xp) { await op.xp(user.id, xp); await op.counter(user.id, 'solo:xp:d:' + day, xp); }
    for (const k of ['solo:plays', 'solo:plays:g:' + run.game, `solo:d:${day}:plays:${run.game}`]) await op.counter(user.id, k, 1);
    if (levels) for (const k of ['solo:levels:g:' + run.game, `solo:d:${day}:levels:${run.game}`]) await op.counter(user.id, k, levels);
    if (score) await op.counter(user.id, 'solo:total:g:' + run.game, score);
    const newBest = await setMax('solo:best:g:' + run.game, score);
    await setMax(`solo:best:gw:${run.game}:${wk}`, score); await setMax(`solo:best:gm:${run.game}:${mo}`, score); await setMax(`solo:d:${day}:best:${run.game}`, score);
    await setVal('solo:last:g:' + run.game, score);
    await op.counter(user.id, 'sp:' + season.id, 4);       // نقاط موسم بسيطة لكل جولة فردية
    return { newBest, prevBest, coins, xp };
  });
  const daily = await checkDaily(user.id, now);
  await settle(user.id);
  return { ...base, recorded: true, best: Math.max(out.prevBest, score), newBest: out.newBest, rewards: { coins: out.coins, xp: out.xp }, daily };
}

// ---------- التحديات اليومية ----------
const seeded = (s) => crypto.createHash('sha256').update(s).digest().readUInt32BE(0);
export function dailyFor(userId, now = Date.now()) {
  const d = cfg().daily, day = dayKey(now);
  if (!d.enabled) return [];
  const enabled = soloIds().filter(id => gameCfg(id).enabled);
  if (Array.isArray(d.custom) && d.custom.length) return d.custom.filter(c => enabled.includes(c.game)).slice(0, 5).map((c, i) => ({ id: `c${i}-${c.type}-${c.game}`, type: c.type, game: c.game, target: c.target, day }));
  if (!enabled.length) return [];
  const out = []; let h = seeded(`${userId}:${day}:solo`);
  const pool = [...enabled];
  while (out.length < Math.min(d.count, pool.length + out.length) && pool.length) {
    const game = pool.splice(h % pool.length, 1)[0]; h = Math.floor(h / 5) + 17;
    const types = ['plays', 'score', ...(SOLO[game].meta.levels || ['solo-water', 'solo-tetris', 'solo-blocks', 'solo-candy', 'solo-helix', 'solo-bricks', 'solo-dash'].includes(game) ? ['levels'] : [])];
    const type = types[h % types.length]; h = Math.floor(h / 3) + 7;
    const par = gameCfg(game).par;
    const target = type === 'plays' ? 2 : type === 'score' ? Math.max(1, Math.round(par * 0.6)) : 2;
    out.push({ id: `${type}-${game}`, type, game, target, day });
  }
  return out;
}
async function progressOf(userId, ch) { return store.counterOf(userId, `solo:d:${ch.day}:${ch.type === 'plays' ? 'plays' : ch.type === 'score' ? 'best' : 'levels'}:${ch.game}`); }
export async function dailyView(userId, now = Date.now()) {
  const list = dailyFor(userId, now);
  return Promise.all(list.map(async c => ({ ...c, progress: Math.min(c.target, await progressOf(userId, c)), done: await store.hasClaim('solo-daily', `${userId}:${c.day}:${c.id}`) })));
}
async function checkDaily(userId, now) {
  const d = cfg().daily, list = await dailyView(userId, now), got = [];
  const due = list.filter(c => !c.done && c.progress >= c.target);
  if (!due.length) return got;
  await store.txn(async (op) => {
    for (const c of due) {
      if (!(await op.once('solo-daily', `${userId}:${c.day}:${c.id}`, userId))) continue;
      if (d.coins) await op.coins(userId, d.coins, 'solo_daily', c.id);
      if (d.xp) await op.xp(userId, d.xp);
      got.push({ id: c.id, coins: d.coins, xp: d.xp });
    }
    const all = list.every(c => c.done || due.includes(c));
    if (all && list.length && (await op.once('solo-daily-all', `${userId}:${list[0].day}`, userId))) {
      if (d.allBonusCoins) await op.coins(userId, d.allBonusCoins, 'solo_daily_all', list[0].day);
      let item = null; if (d.allBonusBox && itemById(d.allBonusBox)) item = (await op.give(userId, d.allBonusBox, 'solo_daily')).itemId;
      await op.counter(userId, 'solo:dailyAll', 1);
      got.push({ id: 'all', coins: d.allBonusCoins, item });
    }
  });
  return got;
}

// ---------- العرض ----------
export async function hub(user, now = Date.now()) {
  const counters = await store.countersOf(user.id);
  const plays = await allPlays();
  const games = soloIds().map(id => ({ id, ...SOLO[id].meta, cfg: gameCfg(id), popularity: plays[id] ?? 0,
    my: { best: counters['solo:best:g:' + id] ?? 0, plays: counters['solo:plays:g:' + id] ?? 0, last: counters['solo:last:g:' + id] ?? 0, levels: counters['solo:levels:g:' + id] ?? 0 } }))
    .filter(g => g.cfg.enabled).sort((a, b) => a.cfg.order - b.cfg.order);
  return { cats: SOLO_CATS, games, daily: await dailyView(user.id, now), caps: { ...cfg().caps, coinsToday: counters['solo:coins:d:' + dayKey(now)] ?? 0, xpToday: counters['solo:xp:d:' + dayKey(now)] ?? 0 } };
}
let playsCache = { at: 0, v: {} };
async function allPlays(fresh = false) {
  if (!fresh && Date.now() - playsCache.at < 30e3) return playsCache.v;
  const v = {}; for (const id of soloIds()) v[id] = (await store.topCounters('solo:plays:g:' + id, 1000)).reduce((a, r) => a + r.value, 0);
  playsCache = { at: Date.now(), v }; return v;
}
export async function leaderboard(gameId, period = 'week', limit = 20, now = Date.now()) {
  if (!SOLO[gameId]) throw E('bad_game');
  const key = period === 'week' ? `solo:best:gw:${gameId}:${weekKey(now)}` : period === 'month' ? `solo:best:gm:${gameId}:${monthKey(now)}` : 'solo:best:g:' + gameId;
  const rows = await store.topCounters(key, limit * 2);
  const prof = await store.profilesOf(rows.map(r => r.id));
  return { game: gameId, period, rows: rows.filter(r => (prof[r.id]?.settings?.showOnLeaderboard ?? true) !== false).slice(0, limit).map((r, i) => ({ rank: i + 1, id: r.id, name: r.name, avatar: r.avatar, value: r.value })) };
}
export async function profileStats(userId) {
  const c = await store.countersOf(userId);
  return { plays: c['solo:plays'] ?? 0, games: soloIds().map(id => ({ id, name: SOLO[id].meta.name, best: c['solo:best:g:' + id] ?? 0, plays: c['solo:plays:g:' + id] ?? 0, levels: c['solo:levels:g:' + id] ?? 0, last: c['solo:last:g:' + id] ?? 0 })).filter(g => g.plays) };
}

// ---------- الإدارة ----------
export async function adminView(now = Date.now()) {
  const plays = await allPlays(true);
  const games = await Promise.all(soloIds().map(async id => ({ id, meta: SOLO[id].meta, cfg: gameCfg(id), plays: plays[id] ?? 0,
    players: (await store.topCounters('solo:plays:g:' + id, 1000)).length, top: (await leaderboard(id, 'week', 5, now)).rows })));
  const c = cfg();
  return { games: games.sort((a, b) => a.cfg.order - b.cfg.order), caps: c.caps, daily: c.daily, par: SOLO_PAR, popular: [...games].sort((a, b) => b.plays - a.plays).slice(0, 5).map(g => ({ id: g.id, plays: g.plays })) };
}
export async function setGame(id, b) {
  if (!SOLO[id]) throw E('not_found');
  const m = SOLO[id].meta, num = (v, lo, hi) => (v == null || v === '' ? undefined : Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : NaN);
  const next = { enabled: b.enabled !== false, order: num(b.order, 0, 999), coins: num(b.coins, 0, 500), xp: num(b.xp, 0, 1000), par: num(b.par, 1, 1e7), difficulty: m.diffs.includes(b.difficulty) ? b.difficulty : undefined };
  if ([next.order, next.coins, next.xp, next.par].some(Number.isNaN)) throw E('bad_value');
  if (next.order != null) next.order = Math.round(next.order);
  const s = cfg(); const games = { ...s.games, [id]: Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) };
  await Platform.saveSection('solo', { ...(Platform.settings().solo ?? {}), games });
  return gameCfg(id);
}
export async function setRules(b) {
  const cur = cfg(), n = (v, d, hi) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= hi ? Number(v) : d);
  const caps = { coinsPerDay: n(b.caps?.coinsPerDay, cur.caps.coinsPerDay, 1e5), xpPerDay: n(b.caps?.xpPerDay, cur.caps.xpPerDay, 1e5), coinsPerRun: n(b.caps?.coinsPerRun, cur.caps.coinsPerRun, 1e4), xpPerRun: n(b.caps?.xpPerRun, cur.caps.xpPerRun, 1e4) };
  const dd = b.daily ?? {};
  const custom = Array.isArray(dd.custom) ? dd.custom.filter(c => SOLO[c?.game] && ['plays', 'score', 'levels'].includes(c?.type) && Number.isInteger(Number(c.target)) && Number(c.target) > 0).slice(0, 5).map(c => ({ type: c.type, game: c.game, target: Number(c.target) })) : cur.daily.custom;
  const daily = { enabled: dd.enabled == null ? cur.daily.enabled : !!dd.enabled, count: Math.round(n(dd.count, cur.daily.count, 5)), coins: n(dd.coins, cur.daily.coins, 1e4), xp: n(dd.xp, cur.daily.xp, 1e4), allBonusCoins: n(dd.allBonusCoins, cur.daily.allBonusCoins, 1e4), allBonusBox: dd.allBonusBox === '' ? '' : itemById(dd.allBonusBox) ? dd.allBonusBox : cur.daily.allBonusBox, custom };
  await Platform.saveSection('solo', { ...(Platform.settings().solo ?? {}), caps, daily });
  return { caps, daily };
}
/** حذف رقم لاعب من لوحات لعبة (مثلاً بعد ثبوت غش) — يصفّر عدادات أفضل نتيجة فقط */
export async function removeRecord(gameId, userId, now = Date.now()) {
  if (!SOLO[gameId]) throw E('not_found');
  const keys = ['solo:best:g:' + gameId, `solo:best:gw:${gameId}:${weekKey(now)}`, `solo:best:gm:${gameId}:${monthKey(now)}`];
  await store.txn(async (op) => { for (const k of keys) { const v = await store.counterOf(userId, k); if (v) await op.counter(userId, k, -v); } });
  return { ok: true };
}
