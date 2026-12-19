// المزاد الأعمى — مزايدات سرية على أغراض بقيمة مجهولة. الأغنى في النهاية يفوز.
import { base, active, go, finishByPoints, pointsResult, allIn } from './framework/social.js';
import { shuffle, rand } from './util.js';
import { AUCTION_ITEMS } from './data/group2.js';
const BID_S = 20, REVEAL_S = 6, BUDGET = 1000;

function startRound(st, now) {
  st.index++;
  const it = st.deck[st.index - 1];
  st.item = { ...it, value: it.range[0] + rand(it.range[1] - it.range[0] + 1) };
  st.bids = {}; st.bidAt = {};
  go(st, 'bid', now, BID_S);
}
function resolve(st, now) {
  const entries = Object.entries(st.bids).filter(([, b]) => b > 0).sort((x, y) => y[1] - x[1] || st.bidAt[x[0]] - st.bidAt[y[0]]);
  const win = entries[0];
  st.last = { item: st.item, bids: st.bids, winner: win?.[0] ?? null, paid: win?.[1] ?? 0 };
  if (win) { st.cash[win[0]] -= win[1]; (st.items[win[0]] ??= []).push({ e: st.item.e, name: st.item.name, value: st.item.value, paid: win[1] }); }
  for (const id of st.players) st.points[id] = Math.round(worth(st, id) / 100);
  go(st, 'reveal', now, REVEAL_S);
}
const worth = (st, id) => st.cash[id] + (st.items[id] ?? []).reduce((a, x) => a + x.value, 0);

export default {
  minPlayers: 2, maxPlayers: 10, rematch: 'host',
  options: { items: { values: [5, 8, 10], default: 8 } },
  init({ players, options, now, prev }) {
    const st = { ...base(players, options, prev), index: 0, total: options.items ?? 8, deck: shuffle(AUCTION_ITEMS).slice(0, options.items ?? 8),
      cash: Object.fromEntries(players.map(p => [p, BUDGET])), items: {}, bids: {}, bidAt: {}, item: null, last: null };
    startRound(st, now); return st;
  },
  action(st, userId, p, now) {
    if (st.left.includes(userId)) return { error: 'not_player' };
    if (p?.type !== 'bid' || st.phase !== 'bid') return { error: 'not_now' };
    const b = Number(p.amount);
    if (!Number.isInteger(b) || b < 0 || b > st.cash[userId]) return { error: 'bad_choice' };
    if (userId in st.bids) return { error: 'already_picked' };
    st.bids[userId] = b; st.bidAt[userId] = now;
    if (allIn(st, st.bids)) resolve(st, now);
    return { ok: true };
  },
  tick(st, now) {
    if (!st.deadline || now < st.deadline) return false;
    if (st.phase === 'bid') resolve(st, now);
    else if (st.phase === 'reveal') { if (st.index >= st.total) finishByPoints(st, 'worth'); else startRound(st, now); }
    return true;
  },
  playerLeft(st, userId) {
    if (st.phase === 'finished' || st.left.includes(userId)) return false;
    st.left.push(userId);
    if (active(st).length < 2) finishByPoints(st, 'abandoned');
    return true;
  },
  // القيمة الحقيقية والمزايدات سرية حتى الكشف. رصيد كل لاعب معروف (مثل المزاد الحقيقي)
  view(st, userId) {
    const rev = st.phase !== 'bid';
    return {
      phase: st.phase, deadline: st.deadline, phaseMs: st.phaseMs, index: st.index, total: st.total, players: st.players, left: st.left, points: st.points, winners: st.winners, reason: st.reason,
      item: st.item ? { e: st.item.e, name: st.item.name, range: st.item.range, ...(rev ? { value: st.item.value } : {}) } : null,
      cash: st.cash, owned: Object.fromEntries(Object.entries(st.items).map(([id, l]) => [id, l.map(x => (rev || id === userId ? x : { e: x.e }))])),
      bidders: Object.keys(st.bids), myBid: userId ? st.bids[userId] ?? null : null,
      last: rev ? st.last : null, worth: st.phase === 'finished' ? Object.fromEntries(st.players.map(id => [id, worth(st, id)])) : null,
    };
  },
  isFinished: (st) => st.phase === 'finished',
  result: pointsResult,
};
