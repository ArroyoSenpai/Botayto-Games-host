// برج التوازن — 54 قطعة خشب، 18 طابق (3 قطع بكل طابق، كل طابق بعكس اللي تحته).
// بدورك: (تجسّ القطع لو تبي تعرف الرخوة) ← تختار قطعة ← تسحبها بهدوء (لعبة ثبات اليد) ← تحطها فوق البرج.
// أول واحد يطيّح البرج يخسر، واللي قبله يفوز.
// الخادم هو اللي يحكم: بنية البرج (طابق باقي فيه قطعة طرف وحدة = يطيح)، ثقل الطوابق فوق القطعة، ميلان البرج من الوضع السيئ،
// وصلابة كل قطعة (مخفية — الجسّ يكشفها). مهارة السحب والوضع تجي من الشاشة وتأثر على الخطر بس.
import { rand, secs } from './util.js';

const LEVELS = 18, INTRO_S = 3, FALL_S = 4, PLACE_S = 15, MAX_POKES = 3;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r01 = () => rand(10_000) / 10_000;

// تحديات (اختياري) — من عندنا
const DARES = [
  'قل نكتة خلال 10 ثواني 😂', 'قلّد صوت حيوان والباقين يخمنون', 'اذكر 3 دول تبدأ بحرف الميم بسرعة', 'تكلم بلهجة ثانية لين يجي دورك',
  'غنّ مقطع من أغنية (بدون ما تقول اسمها)', 'امدح اللاعب اللي على يمينك بثلاث صفات', 'اذكر أكلة ما تحبها وليش', 'وش أغرب حلم حلمت فيه؟',
  'لو تقدر تسافر لأي مكان الحين، وين؟', 'قل كلمة بالمقلوب: «برتقال»', 'عدّ من 20 لين 1 بسرعة', 'وش أول لعبة لعبتها بحياتك؟',
  'سوّ وجه مضحك والكل يصوّت', 'اذكر 5 ألوان بالإنجليزي بثانيتين', 'من أكثر واحد بيننا يضحّك؟', 'قل بيت شعر أو حكمة تحبها',
  'تخيّل إنك مذيع: أعلن عن دور اللي بعدك', 'وش القدرة الخارقة اللي تبيها؟', 'اذكر شي تعلمته هالأسبوع', 'قلّد ضحكة واحد من اللاعبين',
  'لو كنت أكلة، وش بتكون؟', 'قل «طاح البرج» 5 مرات بسرعة', 'اختار لاعب يسوي تحدي بدالك 😈', 'أنت محمي! ما عليك تحدي هالمرة ✨',
  'وش أكثر إيموجي تستخدمه؟', 'اذكر 3 أشياء بغرفتك الحين', 'قل رقم من 1 لـ 10 والكل يخمن', 'وش أسوأ هدية جاتك؟',
  'تكلم بدون حرف الألف لين دورك الجاي', 'اذكر لاعب كرة / نجم تحبه وليش', 'لو صار عندك مليون، وش أول شي تشتريه؟', 'صفّق 3 مرات وقل «أنا البطل»',
];

function build() {
  const blocks = {}, levels = [];
  let n = 0;
  for (let l = 0; l < LEVELS; l++) {
    const row = [];
    for (let s = 0; s < 3; s++) {
      const id = 'b' + (n++);
      // صلابة مخفية: 30% رخوة، 40% وسط، 30% ماسكة
      const k = rand(10), tight = k < 3 ? 0.08 + r01() * 0.22 : k < 7 ? 0.35 + r01() * 0.3 : 0.7 + r01() * 0.25;
      blocks[id] = { tight: Math.round(tight * 100) / 100, hue: rand(5) };
      row.push(id);
    }
    levels.push(row);
  }
  return { blocks, levels };
}
const full = (row) => row.every(Boolean);
const where = (st, id) => { for (let l = 0; l < st.levels.length; l++) { const s = st.levels[l].indexOf(id); if (s >= 0) return [l, s]; } return null; };
// الطوابق المحمية: الطابق العلوي (لو ناقص) + آخر طابق مكتمل تحته
function lockedFrom(st) {
  const L = st.levels.length; if (!L) return 0;
  return full(st.levels[L - 1]) ? L - 1 : L - 2;
}
export function removable(st, id) {
  const w = where(st, id); if (!w) return false;
  return w[0] < lockedFrom(st);
}
// خطر البنية بعد ما تشيل القطعة من طابقها
function structural(row, slot) {
  const left = row.map((b, i) => (i === slot ? null : b));
  const has = left.map(Boolean), n = has.filter(Boolean).length;
  if (n === 0) return 1;                      // طابق فاضي = يطيح
  if (n === 1) return has[1] ? 0.03 : 0.85;   // وحدة بالنص تشيل، طرف وحدة = غالباً يطيح
  if (!has[1]) return 0.02;                   // الطرفين بدون الوسط: ثابت
  return 0.05;                                // وسط + طرف: يميل شوي
}
export function riskOf(st, id, steady = 1) {
  const [l, s] = where(st, id);
  const above = st.levels.length - 1 - l, load = above / Math.max(1, st.levels.length - 1);
  const b = st.blocks[id];
  const weak = st.levels.filter(r => r.filter(Boolean).length === 1).length;   // طوابق صارت على قطعة وحدة
  const p = structural(st.levels[l], s) + 0.015 + load * 0.03 + Math.max(0, st.levels.length - LEVELS) * 0.004
    + b.tight * 0.3 * (1 - steady) + (1 - steady) * 0.35 + b.tight * 0.04 + st.wobble * 0.35 + weak * 0.006;
  return clamp(p, 0, 0.97);
}
const alive = (st) => st.order.filter(p => !st.left.includes(p));
const cur = (st) => st.order[st.turn % st.order.length];

