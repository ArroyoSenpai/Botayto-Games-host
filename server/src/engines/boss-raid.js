// قتال الزعيم — تعاوني: الفريق كله ضد زعيم واحد. الزعيم يُعلن هجومه القادم مسبقاً، والفريق يخطط.
import { base, active, go } from './framework/social.js';
import { rand, pick } from './util.js';
const CHOOSE_S = 12, RESOLVE_S = 5, MAX_HP = 100;
const BOSSES = [
  { id: 'golem', icon: '🗿', name: { ar: 'غولم الرمال', en: 'Sand Golem' } },
  { id: 'kraken', icon: '🐙', name: { ar: 'كراكن الأعماق', en: 'Deep Kraken' } },
  { id: 'dragon', icon: '🐲', name: { ar: 'تنين العاصفة', en: 'Storm Dragon' } },
];
const DIFF = { easy: 0.8, normal: 1, hard: 1.3 };
// هجمات الزعيم: تُعلن قبل دور كامل
function telegraph(st) {
  const alive = st.players.filter(p => st.hp[p] > 0 && !st.left.includes(p));
  const r = rand(100);
  if (st.charged) return { kind: 'blast', dmg: Math.round(38 * st.mult) };                      // بعد الشحن: ضربة كبيرة للجميع
  if (r < 30) return { kind: 'slam', dmg: Math.round(14 * st.mult) };                            // للجميع
  if (r < 65 && alive.length) return { kind: 'focus', target: pick(alive), dmg: Math.round(42 * st.mult) }; // لاعب واحد
  if (r < 85) return { kind: 'charge', dmg: 0 };                                                 // يشحن للدور التالي
  return { kind: 'regen', heal: Math.round(st.bossMax * 0.06) };                                 // يستعيد صحة
}
function newTurn(st, now) {
  st.turn++; st.choices = {}; st.log = [];
  for (const p of st.players) { if (st.cd[p].heavy > 0) st.cd[p].heavy--; if (st.cd[p].heal > 0) st.cd[p].heal--; }
  go(st, 'choose', now, CHOOSE_S);
}
function finish(st, won, reason) { st.phase = 'finished'; st.deadline = null; st.won = won; st.reason = reason; }
function resolve(st, now) {
  const alive = () => st.players.filter(p => st.hp[p] > 0 && !st.left.includes(p));
  const log = [];
  const defend = new Set(), exposed = new Set();
  // 1) أفعال اللاعبين
  for (const p of alive()) {
    const c = st.choices[p] ?? { act: 'attack' };       // من لم يختر يهاجم تلقائياً
    if (c.act === 'attack') { const d = 18 + rand(15); st.bossHp -= d; st.dmg[p] += d; log.push({ p, act: 'attack', d }); }
    else if (c.act === 'heavy') { const d = 45 + rand(26); st.bossHp -= d; st.dmg[p] += d; st.cd[p].heavy = 3; exposed.add(p); log.push({ p, act: 'heavy', d }); }
    else if (c.act === 'defend') { defend.add(p); log.push({ p, act: 'defend' }); }
    else if (c.act === 'heal') {
      const t = c.target && st.hp[c.target] > 0 ? c.target : p;
      const h = Math.min(MAX_HP - st.hp[t], 30); st.hp[t] += h; st.healed[p] += h; st.cd[p].heal = 2; log.push({ p, act: 'heal', t, h });
    }
  }
  st.bossHp = Math.max(0, st.bossHp);
  if (st.bossHp === 0) { st.log = log; finish(st, true, 'boss_defeated'); return; }
  // 2) هجوم الزعيم المُعلن
  const a = st.next, hit = (p, dmg) => {
    let d = dmg; if (defend.has(p)) d = Math.round(d * 0.3); if (exposed.has(p)) d = Math.round(d * 1.5);
    st.hp[p] = Math.max(0, st.hp[p] - d); log.push({ boss: a.kind, t: p, d, down: st.hp[p] === 0 });
  };
  st.charged = false;
  if (a.kind === 'slam' || a.kind === 'blast') for (const p of alive()) hit(p, a.dmg);
  else if (a.kind === 'focus') { const t = alive().includes(a.target) ? a.target : alive()[0]; if (t) hit(t, a.dmg); }
  else if (a.kind === 'charge') { st.charged = true; log.push({ boss: 'charge' }); }
  else if (a.kind === 'regen') { st.bossHp = Math.min(st.bossMax, st.bossHp + a.heal); log.push({ boss: 'regen', h: a.heal }); }
  st.log = log;
  if (!alive().length) return finish(st, false, 'team_down');
  if (st.turn >= st.maxTurns) return finish(st, false, 'time_up');
  st.next = telegraph(st);
  go(st, 'resolve', now, RESOLVE_S);
}

