// خطر القنبلة — اكتب كلمة فيها المقطع قبل الانفجار. مدة الفتيل سرية ولا تُرسل للعميل أبداً.
import { livesState, alive, current, advance, loseLife, finishLives, livesResult, englishWord, objectionNeeded, secs, norm } from './framework/lives.js';
import { pick, rand } from './util.js';
import { LANG_OPT } from './group1-common.js';
const SYL = {
  en: ['an', 'er', 'in', 'on', 'ing', 'ion', 'ent', 'ar', 'st', 're', 'ch', 'th', 'ou', 'ea', 'al', 'ol', 'ra', 'ti', 'co', 'pro', 'ate', 'ter', 'ly', 'ous', 'ai', 'ck', 'tr', 'pl', 'sh', 'ow'],
  ar: ['سا', 'رب', 'لم', 'قا', 'تر', 'مر', 'سل', 'حب', 'نا', 'دي', 'ور', 'بر', 'مل', 'عر', 'كت', 'شر', 'فر', 'جر', 'لب', 'مد', 'حر', 'سم', 'ري', 'كا', 'بي'],
};
const OBJECT_S = 4;
// جولات معكوسة: المقطع يظهر مقلوباً واللاعب يكتب كلمة فيها المقطع الصحيح (غير المقلوب)
const REV_CHANCE = { off: 0, sometimes: 0.3, often: 0.55 };
const reverseStr = (x) => [...x].reverse().join('');
function setSyl(st) {
  st.syl = pick(SYL[st.lang]);
  const r = reverseStr(st.syl);
  // لا عكس إذا كان المقطع متماثلاً، ولا جولتين معكوستين متتاليتين
  st.rev = r !== st.syl && !st.rev && Math.random() < (REV_CHANCE[st.opt.reverse] ?? 0);
  st.shown = st.rev ? r : st.syl;
}

export default {
  minPlayers: 2, maxPlayers: 12, rematch: 'host',
  options: { ...LANG_OPT, lives: { values: [1, 2, 3], default: 2 }, reverse: { values: ['sometimes', 'often', 'off'], default: 'sometimes', labels: { sometimes: { ar: 'أحياناً', en: 'Sometimes' }, often: { ar: 'كثيراً', en: 'Often' }, off: { ar: 'بدون', en: 'Off' } } } },
  init({ players, options, now }) {
    const st = livesState(players, options);
    Object.assign(st, { lang: options.lang ?? 'ar', used: [], points: {}, pending: null, booms: 0, rev: false, opt: { reverse: options.reverse ?? 'sometimes' } });
    st.order = [...players].sort(() => Math.random() - 0.5);
    newBomb(st, now + secs(3));
    return st;
  },
  action(st, userId, p, now) {
    if (st.phase === 'finished') return { error: 'game_over' };
    if (p?.type === 'object') {
      if (st.phase !== 'objection') return { error: 'not_now' };
      const pd = st.pending;
      if (userId === pd.by || !alive(st).includes(userId)) return { error: 'not_allowed' };
      if (pd.objections.includes(userId)) return { error: 'already_voted' };
      pd.objections.push(userId);
      if (pd.objections.length >= objectionNeeded(st, pd.by)) { st.events.push({ type: 'rejected', id: pd.by, word: pd.word, at: now }); st.pending = null; st.phase = 'play'; st.fuseAt = now + pd.fuseLeft; st.turnStart = now; }
      return { ok: true };
    }
    if (p?.type !== 'answer') return { error: 'bad_action' };
    if (st.phase !== 'play') return { error: 'not_now' };
    if (current(st) !== userId) return { error: 'not_your_turn' };
    const word = String(p.text ?? '').trim().slice(0, 40);
    const n = norm(word).replace(/\s/g, '');
    if (n.length < 3 && !(st.lang === 'ar' && n.length >= 2)) return { correct: false, note: 'short' };
    if (!n.includes(norm(st.syl))) return { correct: false, note: 'syllable' };
    if (st.used.includes(n)) return { correct: false, note: 'used' };
    if (st.lang === 'en') {
      if (!englishWord(n)) return { correct: false, note: 'dictionary' };
      pass(st, userId, n, now);
    } else {
      if (!/^[\u0621-\u064a]+$/.test(n)) return { correct: false, note: 'letters_only' };
      // الفتيل يتوقف أثناء الاعتراض
      st.phase = 'objection';
      st.pending = { by: userId, word, n, objections: [], until: now + secs(OBJECT_S), fuseLeft: Math.max(secs(1), st.fuseAt - now) };
    }
    return { ok: true, correct: true };
  },
  tick(st, now) {
    if (st.phase === 'finished') return false;
    if (st.phase === 'objection') {
      if (now < st.pending.until) return false;
      const pd = st.pending; st.phase = 'play'; st.fuseAt = now + pd.fuseLeft; pass(st, pd.by, pd.n, now); return true;
    }
    if (now < st.fuseAt) return false;
    // انفجار!
    const victim = current(st);
    st.booms++; loseLife(st, victim, 'boom', now);
    st.events.push({ type: 'boom', id: victim, at: now });
    advance(st);
    if (st.phase !== 'finished') newBomb(st, now + secs(1.5));
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    const wasTurn = current(st) === userId;
    st.left.push(userId);
    if (alive(st).length <= 1) { finishLives(st); return true; }
    if (st.pending?.by === userId) { st.pending = null; st.phase = 'play'; }
    if (wasTurn) { advance(st); st.turnStart = now; }
    return true;
  },
  // fuseAt سري: العميل يعرف فقط أن القنبلة "تتكتك"
  view: (st, userId) => ({
    phase: st.phase, lang: st.lang, syl: st.shown ?? st.syl, reversed: !!st.rev, current: st.phase === 'finished' ? null : current(st), turnStart: st.turnStart,
    lives: st.lives, players: st.players, left: st.left, order: st.order, points: st.points, winner: st.winner, last: st.lastWord ?? null, events: st.events.slice(-5), booms: st.booms,
    pending: st.pending ? { by: st.pending.by, word: st.pending.word, objections: st.pending.objections.length, needed: objectionNeeded(st, st.pending.by), iObjected: st.pending.objections.includes(userId), until: st.pending.until } : null,
  }),
  isFinished: (st) => st.phase === 'finished',
  result: livesResult,
};

function newBomb(st, startAt) {
  setSyl(st);
  st.turnStart = startAt;
  st.fuseAt = startAt + secs(10 + rand(16)); // 10–25 ثانية، سرية
}
function pass(st, userId, n, now) {
  st.used.push(n); st.lastWord = { by: userId, word: n };
  st.points[userId] = (st.points[userId] ?? 0) + 2 + Math.min(6, n.length - 2);
  setSyl(st); st.pending = null; st.phase = 'play';
  advance(st); st.turnStart = now;
  st.fuseAt = Math.max(st.fuseAt, now + secs(2)); // أقل مهلة ممكنة للاعب التالي
}
