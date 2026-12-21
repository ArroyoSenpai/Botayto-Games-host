// ذهب الأفعى — ذيل الأفعى يرتج بقوة، وأول ما يوقف (أقل من ثانية) لازم تخطف قطعة ذهب من بين لفّاتها.
// تخطف والذيل يتحرك (حتى لو بطّأ يخدعك) = الأفعى تعضك وتطلع من اللعبة.
// التوقيت كله على الخادم: الدورة مقسومة لمقاطع (رجّة / تبطيء خادع / وقوف) ونصحى بالضبط عند كل تغيير (wakeAt).
// الشاشات ما تعرف متى بيوقف الذيل إلا لحظة ما يوقف — ما فيه غش بمعرفة الوقت مسبقاً.
import { active } from './framework/social.js';
import { rand, secs } from './util.js';

const INTRO_S = 3;
// تأخر الشبكة: اللي ضغط والذيل واقف بشاشته يوصل ضغطه متأخر شوي — نسامحه هالمدة بعد ما يرجع الذيل يتحرك
const GRACE_MS = () => secs(0.25);

const between = (a, b) => a + rand(Math.max(1, b - a));
function makeCycle(st, now) {
  const segs = []; let t = now;
  const push = (kind, ms) => { t += ms; segs.push({ kind, until: t }); };
  push('shake', between(secs(1.2), secs(3.6)));
  // تبطيء خادع (الذيل يبطّئ بس ما يوقف): مرة أو مرتين أحياناً
  const fakes = rand(100) < 45 ? (rand(100) < 30 ? 2 : 1) : 0;
  for (let i = 0; i < fakes; i++) { push('slow', between(secs(0.35), secs(0.8))); push('shake', between(secs(0.6), secs(1.8))); }
  push('still', secs(st.options.stillMs / 1000));
  st.window++;
  st.cycle = { segs, start: now, n: st.window, shown: 0 };
  st.gotW = 0; st.seq++;
}
// ذهب هالوقفة: أقل من عدد الأحياء بواحد (سباق) — ويتحدث لو أحد انعض وسط الدورة
const pickLeft = (st) => Math.max(0, Math.min(st.gold, Math.max(1, alive(st).length - 1) - (st.gotW ?? 0)));
function segAt(st, now) {
  const c = st.cycle; if (!c) return null;
  for (let i = 0; i < c.segs.length; i++) if (now < c.segs[i].until) return { ...c.segs[i], i, from: i ? c.segs[i - 1].until : c.start };
  return null;
}
const alive = (st) => active(st).filter(p => !st.dead[p]);
function finish(st, reason = 'done') {
  st.phase = 'finished'; st.deadline = null; st.reason = reason; st.cycle = null; st.wake = null;
  const live = alive(st);
  if (live.length === 1 && st.players.length > 1) st.winners = live;   // آخر واحد سلِم من العضّة يفوز
  else {
    const pool = live.length ? live : active(st);
    const best = Math.max(0, ...pool.map(p => st.bag[p]));
    st.winners = pool.length ? pool.filter(p => st.bag[p] === best) : [];
  }
  for (const p of st.players) st.points[p] = st.bag[p] * 2 + (st.winners.includes(p) ? 6 : 0);
}
function checkEnd(st, now) {
  const live = alive(st);
  if (st.gold <= 0) { finish(st, 'gold_gone'); return true; }
  if (live.length <= (st.players.length > 1 ? 1 : 0)) { finish(st, live.length ? 'last_one' : 'all_bitten'); return true; }
  makeCycle(st, now); return false;
}

