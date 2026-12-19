// الرسام الأعمى (Blind Painter) — رسم حقيقي على لوحة: الرسام يعرف الكلمة لكنه لا يرى رسمته أبداً أثناء الرسم،
// والباقون يرون الرسم مباشرة ويخمّنون. في الكشف يرى الجميع (والرسام) الرسمة كاملة.
// الخادم هو المرجع: الكلمة لا تصل إلا للرسام (ولمن خمّنها)، والخطوط لا تصل للرسام إطلاقاً أثناء الرسم.
import { base, active, go, finishByPoints, pointsResult, cleanText } from './framework/social.js';
import { shuffle } from './util.js';
import { norm } from './framework/rounds.js';

const w = (ar, en, alt = []) => ({ ar, en, alt });
// كلمات سهلة الرسم (أشياء وحيوانات وأماكن)
export const PAINT_WORDS = [
  w('بيت', 'house'), w('قطة', 'cat', ['قط', 'بسه', 'بسة']), w('شمس', 'sun'), w('شجرة', 'tree'), w('سيارة', 'car'), w('سمكة', 'fish'), w('تفاحة', 'apple'),
  w('نجمة', 'star'), w('قمر', 'moon'), w('وردة', 'flower', ['زهرة', 'زهره']), w('كوب', 'cup', ['فنجان']), w('مفتاح', 'key'), w('كرة', 'ball'), w('كرسي', 'chair'),
  w('ساعة', 'clock', ['watch']), w('مظلة', 'umbrella', ['شمسية']), w('نظارة', 'glasses'), w('قبعة', 'hat'), w('قارب', 'boat', ['سفينة', 'ship']), w('طائرة', 'airplane', ['plane', 'طياره']),
  w('جيتار', 'guitar', ['قيتار']), w('موزة', 'banana', ['موز']), w('قلب', 'heart'), w('سحابة', 'cloud', ['غيمة', 'غيمه']), w('بيتزا', 'pizza'), w('هاتف', 'phone', ['جوال', 'جوال']),
  w('كتاب', 'book'), w('باب', 'door'), w('عين', 'eye'), w('ثعبان', 'snake', ['حية', 'حيه']), w('دراجة', 'bicycle', ['bike', 'سيكل']), w('كعكة', 'cake', ['كيكة', 'كيكه']),
  w('جبل', 'mountain'), w('صاروخ', 'rocket'), w('بطاطس', 'potato', ['بطاطا']), w('فيل', 'elephant'), w('زرافة', 'giraffe'), w('مصباح', 'lamp', ['لمبة', 'lightbulb']),
  w('حذاء', 'shoe', ['جزمة']), w('بالون', 'balloon'), w('قلم', 'pen', ['pencil']), w('سلم', 'ladder', ['درج']),
];

const REVEAL_S = 7;
export const W = 1000, H = 750;              // إحداثيات اللوحة (مستقلة عن حجم الشاشة)
const MAX_POINTS = 3500, MAX_BATCH = 60;     // حدود لحماية الخادم والشبكة
const COLORS = 8, SIZES = 3;
// ترميز مضغوط: كل إحداثية = حرفان base64url (0..4095)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const decode = (s) => { const out = []; for (let i = 0; i < s.length; i += 2) out.push(B64.indexOf(s[i]) * 64 + B64.indexOf(s[i + 1])); return out; };

function startTurn(st, now) {
  st.turn++;
  while (st.turn < st.queue.length && st.left.includes(st.queue[st.turn])) st.turn++;
  if (st.turn >= st.queue.length) return finishByPoints(st);
  st.painter = st.queue[st.turn];
  const left = PAINT_WORDS.filter(x => !st.used.includes(x.en));
  st.word = shuffle(left.length ? left : PAINT_WORDS)[0]; st.used.push(st.word.en);
  st.strokes = []; st.nPoints = 0; st.solved = {}; st.guesses = []; st.startedAt = now; st.hinted = false;
  go(st, 'draw', now, st.drawS);
}
const endTurn = (st, now) => go(st, 'reveal', now, REVEAL_S);
const guessers = (st) => active(st).filter(p => p !== st.painter);
const okWord = (st, g) => [st.word.ar, st.word.en, ...st.word.alt].some(x => norm(x) === g);