function startTurn(st, now) {
  let guard = 0;
  while (st.left.includes(cur(st)) && guard++ < 20) st.turn++;
  st.phase = 'turn'; st.sel = null; st.held = null; st.pokesLeft = MAX_POKES; st.live = null; st.dare = null;
  st.deadline = now + secs(st.options.turnS); st.phaseMs = secs(st.options.turnS);
  if (!Object.keys(st.blocks).some(id => removable(st, id))) finish(st, null, 'stuck');
}
function collapse(st, by, now, why) {
  st.fall = { seq: ++st.seq, by, why, seed: rand(1e9), at: now };
  st.loser = by; st.phase = 'fallen'; st.deadline = now + secs(FALL_S); st.phaseMs = secs(FALL_S); st.live = null;
}
function finish(st, loser, reason) {
  st.phase = 'finished'; st.deadline = null; st.reason = reason;
  const a = alive(st);
  if (!loser) { st.winners = []; return; }
  // اللاعب اللي قبله هو الفائز
  const i = st.order.indexOf(loser);
  let w = null;
  for (let k = 1; k < st.order.length; k++) { const p = st.order[(i - k + st.order.length) % st.order.length]; if (!st.left.includes(p) && p !== loser) { w = p; break; } }
  st.winners = w ? [w] : a.filter(p => p !== loser);
  for (const p of st.players) st.points[p] = (st.winners.includes(p) ? 10 : p === loser ? 0 : 4) + (st.moves[p] ?? 0);
}

