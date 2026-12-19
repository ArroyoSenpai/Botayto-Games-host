// حساب المكافآت — على الخادم فقط، من نتيجة يحددها محرّك اللعبة. العميل لا يرسل أي نقاط أو عملات.
export const REWARD = { play: 5, loss: 5, draw: 8, win: 20, pointCoin: 1, maxPointCoins: 30, xpBase: 10, xpWin: 15 };

// cfg: إعدادات الاقتصاد من لوحة الإدارة، multiplier: مضاعف فعالية نشطة (1–5)
export function computeRewards({ players, winners = [], losers = [], draw = false, points = {} }, cfg = REWARD, multiplier = 1) {
  const R = { ...REWARD, ...(cfg ?? {}) };
  const mult = Math.min(5, Math.max(1, Number(multiplier) || 1));
  const out = {};
  for (const id of players) {
    const res = draw ? 'draw' : winners.includes(id) ? 'win' : losers.includes(id) ? 'loss' : 'play';
    const pts = Math.max(0, Math.floor(Number(points?.[id]) || 0));
    const base = (res === 'win' ? R.win : res === 'draw' ? R.draw : res === 'loss' ? (R.loss ?? R.play) : R.play) + Math.min(R.maxPointCoins, pts * R.pointCoin);
    const coins = Math.max(0, Math.round(base * mult));
    const xp = Math.max(0, R.xpBase + (res === 'win' ? R.xpWin : 0) + Math.min(50, pts * 2));
    out[id] = { result: res, points: pts, coins, xp, multiplier: mult };
  }
  return out;
}

// المستوى من الخبرة: كل مستوى يحتاج 100 × رقمه
export function levelOf(xp) {
  let lvl = 1, need = 100, left = xp;
  while (left >= need) { left -= need; lvl++; need = 100 * lvl; }
  return { level: lvl, into: left, need };
}