export default {
  minPlayers: 2, maxPlayers: 12, rematch: 'host',
  options: {
    laps: { values: [1, 2], default: 1, labels: { 1: { ar: 'كل لاعب يرسم مرة', en: 'Everyone draws once' }, 2: { ar: 'مرتين', en: 'Twice' } } },
    drawSeconds: { values: [60, 80, 100], default: 80 },
  },
  init({ players, options, now, prev }) {
    const q = []; for (let i = 0; i < (options.laps ?? 1); i++) q.push(...shuffle(players));
    const st = { ...base(players, options, prev), queue: q, turn: -1, used: [], painter: null, word: null, strokes: [], nPoints: 0, solved: {}, guesses: [], drawS: options.drawSeconds ?? 80 };
    startTurn(st, now); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    if (st.phase !== 'draw') return { error: 'not_now' };
    const isPainter = userId === st.painter;
    switch (p?.type) {
      case 'stroke': {
        if (!isPainter) return { error: 'not_allowed' };
        const c = Number(p.c), sz = Number(p.w), sid = Number(p.sid), pts = typeof p.pts === 'string' ? p.pts : '';
        if (!Number.isInteger(c) || c < 0 || c >= COLORS || !Number.isInteger(sz) || sz < 0 || sz >= SIZES || !Number.isInteger(sid) || sid < 0 || sid > 1e6) return { error: 'bad_choice' };
        if (!/^[A-Za-z0-9_-]+$/.test(pts) || pts.length % 4 || pts.length > MAX_BATCH * 4) return { error: 'bad_choice' };
        const nums = decode(pts);
        for (let i = 0; i < nums.length; i += 2) if (nums[i] > W || nums[i + 1] > H) return { error: 'bad_choice' };
        if (st.nPoints + nums.length / 2 > MAX_POINTS) return { error: 'canvas_full' };
        st.strokes.push({ c, w: sz, sid, pts }); st.nPoints += nums.length / 2;
        return { ok: true };
      }
      case 'undo': {
        if (!isPainter) return { error: 'not_allowed' };
        if (!st.strokes.length) return { ok: true };
        const last = st.strokes[st.strokes.length - 1].sid;
        st.strokes = st.strokes.filter(s => s.sid !== last);
        st.nPoints = st.strokes.reduce((n, s) => n + s.pts.length / 4, 0);
        return { ok: true };
      }
      case 'clear':
        if (!isPainter) return { error: 'not_allowed' };
        st.strokes = []; st.nPoints = 0; return { ok: true };
      case 'answer': {
        if (isPainter) return { error: 'not_allowed' };
        if (st.solved[userId]) return { error: 'already_picked' };
        const raw = String(p.text ?? '').trim().slice(0, 40), g = norm(raw);
        if (!g) return { error: 'bad_choice' };
        if (!okWord(st, g)) {
          // التخمينات الخاطئة تظهر للجميع (بدون كشف الإجابة)
          st.guesses.push({ by: userId, text: cleanText(raw, 40) }); if (st.guesses.length > 30) st.guesses.shift();
          return { ok: true, correct: false, note: 'wrong' };
        }
        const order = Object.keys(st.solved).length + 1;
        const timeLeft = Math.max(0, st.deadline - now) / (st.deadline - st.startedAt);
        const gain = Math.max(3, 10 - (order - 1) * 2) + Math.round(5 * timeLeft);
        st.solved[userId] = { order, gain };
        st.points[userId] += gain; st.points[st.painter] += 4; // الرسام يكسب مع كل تخمين صحيح
        st.guesses.push({ by: userId, correct: true });
        if (guessers(st).every(x => st.solved[x])) endTurn(st, now);
        return { ok: true, correct: true, gain };
      }
      default: return { error: 'bad_action' };
    }
  },
  tick(st, now) {
    if (st.phase === 'finished' || !st.deadline) return false;
    // تلميح عدد الحروف بعد نصف الوقت
    if (st.phase === 'draw' && !st.hinted && now >= st.startedAt + (st.deadline - st.startedAt) / 2) { st.hinted = true; if (now < st.deadline) return true; }
    if (now < st.deadline) return false;
    if (st.phase === 'draw') endTurn(st, now); else if (st.phase === 'reveal') startTurn(st, now);
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    if (active(st).length < 2) { finishByPoints(st, 'abandoned'); return true; }
    if (userId === st.painter && st.phase === 'draw') endTurn(st, now);
    else if (st.phase === 'draw' && guessers(st).every(x => st.solved[x])) endTurn(st, now);
    return true;
  },
  view(st, userId) {
    const painter = userId === st.painter, drawing = st.phase === 'draw';
    const knows = painter || !!st.solved[userId] || !drawing;
    const mask = (s) => [...s].map(c => (c === ' ' ? ' ' : '•')).join('');
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      painter: st.painter, step: st.turn + 1, steps: st.queue.length, amPainter: painter,
      word: knows ? st.word && { ar: st.word.ar, en: st.word.en } : null,
      hint: st.word && (st.hinted || !drawing) && !knows ? { ar: mask(st.word.ar), en: mask(st.word.en) } : null,
      // الرسام أعمى: لا يستلم خطوطه أثناء الرسم — فقط عددها حتى يعرف أن الرسم يصل
      strokes: painter && drawing ? null : st.strokes, strokeCount: new Set(st.strokes.map(s => s.sid)).size, full: st.nPoints > MAX_POINTS - MAX_BATCH, // لا تتسع لدفعة كاملة أخرى
      solved: Object.fromEntries(Object.entries(st.solved).map(([id, s]) => [id, s.order])),
      // التخمينات الصحيحة لا تكشف النص، والخاطئة تظهر للجميع
      guesses: st.guesses.slice(-12).map(g => (g.correct ? { by: g.by, correct: true } : { by: g.by, text: g.text })),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
