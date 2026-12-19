// إطار موحد لألعاب الجولات (سؤال → إجابات → كشف → الجولة التالية).
// كل لعبة تعطي فقط: makeRound (يولد التحدي وسره على الخادم) و answer (يتحقق من الإجابة) و view (ما يراه اللاعب).
// الإطار يتكفل بـ: المؤقتات، ترتيب الإجابات، النقاط، الكشف، النهاية، الانسحاب، ومنع الإجابة المكررة.
import { secs, addPoints } from '../util.js';

export const speedScore = (round, now, { base = 5, bonus = 10 } = {}) =>
  base + Math.round(bonus * Math.max(0, round.deadline - now) / Math.max(1, round.deadline - round.startedAt));

export function createRoundsGame(cfg) {
  const INTRO_S = cfg.introS ?? 3, REVEAL_S = cfg.revealS ?? 4;
  const active = (st) => st.players.filter(p => !st.left.includes(p));

  function startRound(st, now) {
    st.index++;
    const made = cfg.makeRound({ st, index: st.index, options: st.options, now });
    const dur = secs(made.durationS ?? cfg.durationS ?? 20);
    st.round = { ...made, startedAt: now, deadline: now + dur, answers: {}, order: 0 };
    st.phase = 'play'; st.deadline = st.round.deadline; st.phaseMs = dur;
  }

  function endRound(st, now) {
    cfg.onRoundEnd?.(st, st.round, now);
    st.history.push({ index: st.index, answers: st.round.answers, reveal: cfg.reveal ? cfg.reveal(st.round) : null });
    st.phase = 'reveal'; st.deadline = now + secs(REVEAL_S); st.phaseMs = secs(REVEAL_S);
  }

  function maybeEnd(st, now) {
    const r = st.round;
    const done = active(st).every(p => r.answers[p]?.final);
    const firstWins = cfg.endOnFirstCorrect && Object.values(r.answers).some(a => a.correct);
    if (done || firstWins || cfg.shouldEnd?.(st, r)) endRound(st, now);
  }

  function finish(st, reason = 'rounds') {
    st.phase = 'finished'; st.deadline = null; st.reason = reason;
    const scores = active(st).map(p => st.scores[p] ?? 0);
    const top = Math.max(...scores, 0);
    st.winners = top > 0 ? active(st).filter(p => (st.scores[p] ?? 0) === top) : [];
  }

  return {
    minPlayers: cfg.minPlayers ?? 1, maxPlayers: cfg.maxPlayers ?? 16, rematch: 'host',
    options: { rounds: { values: cfg.roundsValues ?? [5, 8, 10, 15], default: cfg.defaultRounds ?? 8 }, ...(cfg.options ?? {}) },

    init({ players, options, now, prev }) {
      const st = {
        players: [...players], left: [], options, total: options.rounds ?? cfg.defaultRounds ?? 8, index: 0,
        scores: Object.fromEntries(players.map(p => [p, 0])), history: [], round: null, used: [],
        phase: 'intro', deadline: now + secs(INTRO_S), phaseMs: secs(INTRO_S), winners: [], reason: null, game: (prev?.game ?? 0) + 1,
      };
      cfg.init?.(st, options);
      return st;
    },

    action(st, userId, payload, now) {
      if (st.left.includes(userId)) return { error: 'not_player' };
      if (st.phase !== 'play') return { error: 'not_now' };
      const r = st.round;
      // أوامر غير الإجابة (مثل تقدم الكتابة) — لا تُسجل كإجابة
      if (payload?.type !== 'answer' && cfg.extraAction) return cfg.extraAction(st, r, userId, payload, now) ?? { error: 'bad_action' };
      if (r.answers[userId]?.final) return { error: 'already_picked' };
      const res = cfg.answer(st, r, userId, payload, now);
      if (res.error) return res;
      const prevA = r.answers[userId] ?? { attempts: 0 };
      const a = { ...prevA, attempts: prevA.attempts + 1, last: res.note ?? null, final: !!res.final || !!res.correct, correct: !!res.correct, ms: now - r.startedAt };
      if (res.correct) {
        a.order = ++r.order;
        a.score = res.score ?? speedScore(r, now) + (a.order === 1 ? 3 : 0);
        addPoints(st.scores, userId, a.score);
      } else if (res.score) { a.score = res.score; addPoints(st.scores, userId, res.score); }
      r.answers[userId] = a;
      maybeEnd(st, now);
      return { ok: true, correct: !!res.correct };
    },

    tick(st, now) {
      // مراحل داخل الجولة (مثل: عرض ثم إخفاء)
      if (st.phase === 'play' && cfg.roundTick?.(st, st.round, now)) return true;
      if (!st.deadline || now < st.deadline) return false;
      if (st.phase === 'intro') { startRound(st, now); return true; }
      if (st.phase === 'play') { endRound(st, now); return true; }
      if (st.phase === 'reveal') { if (st.index >= st.total) finish(st); else startRound(st, now); return true; }
      return false;
    },

    playerLeft(st, userId, now) {
      if (st.phase === 'finished' || st.left.includes(userId)) return false;
      st.left.push(userId);
      if (active(st).length < (cfg.minPlayers ?? 1)) { finish(st, 'abandoned'); return true; }
      if (st.phase === 'play') maybeEnd(st, now);
      return true;
    },

    view(st, userId) {
      const r = st.round;
      const reveal = st.phase === 'reveal' || st.phase === 'finished';
      const mine = r && userId ? r.answers[userId] : null;
      return {
        phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, index: st.index, total: st.total, players: st.players, left: st.left,
        scores: st.scores, winners: st.winners, reason: st.reason, game: st.game,
        // ما يُعرف عن إجابات الآخرين أثناء الجولة: من أجاب صح وترتيبه فقط — لا الإجابة نفسها
        progress: r ? Object.fromEntries(Object.entries(r.answers).map(([id, a]) => [id, { final: a.final, correct: reveal || cfg.showCorrectLive !== false ? a.correct : null, order: a.order ?? null, score: reveal ? a.score ?? 0 : null, attempts: a.attempts }])) : {},
        mine: mine ? { correct: mine.correct, final: mine.final, last: mine.last, score: mine.score ?? 0, attempts: mine.attempts, ms: mine.ms } : null,
        round: r ? cfg.view(st, r, userId, { reveal }) : null,
        reveal: reveal && r && cfg.reveal ? cfg.reveal(r) : null,
      };
    },

    isFinished: (st) => st.phase === 'finished',
    result(st) {
      if (st.reason === 'abandoned' && st.winners.length === 0) return { winners: [], losers: [], draw: true, reason: 'abandoned', points: st.scores };
      const act = active(st);
      const draw = st.winners.length === 0 || st.winners.length === act.length;
      return { winners: draw ? [] : st.winners, losers: draw ? [] : act.filter(p => !st.winners.includes(p)), draw, reason: st.reason, points: st.scores };
    },
  };
}

/** يختار عنصراً لم يُستخدم في هذه المباراة */
export function fresh(st, pool, key = (x, i) => i) {
  const avail = pool.map((x, i) => [x, i]).filter(([x, i]) => !st.used.includes(key(x, i)));
  const list = avail.length ? avail : pool.map((x, i) => [x, i]);
  const [x, i] = list[Math.floor(Math.random() * list.length)];
  st.used.push(key(x, i));
  return x;
}

/** تطبيع النص للمقارنة (عربي + إنجليزي): إزالة التشكيل، توحيد الألف والياء والتاء المربوطة، المسافات */
export function norm(s) {
  return String(s ?? '').toLowerCase().normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // تشكيل وتطويل
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}