export default {
  minPlayers: 2, maxPlayers: 10, rematch: 'host',
  options: { stillMs: { values: [800, 600, 1000], default: 800 }, goldPer: { values: [5, 8, 3], default: 5 } },
  init({ players, options, now }) {
    const stillMs = [600, 800, 1000].includes(Number(options.stillMs)) ? Number(options.stillMs) : 800;
    const goldPer = [3, 5, 8].includes(Number(options.goldPer)) ? Number(options.goldPer) : 5;
    const st = {
      players: [...players], left: [], options: { stillMs, goldPer },
      gold: Math.max(8, players.length * goldPer), total: 0,
      bag: Object.fromEntries(players.map(p => [p, 0])), dead: {}, took: {}, bites: [], grabs: [],
      window: 0, cycle: null, gotW: 0, seq: 0,
      points: Object.fromEntries(players.map(p => [p, 0])), winners: [], reason: null, phase: 'intro', deadline: now + secs(INTRO_S), phaseMs: secs(INTRO_S),
    };
    st.total = st.gold;
    return st;
  },
  wakeAt(st) {
    if (st.phase === 'intro') return st.deadline;
    if (st.phase !== 'play' || !st.cycle) return null;
    const c = st.cycle;
    return c.shown === 'grace' ? c.segs.at(-1).until + GRACE_MS() + 1 : c.segs[c.shown].until;
  },
  action(st, userId, p, now) {
    if (p?.type !== 'grab') return { error: 'bad_action' };
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    if (st.dead[userId]) return { error: 'bitten' };
    if (st.phase === 'intro') return { error: 'wait' };
    if (st.phase !== 'play' || !st.cycle) return { error: 'wrong_phase' };
    const c = st.cycle, s = segAt(st, now), stillSeg = c.segs.at(-1), stillFrom = c.segs.at(-2)?.until ?? c.start;
    // ضغط بآخر الوقفة ووصل متأخر شوي (الشبكة) = نعتبره وقت الوقوف
    const inStill = (s?.kind === 'still') || (!s && now < stillSeg.until + GRACE_MS() && now >= stillFrom);
    if (!inStill) {
      st.dead[userId] = now;
      st.bites.push({ seq: ++st.seq, u: userId, at: now, kind: s?.kind ?? 'shake' });
      if (alive(st).length <= 1 && st.players.length > 1) finish(st, 'last_one');
      return { ok: true, bitten: true, note: 'bitten' };
    }
    if (st.took[userId] === c.n) return { error: 'already_took' };
    st.took[userId] = c.n;
    const ms = now - stillFrom;
    if (pickLeft(st) <= 0 || st.gold <= 0) { st.grabs.push({ seq: ++st.seq, u: userId, ms, got: false, w: c.n }); return { ok: true, got: false, note: 'too_slow' }; }
    st.gotW++; st.gold--; st.bag[userId]++;
    st.grabs.push({ seq: ++st.seq, u: userId, ms, got: true, w: c.n });
    if (st.grabs.length > 30) st.grabs.splice(0, st.grabs.length - 30);
    return { ok: true, got: true, ms };
  },
  tick(st, now) {
    if (st.phase === 'intro') { if (now >= st.deadline) { st.phase = 'play'; st.deadline = null; makeCycle(st, now); return true; } return false; }
    if (st.phase !== 'play' || !st.cycle) return false;
    const s = segAt(st, now);
    if (!s) {
      // الذيل رجع يتحرك على الشاشات، بس نخلي فرصة للضغطات اللي انضغطت وهو واقف وتأخرت بالشبكة
      if (now < st.cycle.segs.at(-1).until + GRACE_MS()) { if (st.cycle.shown !== 'grace') { st.cycle.shown = 'grace'; return true; } return false; }
      checkEnd(st, now); return true;
    }
    if (s.i === st.cycle.shown) return false;
    st.cycle.shown = s.i; return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished') return;
    if (!st.left.includes(userId)) st.left.push(userId);
    if (alive(st).length <= (st.players.length > 1 ? 1 : 0)) { finish(st, 'last_one'); return true; }
    return false;
  },
  view(st) {
    const c = st.phase === 'play' ? st.cycle : null, cur = c ? (c.shown === 'grace' ? { kind: 'shake' } : c.segs[c.shown]) : null;
    // الحالة الحالية بس (بدون المقاطع الجاية — ما نكشف متى بيوقف)
    const tail = st.phase === 'intro' ? 'shake' : cur ? cur.kind : 'still';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left,
      tail, tailSince: !cur ? null : c.shown === 'grace' ? c.segs.at(-1).until : c.shown ? c.segs[c.shown - 1].until : c.start, window: st.window, gold: st.gold, total: st.total, pickLeft: pickLeft(st),
      bag: st.bag, dead: st.dead, took: Object.fromEntries(Object.entries(st.took).filter(([, n]) => n === st.window)),
      bites: st.bites.slice(-10), grabs: st.grabs.slice(-12), stillMs: st.options.stillMs,
      winners: st.winners, points: st.points, reason: st.reason,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: st.players.filter(p => !st.winners.includes(p) && !st.left.includes(p)), draw: false, reason: st.reason, points: st.points };
  },
};
