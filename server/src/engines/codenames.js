// كلمة السر (Codenames) — فريقان، القائد يرى خريطة الألوان ويعطي تلميحاً، والفريق يختار.
import { base, go, cleanText } from './framework/social.js';
import { shuffle } from './util.js';
import { norm } from './framework/rounds.js';
import { CODE_WORDS } from './data/group2.js';
import { LANG_OPT } from './group1-common.js';
const other = (t) => (t === 'red' ? 'blue' : 'red');
// اللاعبون الذين يخمّنون في الفريق (غير القائد وغير المنسحبين)
const guessersOf = (st, t) => st.teams[t].filter(p => p !== st.masters[t] && !st.left.includes(p));
// الـ Selector: لاعب واحد من الفريق يتناوب كل دور، وهو فقط من يؤكد الاختيار. الباقون يقترحون.
function chooseSelector(st, t) {
  const g = guessersOf(st, t);
  if (!g.length) { st.selector = st.left.includes(st.masters[t]) ? null : st.masters[t]; return; } // لم يبقَ إلا القائد
  st.selector = g[(st.selRot[t]++) % g.length];
}

export default {
  minPlayers: 4, maxPlayers: 12, rematch: 'host',
  options: { ...LANG_OPT, clueSeconds: { values: [60, 90, 120], default: 90 }, guessSeconds: { values: [60, 90, 120, 180], default: 120 } },
  init({ players, options, now, prev }) {
    const sh = shuffle(players);
    const teams = { red: sh.filter((_, i) => i % 2 === 0), blue: sh.filter((_, i) => i % 2 === 1) };
    // في الإعادة: القائد يتبدل داخل كل فريق
    const rot = prev?.round ?? 0;
    const masters = { red: teams.red[rot % teams.red.length], blue: teams.blue[rot % teams.blue.length] };
    const start = Math.random() < 0.5 ? 'red' : 'blue';
    const words = shuffle(CODE_WORDS[options.lang ?? 'ar']).slice(0, 25);
    const colors = shuffle([...Array(9).fill(start), ...Array(8).fill(other(start)), ...Array(7).fill('neutral'), 'assassin']);
    const st = { ...base(players, options, prev), teams, masters, turn: start, cards: words.map((wd, i) => ({ word: wd, color: colors[i], revealed: false })),
      clue: null, guessesLeft: 0, log: [], winnerTeam: null, selector: null, selRot: { red: rot, blue: rot }, suggest: {}, clueMs: options.clueSeconds ?? 90, guessMs: options.guessSeconds ?? 120 };
    go(st, 'clue', now, st.clueMs);
    return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    const team = st.teams.red.includes(userId) ? 'red' : st.teams.blue.includes(userId) ? 'blue' : null;
    if (!team) return { error: 'not_player' };
    const isMaster = st.masters[team] === userId;
    if (p?.type === 'clue') {
      if (st.phase !== 'clue' || team !== st.turn) return { error: 'not_your_turn' };
      if (!isMaster) return { error: 'not_allowed' };
      const word = cleanText(p.word, 24), n = Number(p.n);
      if (!word || word.includes(' ') || !Number.isInteger(n) || n < 0 || n > 9) return { error: 'bad_choice' };
      // التلميح لا يجوز أن يكون كلمة ظاهرة على اللوحة
      if (st.cards.some(c => !c.revealed && (norm(c.word) === norm(word) || norm(word).includes(norm(c.word))))) return { error: 'not_allowed' };
      st.clue = { word, n, team }; st.guessesLeft = n === 0 ? 25 : n + 1;
      st.log.push({ type: 'clue', team, word, n });
      chooseSelector(st, team); st.suggest = {};
      go(st, 'guess', now, st.guessMs); return { ok: true };
    }
    if (p?.type === 'suggest') {
      if (st.phase !== 'guess' || team !== st.turn) return { error: 'not_your_turn' };
      if (isMaster) return { error: 'not_allowed' };
      const i = Number(p.index), c = st.cards[i];
      if (!Number.isInteger(i) || !c || c.revealed) return { error: 'bad_choice' };
      const list = st.suggest[i] ?? [];
      st.suggest[i] = list.includes(userId) ? list.filter(x => x !== userId) : [...list, userId];
      if (!st.suggest[i].length) delete st.suggest[i];
      return { ok: true };
    }
    if (p?.type === 'pick') {
      if (st.phase !== 'guess' || team !== st.turn) return { error: 'not_your_turn' };
      if (userId !== st.selector) return { error: 'not_selector' };
      const c = st.cards[Number(p.index)];
      if (!c || c.revealed) return { error: 'bad_choice' };
      c.revealed = true; c.by = userId; delete st.suggest[Number(p.index)];
      st.log.push({ type: 'pick', team, word: c.word, color: c.color, by: userId });
      if (c.color === team) st.points[userId] += 1;
      if (c.color === 'assassin') return win(st, other(team), 'assassin'), { ok: true, correct: false };
      for (const t of ['red', 'blue']) if (st.cards.filter(x => x.color === t).every(x => x.revealed)) return win(st, t, 'all_found'), { ok: true, correct: c.color === team };
      if (c.color !== team) { switchTurn(st, now); return { ok: true, correct: false }; }
      if (--st.guessesLeft <= 0) switchTurn(st, now);
      return { ok: true, correct: true };
    }
    if (p?.type === 'end_turn') {
      if (st.phase !== 'guess' || team !== st.turn || userId !== st.selector) return { error: 'not_now' };
      switchTurn(st, now); return { ok: true };
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (st.phase === 'finished' || !st.deadline || now < st.deadline) return false;
    switchTurn(st, now); return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    for (const t of ['red', 'blue']) {
      const alive = st.teams[t].filter(p => !st.left.includes(p));
      if (alive.length === 0) { win(st, other(t), 'forfeit'); return true; }
      if (st.masters[t] === userId) st.masters[t] = alive[0]; // قائد جديد
    }
    for (const k of Object.keys(st.suggest)) { st.suggest[k] = st.suggest[k].filter(x => x !== userId); if (!st.suggest[k].length) delete st.suggest[k]; }
    if (st.phase === 'guess' && (st.selector === userId || (st.selector === st.masters[st.turn] && guessersOf(st, st.turn).length))) chooseSelector(st, st.turn); // Selector جديد
    return true;
  },
  // خريطة الألوان للقادة فقط. اللاعبون يرون ألوان البطاقات المكشوفة فقط.
  view(st, userId) {
    const team = st.teams.red.includes(userId) ? 'red' : st.teams.blue.includes(userId) ? 'blue' : null;
    const master = team && st.masters[team] === userId;
    const done = st.phase === 'finished';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      teams: st.teams, masters: st.masters, turn: st.turn, selector: st.phase === 'guess' ? st.selector : null, suggest: st.phase === 'guess' ? st.suggest : {}, myTeam: team, amMaster: !!master, clue: st.clue, guessesLeft: st.guessesLeft, winnerTeam: st.winnerTeam,
      cards: st.cards.map(c => ({ word: c.word, revealed: c.revealed, color: c.revealed || master || done ? c.color : null })),
      left9: { red: st.cards.filter(c => c.color === 'red' && !c.revealed).length, blue: st.cards.filter(c => c.color === 'blue' && !c.revealed).length },
      log: st.log.slice(-8),
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const w = st.teams[st.winnerTeam] ?? [];
    const pts = Object.fromEntries(st.players.map(p => [p, (st.points[p] ?? 0) + (w.includes(p) ? 3 : 0)]));
    return { winners: w, losers: st.players.filter(p => !w.includes(p)), draw: false, reason: st.reason, points: pts };
  },
};
function switchTurn(st, now) { st.turn = other(st.turn); st.clue = null; st.guessesLeft = 0; st.selector = null; st.suggest = {}; go(st, 'clue', now, st.clueMs); }
function win(st, team, reason) { st.winnerTeam = team; st.phase = 'finished'; st.deadline = null; st.reason = reason; st.winners = st.teams[team]; }
