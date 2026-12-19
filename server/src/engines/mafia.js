// المافيا — 5 إلى 15 لاعباً. أدوار سرية: مافيا، طبيب، محقق، مواطن.
// المراحل: roles → night → morning → day → vote → verdict → night ... → result
// الخادم هو الراوي: لا أحد يعرف أي سر إلا صاحبه (والمافيا تعرف بعضها).
import { secs, pick, shuffle, tally, addPoints } from './util.js';

const ROLES_S = 12, MORNING_S = 8, VERDICT_S = 8;
const mafiaCount = (n) => (n <= 7 ? 1 : n <= 11 ? 2 : 3);

function setPhase(st, phase, now, s) { st.phase = phase; st.phaseMs = secs(s); st.deadline = now + secs(s); }
const alive = (st) => st.players.filter(p => st.alive.includes(p));
const aliveRole = (st, role) => alive(st).filter(p => st.roles[p] === role);

function winner(st) {
  const m = aliveRole(st, 'mafia').length, town = alive(st).length - m;
  if (m === 0) return 'town';
  if (m >= town) return 'mafia';
  return null;
}

function kill(st, id, cause) {
  st.alive = st.alive.filter(p => p !== id);
  st.deaths.push({ id, cause, day: st.day, role: st.roles[id] });
}

function endOrContinue(st, now, next) {
  const w = winner(st);
  if (w) {
    st.winnerTeam = w; st.phase = 'result'; st.deadline = null;
    const team = st.players.filter(p => (st.roles[p] === 'mafia') === (w === 'mafia'));
    const pts = {};
    for (const p of team) addPoints(pts, p, st.alive.includes(p) ? 2 : 1);
    st.points = pts;
    return;
  }
  next();
}

function startNight(st, now) {
  st.day++;
  st.night = { kills: {}, save: null, inspect: null };
  setPhase(st, 'night', now, st.opt.nightSeconds);
}

function nightDone(st) {
  const n = st.night;
  const mafiaOk = aliveRole(st, 'mafia').every(p => n.kills[p]);
  const docOk = aliveRole(st, 'doctor').length === 0 || n.save;
  const detOk = aliveRole(st, 'detective').length === 0 || n.inspect;
  return mafiaOk && docOk && detOk;
}

function resolveNight(st, now) {
  const n = st.night;
  const { top } = tally(n.kills);
  const target = top.length ? (top.length === 1 ? top[0] : pick(top)) : null; // تعادل المافيا = اختيار عشوائي بين الأعلى
  let died = null, saved = false;
  if (target && n.save === target) saved = true;
  else if (target) { kill(st, target, 'night'); died = target; }
  if (n.save) st.lastSaved = n.save; else st.lastSaved = null;
  if (n.inspect) {
    const det = aliveRole(st, 'detective')[0] ?? st.players.find(p => st.roles[p] === 'detective');
    st.inspections.push({ by: det, day: st.day, target: n.inspect, isMafia: st.roles[n.inspect] === 'mafia' });
  }
  st.morning = { died, saved, day: st.day };
  endOrContinue(st, now, () => setPhase(st, 'morning', now, MORNING_S));
}

function resolveVote(st, now) {
  const votes = Object.fromEntries(Object.entries(st.votes).filter(([v]) => st.alive.includes(v)));
  const skips = Object.values(votes).filter(t => t === 'skip').length;
  const { top, max } = tally(votes, ['skip']);
  const out = top.length === 1 && max > skips ? top[0] : null;
  if (out) kill(st, out, 'vote');
  st.verdict = { out, votes, skips, day: st.day };
  endOrContinue(st, now, () => setPhase(st, 'verdict', now, VERDICT_S));
}

