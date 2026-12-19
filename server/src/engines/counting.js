// العد التصاعدي — تعاوني/تنافسي: الرقم التالي، ولا يعد نفس اللاعب مرتين متتاليتين.
import { secs } from './util.js';
export default {
  minPlayers: 2, maxPlayers: 16, rematch: 'host',
  options: { minutes: { values: [2, 3, 5], default: 3 }, lives: { values: [2, 3, 5], default: 3 }, stallSeconds: { values: [8, 12, 20], default: 12 } },
  init({ players, options, now }) {
    const total = secs((options.minutes ?? 3) * 60);
    return { players: [...players], left: [], count: 0, lastBy: null, lastAt: now, best: 0, points: {}, lives: Object.fromEntries(players.map(p => [p, options.lives ?? 3])),
      stallMs: secs(options.stallSeconds ?? 12), endAt: now + total, phaseMs: total, deadline: now + total, stallAt: now + secs(options.stallSeconds ?? 12) + secs(3), phase: 'play', events: [], winner: null, winners: [] };
  },
  action(st, userId, p, now) {
    if (st.phase !== 'play') return { error: 'game_over' };
    if (p?.type !== 'answer') return { error: 'bad_action' };
    if (st.left.includes(userId) || st.lives[userId] <= 0) return { error: 'dead' };
    const n = Number(String(p.text ?? '').trim());
    if (!Number.isInteger(n)) return { error: 'bad_choice' };
    // إرسال متزامن لنفس الرقم الذي سبقه به لاعب آخر للتو = يُتجاهل بدون عقوبة
    if (n === st.count && st.lastBy !== userId && now - st.lastAt < 1200) return { ok: true, late: true };
    if (n !== st.count + 1 || st.lastBy === userId) {
      const why = st.lastBy === userId ? 'twice' : 'wrong';
      st.lives[userId]--; st.events.push({ type: 'break', id: userId, why, at: now, count: st.count }); trim(st);
      st.count = 0; st.lastBy = null; st.lastAt = now; st.stallAt = now + st.stallMs;
      if (st.players.filter(x => !st.left.includes(x) && st.lives[x] > 0).length < 2) end(st);
      return { ok: true, correct: false, note: why };
    }
    st.count = n; st.lastBy = userId; st.lastAt = now; st.best = Math.max(st.best, n); st.stallAt = now + st.stallMs;
    st.points[userId] = (st.points[userId] ?? 0) + 1;
    return { ok: true, correct: true };
  },
  tick(st, now) {
    if (st.phase !== 'play') return false;
    if (now >= st.endAt) { end(st); return true; }
    if (now >= st.stallAt) {
      const broke = st.count > 0;
      if (broke) { st.events.push({ type: 'stall', at: now, count: st.count }); trim(st); st.count = 0; st.lastBy = null; }
      st.stallAt = now + st.stallMs; return broke;
    }
    return false;
  },
  playerLeft(st, userId) {
    if (st.phase !== 'play' || st.left.includes(userId)) return false;
    st.left.push(userId);
    if (st.players.filter(x => !st.left.includes(x) && st.lives[x] > 0).length < 2) end(st);
    return true;
  },
  view: (st) => ({ phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, count: st.count, lastBy: st.lastBy, best: st.best, points: st.points, lives: st.lives,
    players: st.players, left: st.left, events: st.events.slice(-6), stallAt: st.stallAt, stallMs: st.stallMs, winners: st.winners }),
  isFinished: (st) => st.phase === 'finished',
  result(st) {
    const pts = Object.fromEntries(st.players.map(p => [p, st.points[p] ?? 0]));
    if (!st.winners.length) return { winners: [], losers: [], draw: true, reason: 'none', points: pts };
    return { winners: st.winners, losers: st.players.filter(p => !st.winners.includes(p)), draw: false, reason: 'points', points: pts };
  },
};
function trim(st) { if (st.events.length > 30) st.events.shift(); }
function end(st) {
  st.phase = 'finished'; st.deadline = null;
  const act = st.players.filter(p => !st.left.includes(p));
  const top = Math.max(0, ...act.map(p => st.points[p] ?? 0));
  st.winners = top > 0 ? act.filter(p => (st.points[p] ?? 0) === top) : [];
}
