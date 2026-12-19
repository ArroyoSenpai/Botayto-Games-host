// التخريب السري — مهمات: القائد يختار فريقاً، تصويت علني، ثم بطاقات سرية (نجاح/تخريب).
// مستوحاة من آلية "المقاومة": 3 مهمات ناجحة = فوز الفريق، 3 فاشلة أو 5 رفضات متتالية = فوز المخربين.
import { base, active, go, allIn } from './framework/social.js';
import { shuffle } from './util.js';
const SABS = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 };
const SIZES = { 5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [2, 3, 3, 4, 4], 8: [3, 4, 4, 5, 5], 9: [3, 4, 4, 5, 5], 10: [3, 4, 4, 5, 5] };
const ROLES_S = 12, VOTE_S = 30, MISSION_S = 30, RESULT_S = 7;
const needFails = (st) => (st.mission === 3 && st.players.length >= 7 ? 2 : 1);

export default {
  minPlayers: 5, maxPlayers: 10, rematch: 'host',
  options: { discussSeconds: { values: [60, 90, 120], default: 60 } },
  init({ players, options, now, prev }) {
    const sh = shuffle(players);
    const sabs = sh.slice(0, SABS[players.length]);
    const st = { ...base(players, options, prev), sabs, order: shuffle(players), leader: 0, mission: 0, results: [], rejects: 0, team: [], votes: {}, cards: {}, seen: [], lastVote: null, lastMission: null, winnerTeam: null, proposeMs: options.discussSeconds ?? 60 };
    go(st, 'roles', now, ROLES_S); return st;
  },
  action(st, userId, p, now) {
    if (!st.players.includes(userId) || st.left.includes(userId)) return { error: 'not_player' };
    switch (p?.type) {
      case 'seen':
        if (st.phase !== 'roles') return { error: 'not_now' };
        if (!st.seen.includes(userId)) st.seen.push(userId);
        if (active(st).every(x => st.seen.includes(x))) propose(st, now);
        return { ok: true };
      case 'propose': {
        if (st.phase !== 'propose') return { error: 'not_now' };
        if (leaderOf(st) !== userId) return { error: 'not_allowed' };
        const team = [...new Set((Array.isArray(p.team) ? p.team : []).map(String))];
        if (team.length !== size(st) || !team.every(x => active(st).includes(x))) return { error: 'bad_choice' };
        st.team = team; st.votes = {}; go(st, 'vote', now, VOTE_S); return { ok: true };
      }
      case 'vote':
        if (st.phase !== 'vote') return { error: 'not_now' };
        st.votes[userId] = !!p.approve;
        if (allIn(st, st.votes)) resolveVote(st, now);
        return { ok: true };
      case 'card': {
        if (st.phase !== 'mission') return { error: 'not_now' };
        if (!st.team.includes(userId)) return { error: 'not_allowed' };
        if (userId in st.cards) return { error: 'already_picked' };
        // أعضاء الفريق الأوفياء لا يمكنهم التخريب — يتحقق الخادم من الدور
        if (p.card === 'sabotage' && !st.sabs.includes(userId)) return { error: 'not_allowed' };
        if (!['success', 'sabotage'].includes(p.card)) return { error: 'bad_choice' };
        st.cards[userId] = p.card;
        if (st.team.every(x => x in st.cards || st.left.includes(x))) resolveMission(st, now);
        return { ok: true };
      }
    }
    return { error: 'bad_action' };
  },
  tick(st, now) {
    if (st.phase === 'finished' || !st.deadline || now < st.deadline) return false;
    switch (st.phase) {
      case 'roles': propose(st, now); break;
      case 'propose': { // انتهى وقت القائد: فريق عشوائي
        st.team = shuffle(active(st)).slice(0, size(st)); st.votes = {}; go(st, 'vote', now, VOTE_S); break; }
      case 'vote': resolveVote(st, now); break;
      case 'mission': for (const x of st.team) st.cards[x] ??= 'success'; resolveMission(st, now); break;
      case 'missionResult': if (!checkEnd(st)) { st.leader++; propose(st, now); } break;
    }
    return true;
  },
  playerLeft(st, userId, now) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    if (active(st).length < 3) { st.phase = 'finished'; st.deadline = null; st.reason = 'abandoned'; return true; }
    if (st.phase === 'vote' && allIn(st, st.votes)) resolveVote(st, now);
    if (st.phase === 'mission' && st.team.every(x => x in st.cards || st.left.includes(x))) resolveMission(st, now);
    if (st.phase === 'propose' && leaderOf(st) === userId) { st.leader++; propose(st, now); }
    return true;
  },
  view(st, userId) {
    const isSab = st.sabs.includes(userId), done = st.phase === 'finished';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, players: st.players, left: st.left, order: st.order, seen: st.seen,
      role: userId && st.players.includes(userId) ? (isSab ? 'saboteur' : 'loyal') : null,
      sabTeam: isSab || done ? st.sabs : null, sabCount: st.sabs.length,
      leader: leaderOf(st), mission: st.mission, sizes: SIZES[st.players.length], size: size(st), needFails: needFails(st), results: st.results, rejects: st.rejects,
      team: st.team, voted: Object.keys(st.votes), myVote: userId in st.votes ? st.votes[userId] : null,
      played: Object.keys(st.cards), myCard: st.cards[userId] ?? null,
      lastVote: st.lastVote, lastMission: st.lastMission, // التصويت علني بعد انتهائه، وبطاقات المهمة: العدد فقط
      winnerTeam: st.winnerTeam, reason: st.reason,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    if (st.reason === 'abandoned') return { winners: [], losers: [], draw: true, reason: 'abandoned', points: {} };
    const sab = st.sabs, loyal = st.players.filter(p => !sab.includes(p));
    const w = st.winnerTeam === 'saboteurs' ? sab : loyal;
    return { winners: w, losers: w === sab ? loyal : sab, draw: false, reason: st.reason, points: Object.fromEntries(w.map(p => [p, 3])) };
  },
};
const leaderOf = (st) => { const a = st.order.filter(p => !st.left.includes(p)); return a[st.leader % a.length]; };
const size = (st) => SIZES[st.players.length][st.mission];
function propose(st, now) { st.team = []; st.votes = {}; st.cards = {}; go(st, 'propose', now, st.proposeMs); }
function resolveVote(st, now) {
  const yes = Object.values(st.votes).filter(Boolean).length;
  const approved = yes > active(st).length / 2;
  st.lastVote = { team: st.team, votes: { ...st.votes }, approved, leader: leaderOf(st) };
  if (approved) { st.rejects = 0; st.cards = {}; go(st, 'mission', now, MISSION_S); return; }
  st.rejects++;
  if (st.rejects >= 5) { st.winnerTeam = 'saboteurs'; st.reason = 'rejects'; st.phase = 'finished'; st.deadline = null; return; }
  st.leader++; propose(st, now);
}
function resolveMission(st, now) {
  const fails = Object.values(st.cards).filter(c => c === 'sabotage').length;
  const ok = fails < needFails(st);
  st.results.push(ok ? 'success' : 'fail');
  st.lastMission = { mission: st.mission, team: st.team, fails, ok };
  st.mission++;
  go(st, 'missionResult', now, RESULT_S);
  checkEnd(st, true);
}
function checkEnd(st, soft = false) {
  const s = st.results.filter(r => r === 'success').length, f = st.results.filter(r => r === 'fail').length;
  if (s >= 3 || f >= 3) {
    if (soft) return false; // اعرض نتيجة المهمة أولاً، وينتهي في الـ tick التالي
    st.winnerTeam = s >= 3 ? 'loyal' : 'saboteurs'; st.reason = s >= 3 ? 'missions' : 'sabotage'; st.phase = 'finished'; st.deadline = null; return true;
  }
  return false;
}
