// تحدي الضغط — لعبة اختبار المزامنة (منقولة من المرحلة 2 بدون تغيير في السلوك)
export default {
  minPlayers: 1, maxPlayers: 16, options: {}, resultOnEnd: true,

  init({ players }) {
    return { counter: 0, taps: Object.fromEntries(players.map(id => [id, 0])), players, startedAt: Date.now(), lastTap: null };
  },
  action(state, userId, payload) {
    if (payload?.type !== 'tap') return { error: 'bad_action' };
    state.counter++;
    state.taps[userId] = (state.taps[userId] ?? 0) + 1;
    state.lastTap = { userId, at: Date.now() };
    return { ok: true };
  },
  view: (state) => state,
  isFinished: () => false,
  result(state) {
    const e = Object.entries(state.taps).sort((a, b) => b[1] - a[1]);
    const top = e.length && e[0][1] > 0 ? e[0][1] : null;
    const winners = top ? e.filter(x => x[1] === top).map(x => x[0]) : [];
    return { winners, losers: e.map(x => x[0]).filter(id => !winners.includes(id)), draw: winners.length !== 1, reason: 'taps' };
  },
};