export default {
  minPlayers: 2, maxPlayers: 8, rematch: 'host',
  options: { turnS: { values: [40, 20, 10], default: 40 }, dares: { values: [false, true], default: false } },
  init({ players, options, now }) {
    const turnS = [10, 20, 40].includes(Number(options.turnS)) ? Number(options.turnS) : 40;
    const { blocks, levels } = build();
    return {
      players: [...players], order: [...players].sort(() => r01() - 0.5), left: [], options: { turnS, dares: options.dares === true || options.dares === 'true' },
      blocks, levels, turn: 0, phase: 'intro', deadline: now + secs(INTRO_S), phaseMs: secs(INTRO_S),
      sel: null, held: null, pokes: {}, pokesLeft: MAX_POKES, live: null, wobble: 0, moves: {}, lastMove: null, lastPoke: null, fall: null, dare: null,
      loser: null, winners: [], points: Object.fromEntries(players.map(p => [p, 0])), reason: null, seq: 0, liveAt: 0,
    };
  },
  action(st, userId, p, now) {
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    const mine = cur(st) === userId;
    const t = p?.type;
    if (st.phase === 'turn' && mine) {
      if (t === 'select') { if (p.block !== null && !removable(st, p.block)) return { error: 'locked_block' }; st.sel = p.block ?? null; st.live = null; return { ok: true }; }
      if (t === 'poke') {
        if (!removable(st, p.block)) return { error: 'locked_block' };
        if (st.pokesLeft <= 0) return { error: 'no_pokes' };
        st.pokesLeft--; const tg = st.blocks[p.block].tight;
        st.pokes[p.block] = tg < 0.33 ? 0 : tg < 0.66 ? 1 : 2;
        st.lastPoke = { seq: ++st.seq, block: p.block, k: st.pokes[p.block] };
        return { ok: true, k: st.pokes[p.block] };
      }
      if (t === 'live') {   // تقدم السحب (للمتفرجين) — مخفف
        if (now - st.liveAt < 90 || !removable(st, p.block)) return { ok: true, quiet: true };
        st.liveAt = now; st.sel = p.block;
        st.live = { block: p.block, p: clamp(Number(p.p) || 0, 0, 1), shake: clamp(Number(p.shake) || 0, 0, 1) };
        return { ok: true };
      }
      if (t === 'pull') {
        if (!removable(st, p.block)) return { error: 'locked_block' };
        const steady = p.failed ? 0 : clamp(Number(p.steady) || 0, 0, 1);
        const risk = p.failed ? 1 : riskOf(st, p.block, steady);
        if (r01() < risk) { st.sel = p.block; collapse(st, userId, now, p.failed ? 'shaky' : 'pull'); return { ok: true, fell: true }; }
        const [l, s] = where(st, p.block);
        st.levels[l][s] = null; st.held = p.block; st.sel = null; st.live = null;
        st.lastMove = { seq: ++st.seq, by: userId, block: p.block, kind: 'pull', from: [l, s] };
        st.phase = 'place'; st.deadline = now + secs(PLACE_S); st.phaseMs = secs(PLACE_S);
        if (st.options.dares) st.dare = { text: DARES[rand(DARES.length)], by: userId, seq: st.seq };
        return { ok: true, fell: false, risk: Math.round(risk * 100) };
      }
    }
    if (st.phase === 'place' && mine && t === 'place') return place(st, userId, clamp(Number(p.offset) || 0, -1, 1), now);
    return { error: mine ? 'wrong_phase' : 'not_your_turn' };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'intro') { startTurn(st, now); return true; }
    if (st.phase === 'turn') { collapse(st, cur(st), now, 'timeout'); return true; }           // خلص الوقت = البرج يطيح عليك
    if (st.phase === 'place') { place(st, cur(st), (r01() < 0.5 ? -1 : 1) * 0.7, now); return true; }   // ما حطيتها: تنحط مايلة
    if (st.phase === 'fallen') { finish(st, st.loser, st.fall?.why ?? 'pull'); return true; }
    return false;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished') return false;
    if (!st.left.includes(userId)) st.left.push(userId);
    const a = alive(st);
    if (a.length < 2) { st.phase = 'finished'; st.deadline = null; st.winners = a; st.reason = 'left'; for (const p of a) st.points[p] = 8; return true; }
    if (cur(st) === userId && (st.phase === 'turn' || st.phase === 'place')) {
      if (st.phase === 'place') place(st, userId, 0, now); else { st.turn++; startTurn(st, now); }
    }
    return true;
  },
  view(st) {
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, order: st.order, left: st.left, turnOf: st.phase === 'intro' ? null : cur(st),
      levels: st.levels, hues: Object.fromEntries(Object.entries(st.blocks).map(([id, b]) => [id, b.hue])), locked: lockedFrom(st),
      sel: st.sel, held: st.held, pokes: st.pokes, pokesLeft: st.pokesLeft, live: st.live, wobble: Math.round(st.wobble * 100) / 100,
      lastMove: st.lastMove, lastPoke: st.lastPoke, fall: st.fall, dare: st.dare, moves: st.moves, turnS: st.options.turnS, dares: st.options.dares,
      loser: st.loser, winners: st.winners, points: st.points, reason: st.reason,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: st.reason };
    return { winners: st.winners, losers: st.loser ? [st.loser] : [], draw: false, reason: st.reason, points: st.points };
  },
};

// وضع القطعة فوق البرج: كل ما بعدت عن النص يميل البرج أكثر (ولو بعدت مرة ممكن يطيح)
function place(st, userId, offset, now) {
  const id = st.held; if (!id) return { error: 'wrong_phase' };
  const off = Math.abs(offset);
  const risk = clamp(Math.max(0, off - 0.6) * 1.15 + st.wobble * 0.1, 0, 0.9);
  let top = st.levels[st.levels.length - 1];
  if (full(top)) { top = [null, null, null]; st.levels.push(top); }
  const slot = top.indexOf(null);
  top[slot] = id; st.held = null;
  st.lastMove = { seq: ++st.seq, by: userId, block: id, kind: 'place', to: [st.levels.length - 1, slot], offset: Math.round(offset * 100) / 100 };
  st.moves[userId] = (st.moves[userId] ?? 0) + 1;
  if (r01() < risk) { collapse(st, userId, now, 'place'); return { ok: true, fell: true }; }
  st.wobble = clamp(st.wobble * 0.85 + off * 0.12, 0, 1);
  st.turn++; startTurn(st, now);
  return { ok: true, fell: false };
}
