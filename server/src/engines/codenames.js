// كلمة السر (Codenames) — فريقان. كل لاعب يختار فريقه ودوره (قائد أو عميل).
// القائد يشوف ألوان كل البطاقات ويعطي تلميحاً (كلمة + رقم). أي عميل في الفريق يضع علامته على بطاقة
// (يشوفها الكل) ويكشفها مباشرة بزر الإصبع — بدون انتظار موافقة الباقين.
// اللعبة تبدأ فعلياً مع أول تلميح: قبلها الكل يقدر يختار ويبدّل فريقه بحرية.
import { base, go, cleanText } from './framework/social.js';
import { shuffle } from './util.js';
import { norm } from './framework/rounds.js';
import { CODE_WORDS } from './data/group2.js';
import { LANG_OPT } from './group1-common.js';
const other = (t) => (t === 'red' ? 'blue' : 'red');
const TEAMS = ['red', 'blue'];
const teamOf = (st, u) => (st.teams.red.includes(u) ? 'red' : st.teams.blue.includes(u) ? 'blue' : null);
const alive = (st, t) => st.teams[t].filter(p => !st.left.includes(p));
const opsOf = (st, t) => alive(st, t).filter(p => p !== st.masters[t]);
const INF = -1;   // ∞ = تخمينات بلا حد

// ما الذي ينقص الفريق ليبدأ اللعب
function needs(st) {
  const n = {};
  for (const t of TEAMS) n[t] = { master: !st.masters[t] || st.left.includes(st.masters[t]), ops: opsOf(st, t).length === 0 };
  return n;
}
const ready = (st) => TEAMS.every(t => { const n = needs(st)[t]; return !n.master && !n.ops; });