export default {
  minPlayers: 5, maxPlayers: 15, rematch: 'host',
  options: {
    discussionSeconds: { values: [60, 90, 120, 180, 300], default: 120 },
    nightSeconds: { values: [30, 45, 60], default: 45 },
    voteSeconds: { values: [30, 45, 60, 90], default: 45 },
    revealRoles: { values: ['yes', 'no'], default: 'yes', labels: { yes: { ar: 'نعم — يُكشف دور من يخرج', en: 'Yes — reveal role on death' }, no: { ar: 'لا — حتى النهاية', en: 'No — keep secret until the end' } } },
  },

  init({ players, options, now, prev }) {
    const n = players.length;
    const deck = [...Array(mafiaCount(n)).fill('mafia'), 'doctor', 'detective'];
    while (deck.length < n) deck.push('citizen');
    const sh = shuffle(deck);
    const roles = Object.fromEntries(players.map((p, i) => [p, sh[i]]));
    const st = {
      players: [...players], roles, alive: [...players], deaths: [], day: 0, seen: [],
      opt: { discussionSeconds: options.discussionSeconds ?? 120, nightSeconds: options.nightSeconds ?? 45, voteSeconds: options.voteSeconds ?? 45, revealRoles: (options.revealRoles ?? 'yes') === 'yes' },
      night: null, lastSaved: null, inspections: [], morning: null, votes: {}, readyVote: [], verdict: null,
      winnerTeam: null, points: {}, round: (prev?.round ?? 0) + 1,
      counts: { mafia: mafiaCount(n), doctor: 1, detective: 1, citizen: n - mafiaCount(n) - 2 },
    };
    setPhase(st, 'roles', now, ROLES_S);
    return st;
  },

  action(st, userId, p, now) {
    if (!st.players.includes(userId)) return { error: 'not_player' };
    const me = st.roles[userId];
    const isAlive = st.alive.includes(userId);
    if (p?.type === 'seen') {
      if (st.phase !== 'roles') return { error: 'not_now' };
      if (!st.seen.includes(userId)) st.seen.push(userId);
      if (st.players.every(x => st.seen.includes(x))) startNight(st, now);
      return { ok: true };
    }
    if (!isAlive) return { error: 'dead' };
    const target = p?.target;
    const tAlive = st.alive.includes(target);
    switch (p?.type) {
      case 'kill':
        if (st.phase !== 'night') return { error: 'not_now' };
        if (me !== 'mafia') return { error: 'not_allowed' };
        if (!tAlive || st.roles[target] === 'mafia') return { error: 'bad_target' };
        st.night.kills[userId] = target; break;
      case 'save':
        if (st.phase !== 'night') return { error: 'not_now' };
        if (me !== 'doctor') return { error: 'not_allowed' };
        if (!tAlive || target === st.lastSaved) return { error: 'bad_target' };
        st.night.save = target; break;
      case 'inspect':
        if (st.phase !== 'night') return { error: 'not_now' };
        if (me !== 'detective') return { error: 'not_allowed' };
        if (st.night.inspect) return { error: 'used' };
        if (!tAlive || target === userId) return { error: 'bad_target' };
        st.night.inspect = target; break;
      case 'ready_vote':
        if (st.phase !== 'day') return { error: 'not_now' };
        if (!st.readyVote.includes(userId)) st.readyVote.push(userId);
        if (st.readyVote.filter(x => st.alive.includes(x)).length > alive(st).length / 2) { st.votes = {}; setPhase(st, 'vote', now, st.opt.voteSeconds); }
        return { ok: true };
      case 'vote':
        if (st.phase !== 'vote') return { error: 'not_now' };
        if (target !== 'skip' && (!tAlive || target === userId)) return { error: 'bad_target' };
        st.votes[userId] = target;
        if (alive(st).every(x => st.votes[x])) resolveVote(st, now);
        return { ok: true };
      default: return { error: 'bad_action' };
    }
    if (nightDone(st)) resolveNight(st, now);
    return { ok: true };
  },

  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    switch (st.phase) {
      case 'roles': startNight(st, now); return true;
      case 'night': resolveNight(st, now); return true;
      case 'morning': st.readyVote = []; setPhase(st, 'day', now, st.opt.discussionSeconds); return true;
      case 'day': st.votes = {}; setPhase(st, 'vote', now, st.opt.voteSeconds); return true;
      case 'vote': resolveVote(st, now); return true;
      case 'verdict': startNight(st, now); return true;
    }
    return false;
  },

  // الخروج = الموت (يُكشف دوره حسب الإعداد) ثم فحص الفوز
  playerLeft(st, userId, now) {
    if (st.phase === 'result' || !st.alive.includes(userId)) return false;
    kill(st, userId, 'left');
    if (st.night) { delete st.night.kills[userId]; }
    delete st.votes[userId];
    endOrContinue(st, now, () => {
      if (st.phase === 'night' && nightDone(st)) resolveNight(st, now);
      if (st.phase === 'vote' && alive(st).every(x => st.votes[x])) resolveVote(st, now);
    });
    return true;
  },

  view(st, userId) {
    const done = st.phase === 'result';
    const role = userId ? st.roles[userId] : null;
    const reveal = (d) => (done || st.opt.revealRoles ? d.role : null);
    const v = {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, day: st.day, round: st.round, players: st.players,
      alive: st.alive, counts: st.counts, seen: st.seen, opt: st.opt,
      deaths: st.deaths.map(d => ({ id: d.id, cause: d.cause, day: d.day, role: reveal(d) })),
      morning: st.phase === 'morning' || st.phase === 'day' ? st.morning && { ...st.morning, role: st.morning.died && (st.opt.revealRoles ? st.roles[st.morning.died] : null) } : null,
      readyVote: st.phase === 'day' ? st.readyVote : [],
      votes: st.phase === 'vote' || st.phase === 'verdict' ? (st.phase === 'vote' ? st.votes : st.verdict.votes) : {}, // التصويت النهاري علني
      verdict: st.phase === 'verdict' ? { ...st.verdict, role: st.verdict.out && st.opt.revealRoles ? st.roles[st.verdict.out] : null } : null,
      myRole: role, amAlive: userId ? st.alive.includes(userId) : false,
    };
    // معلومات خاصة حسب الدور فقط
    if (role === 'mafia') {
      v.team = st.players.filter(p => st.roles[p] === 'mafia');
      if (st.phase === 'night') v.mafiaKills = st.night.kills;
    }
    if (role === 'doctor') { v.lastSaved = st.lastSaved; if (st.phase === 'night') v.mySave = st.night.save; }
    if (role === 'detective') { v.inspections = st.inspections.filter(i => i.by === userId); if (st.phase === 'night') v.myInspect = st.night.inspect; }
    if (done) Object.assign(v, { roles: st.roles, winnerTeam: st.winnerTeam, points: st.points, allInspections: st.inspections });
    return v;
  },

  isFinished: (st) => st.phase === 'result',
  result(st) {
    const mafia = st.players.filter(p => st.roles[p] === 'mafia'), town = st.players.filter(p => st.roles[p] !== 'mafia');
    const w = st.winnerTeam === 'mafia' ? mafia : town;
    return { winners: w, losers: w === mafia ? town : mafia, draw: false, reason: st.winnerTeam, points: st.points };
  },
};