export default {
  minPlayers: 1, maxPlayers: 8, rematch: 'host',
  options: { difficulty: { values: ['easy', 'normal', 'hard'], default: 'normal' } },
  init({ players, options, now, prev }) {
    const mult = DIFF[options.difficulty] ?? 1, boss = pick(BOSSES);
    const bossMax = Math.round((300 + 230 * players.length) * mult);
    const st = { ...base(players, options, prev), boss, mult, bossMax, bossHp: bossMax, turn: 0, maxTurns: 12, charged: false,
      hp: Object.fromEntries(players.map(p => [p, MAX_HP])), cd: Object.fromEntries(players.map(p => [p, { heavy: 0, heal: 0 }])),
      dmg: Object.fromEntries(players.map(p => [p, 0])), healed: Object.fromEntries(players.map(p => [p, 0])), choices: {}, log: [], won: null };
    st.next = telegraph(st);
    newTurn(st, now); return st;
  },
  action(st, userId, p, now) {
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    if (st.phase !== 'choose') return { error: 'not_now' };
    if (st.hp[userId] <= 0) return { error: 'dead' };
    if (p?.type !== 'act' || !['attack', 'heavy', 'defend', 'heal'].includes(p.act)) return { error: 'bad_choice' };
    if (p.act === 'heavy' && st.cd[userId].heavy > 0) return { error: 'cooldown' };
    if (p.act === 'heal' && st.cd[userId].heal > 0) return { error: 'cooldown' };
    if (p.act === 'heal' && p.target && (!st.players.includes(p.target) || st.hp[p.target] <= 0)) return { error: 'bad_target' };
    st.choices[userId] = { act: p.act, target: p.act === 'heal' ? p.target ?? userId : undefined };
    const alive = st.players.filter(x => st.hp[x] > 0 && !st.left.includes(x));
    if (alive.every(x => st.choices[x])) resolve(st, now);
    return { ok: true };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'choose') resolve(st, now); else if (st.phase === 'resolve') newTurn(st, now);
    return true;
  },
  playerLeft(st, userId) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    if (!active(st).filter(p => st.hp[p] > 0).length) finish(st, false, 'abandoned');
    return true;
  },
  view(st, userId) {
    return { phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, boss: st.boss, bossHp: st.bossHp, bossMax: st.bossMax, turn: st.turn, maxTurns: st.maxTurns,
      hp: st.hp, maxHp: MAX_HP, cd: st.cd, dmg: st.dmg, healed: st.healed, next: st.next, log: st.log, won: st.won, reason: st.reason, difficulty: st.options.difficulty ?? 'normal',
      chosen: Object.fromEntries(st.players.map(p => [p, !!st.choices[p]])), myChoice: userId ? st.choices[userId]?.act ?? null : null };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const pts = Object.fromEntries(st.players.map(p => [p, Math.round(st.dmg[p] / 20 + st.healed[p] / 15)]));
    const act = active(st);
    if (st.won) return { winners: act, losers: [], draw: false, reason: st.reason, points: pts };   // تعاوني: يفوز الفريق كله
    return { winners: [], losers: act, draw: false, reason: st.reason, points: pts };
  },
};