export default {
  minPlayers: 4, maxPlayers: 16, rematch: 'host',
  options: { ...LANG_OPT, pickSeconds: { values: [60, 120, 180, 300], default: 180 }, clueSeconds: { values: [60, 90, 120, 180], default: 120 }, guessSeconds: { values: [60, 90, 120, 180], default: 120 } },
  init({ players, options, now, prev }) {
    const start = Math.random() < 0.5 ? 'red' : 'blue';
    const words = shuffle(CODE_WORDS[options.lang ?? 'ar']).slice(0, 25);
    const colors = shuffle([...Array(9).fill(start), ...Array(8).fill(other(start)), ...Array(7).fill('neutral'), 'assassin']);
    // الإعادة: نفس الفرق، والقيادة تنتقل للاعب التالي في كل فريق (والكل يقدر يبدّل قبل أول تلميح)
    const teams = { red: [], blue: [] }, masters = { red: null, blue: null };
    if (prev?.teams) {
      for (const t of TEAMS) {
        teams[t] = prev.teams[t].filter(p => players.includes(p));
        const i = teams[t].indexOf(prev.masters?.[t]);
        masters[t] = teams[t].length ? teams[t][(i + 1) % teams[t].length] : null;
      }
    }
    const st = { ...base(players, options, prev), teams, masters, turn: start, started: false, wasMaster: Object.values(masters).filter(Boolean),
      cards: words.map((wd, i) => ({ word: wd, color: colors[i], revealed: false })),
      clue: null, guessesLeft: 0, marks: {}, log: [], winnerTeam: null, clueMs: options.clueSeconds ?? 120, guessMs: options.guessSeconds ?? 120 };
    go(st, 'clue', now, options.pickSeconds ?? 180);   // وقت اختيار الفرق — بعده يتوزع الباقون تلقائياً
    return st;
  },
  action(st, userId, p, now) {
    if (st.phase === 'finished') return { error: 'not_now' };
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    const team = teamOf(st, userId), isMaster = team && st.masters[team] === userId;

    // ---------- اختيار الفريق والدور ----------
    if (p?.type === 'join') {
      const t = p.team, role = p.role;
      if (!TEAMS.includes(t) || !['op', 'master'].includes(role)) return { error: 'bad_choice' };
      if (st.started) {
        // بعد البداية: القائد ما يقدر يصير عميل (شاف الألوان)، ولا ينتقل لاعب للفريق الثاني
        if (team && team !== t) return { error: 'locked' };
        if (role === 'op' && (isMaster || st.wasMaster.includes(userId))) return { error: 'locked' };
        if (role === 'master' && !needs(st)[t].master) return { error: 'taken' };
      } else if (role === 'master' && st.masters[t] && st.masters[t] !== userId && !st.left.includes(st.masters[t])) return { error: 'taken' };
      if (team) { st.teams[team] = st.teams[team].filter(x => x !== userId); if (st.masters[team] === userId) st.masters[team] = null; }
      st.teams[t].push(userId);
      if (role === 'master') { st.masters[t] = userId; if (!st.wasMaster.includes(userId)) st.wasMaster.push(userId); }
      for (const k of Object.keys(st.marks)) { st.marks[k] = st.marks[k].filter(x => x !== userId); if (!st.marks[k].length) delete st.marks[k]; }
      // قائد جديد لفريق دوره الحين → يبدأ مؤقت التلميح
      if (st.started && st.phase === 'clue' && !st.deadline && ready(st)) go(st, 'clue', now, st.clueMs);
      return { ok: true };
    }
    if (p?.type === 'leave_team') {
      if (st.started) return { error: 'locked' };
      if (!team) return { error: 'not_player' };
      st.teams[team] = st.teams[team].filter(x => x !== userId); if (st.masters[team] === userId) st.masters[team] = null;
      return { ok: true };
    }
    if (p?.type === 'shuffle_teams') {   // المضيف فقط (أول لاعب في القائمة)
      if (st.started) return { error: 'locked' };
      if (userId !== st.players[0]) return { error: 'not_allowed' };
      const sh = shuffle(st.players.filter(x => !st.left.includes(x)));
      st.teams = { red: sh.filter((_, i) => i % 2 === 0), blue: sh.filter((_, i) => i % 2 === 1) };
      st.masters = { red: st.teams.red[0] ?? null, blue: st.teams.blue[0] ?? null };
      for (const t of TEAMS) if (st.masters[t] && !st.wasMaster.includes(st.masters[t])) st.wasMaster.push(st.masters[t]);
      return { ok: true };
    }

    if (!team) return { error: 'no_team' };
    // ---------- التلميح ----------
    if (p?.type === 'clue') {
      if (st.phase !== 'clue' || team !== st.turn) return { error: 'not_your_turn' };
      if (!isMaster) return { error: 'not_allowed' };
      if (!ready(st)) return { error: 'teams_not_ready' };
      const word = cleanText(p.word, 24), n = p.n === 'inf' || Number(p.n) === INF ? INF : Number(p.n);
      if (!word || /\s/.test(word) || !Number.isInteger(n) || n < INF || n > 9) return { error: 'bad_choice' };
      if (st.cards.some(c => !c.revealed && (norm(c.word) === norm(word) || norm(word).includes(norm(c.word))))) return { error: 'not_allowed' };
      st.started = true;
      st.clue = { word, n, team }; st.guessesLeft = n === INF || n === 0 ? 25 : n + 1;
      st.log.push({ type: 'clue', team, word, n, by: userId });
      st.marks = {};
      go(st, 'guess', now, st.guessMs); return { ok: true };
    }
    // العملاء يخمّنون. إذا الفريق ما فيه عملاء (انسحبوا) يخمّن القائد بنفسه
    const canGuess = st.phase === 'guess' && team === st.turn && (!isMaster || opsOf(st, team).length === 0);
    // ---------- علامة على بطاقة (يشوفها الكل) ----------
    if (p?.type === 'mark') {
      if (!canGuess) return { error: isMaster ? 'not_allowed' : 'not_your_turn' };
      const i = Number(p.index), c = st.cards[i];
      if (!Number.isInteger(i) || !c || c.revealed) return { error: 'bad_choice' };
      const list = st.marks[i] ?? [];
      st.marks[i] = list.includes(userId) ? list.filter(x => x !== userId) : [...list, userId];
      if (!st.marks[i].length) delete st.marks[i];
      return { ok: true };
    }
    // ---------- كشف البطاقة (زر الإصبع) — أي عميل في الفريق ----------
    if (p?.type === 'pick') {
      if (!canGuess) return { error: isMaster ? 'not_allowed' : 'not_your_turn' };
      const i = Number(p.index), c = st.cards[i];
      if (!Number.isInteger(i) || !c || c.revealed) return { error: 'bad_choice' };
      c.revealed = true; c.by = userId; delete st.marks[i];
      st.log.push({ type: 'pick', team, word: c.word, color: c.color, by: userId });
      if (c.color === team) st.points[userId] += 1;
      if (c.color === 'assassin') return win(st, other(team), 'assassin'), { ok: true, correct: false };
      for (const t of TEAMS) if (st.cards.filter(x => x.color === t).every(x => x.revealed)) return win(st, t, 'all_found'), { ok: true, correct: c.color === team };
      if (c.color !== team) { switchTurn(st, now); return { ok: true, correct: false }; }
      if (--st.guessesLeft <= 0) switchTurn(st, now);
      return { ok: true, correct: true };
    }
    if (p?.type === 'end_turn') {
      if (!canGuess) return { error: 'not_now' };
      st.log.push({ type: 'end', team, by: userId });
      switchTurn(st, now); return { ok: true };
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (st.phase === 'finished' || !st.deadline || now < st.deadline) return false;
    if (!st.started) {   // انتهى وقت اختيار الفرق
      autoFill(st);
      if (!ready(st)) { st.phase = 'finished'; st.deadline = null; st.reason = 'not_enough'; st.winnerTeam = null; st.winners = []; return true; }
      st.log.push({ type: 'autofill' }); go(st, 'clue', now, st.clueMs); return true;
    }
    st.log.push({ type: 'timeout', team: st.turn });
    switchTurn(st, now); return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    for (const k of Object.keys(st.marks)) { st.marks[k] = st.marks[k].filter(x => x !== userId); if (!st.marks[k].length) delete st.marks[k]; }
    const t = teamOf(st, userId);
    if (!st.started) {
      if (t) { st.teams[t] = st.teams[t].filter(x => x !== userId); if (st.masters[t] === userId) st.masters[t] = null; }
      if (st.players.filter(p => !st.left.includes(p)).length < 4) { st.phase = 'finished'; st.deadline = null; st.reason = 'not_enough'; st.winnerTeam = null; st.winners = []; }
      return true;
    }
    if (t && alive(st, t).length === 0) { win(st, other(t), 'forfeit'); return true; }
    // القائد خرج: المقعد يصير فاضي، وأي لاعب من نفس الفريق (أو بدون فريق) يقدر ياخذه. المؤقت يوقف لين يجي قائد
    if (t && st.masters[t] === userId) { st.masters[t] = null; if (st.phase === 'clue' && st.turn === t) st.deadline = null; }
    return true;
  },
  // خريطة الألوان للقادة فقط. العملاء يشوفون ألوان البطاقات المكشوفة بس
  view(st, userId) {
    const team = teamOf(st, userId), master = !!team && st.masters[team] === userId && !st.left.includes(userId), done = st.phase === 'finished';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      host: st.players[0], lang: st.options.lang ?? 'ar', started: st.started, teams: st.teams, masters: st.masters, needs: needs(st), ready: ready(st), turn: st.turn,
      myTeam: team, amMaster: master, wasMaster: st.wasMaster.includes(userId), clue: st.clue, guessesLeft: st.guessesLeft, winnerTeam: st.winnerTeam,
      marks: st.phase === 'guess' ? st.marks : {},
      cards: st.cards.map(c => ({ word: c.word, revealed: c.revealed, by: c.by ?? null, color: c.revealed || master || done ? c.color : null })),
      left9: { red: st.cards.filter(c => c.color === 'red' && !c.revealed).length, blue: st.cards.filter(c => c.color === 'blue' && !c.revealed).length },
      log: st.log.slice(-40),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const w = st.winnerTeam ? st.teams[st.winnerTeam] : [];
    const pts = Object.fromEntries(st.players.map(p => [p, (st.points[p] ?? 0) + (w.includes(p) ? 3 : 0)]));
    return { winners: w, losers: st.players.filter(p => !w.includes(p)), draw: !st.winnerTeam, reason: st.reason, points: pts };
  },
};
// توزيع تلقائي بعد انتهاء وقت الاختيار: اللي ما اختار يروح للفريق الأقل، والفريق بدون قائد ياخذ قائد عشوائي
function autoFill(st) {
  const free = shuffle(st.players.filter(p => !st.left.includes(p) && !teamOf(st, p)));
  for (const u of free) { const t = alive(st, 'red').length <= alive(st, 'blue').length ? 'red' : 'blue'; st.teams[t].push(u); }
  for (const t of TEAMS) {   // فريق ما فيه غير شخص واحد ياخذ من الفريق الكبير (قبل البداية فقط)
    const o = other(t);
    while (alive(st, t).length < 2 && alive(st, o).length > 2) { const mv = alive(st, o).filter(p => p !== st.masters[o]).pop(); st.teams[o] = st.teams[o].filter(x => x !== mv); st.teams[t].push(mv); }
  }
  for (const t of TEAMS) if (!st.masters[t] || st.left.includes(st.masters[t])) { const pick = shuffle(alive(st, t))[0] ?? null; st.masters[t] = pick; if (pick && !st.wasMaster.includes(pick)) st.wasMaster.push(pick); }
}
function switchTurn(st, now) {
  st.turn = other(st.turn); st.clue = null; st.guessesLeft = 0; st.marks = {};
  go(st, 'clue', now, ready(st) ? st.clueMs : 0);
}
function win(st, team, reason) { st.winnerTeam = team; st.phase = 'finished'; st.deadline = null; st.reason = reason; st.winners = st.teams[team]; }
