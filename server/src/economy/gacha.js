// منطق السحب: عشوائية آمنة من الخادم (crypto) + ضمانات (pity). دالة نقية تُختبر بسهولة
import crypto from 'node:crypto';
import { gachaPool, RARITIES } from './items.js';
const ITEMS_ = () => gachaPool();

export const GACHA_DEFAULTS = {
  enabled: true, cost: 100, tenCost: 900,
  rates: { common: 60, rare: 28, epic: 10, legendary: 2 },   // مجموعها 100
  pityEpic: 10,        // كل 10 سحبات: ملحمي أو أعلى مضمون
  pityLegendary: 60,   // أسطوري مضمون عند 60 سحبة بدون أسطوري
  disabledItems: [],
};

export function validateGacha(g) {
  const r = g.rates ?? {};
  if (!RARITIES.every(k => Number.isInteger(r[k]) && r[k] >= 0 && r[k] <= 100)) return 'bad_rates';
  if (RARITIES.reduce((s, k) => s + r[k], 0) !== 100) return 'rates_sum';
  for (const k of ['cost', 'tenCost']) if (!Number.isInteger(g[k]) || g[k] < 1 || g[k] > 100000) return 'bad_cost';
  if (!Number.isInteger(g.pityEpic) || g.pityEpic < 2 || g.pityEpic > 200) return 'bad_pity';
  if (!Number.isInteger(g.pityLegendary) || g.pityLegendary < 2 || g.pityLegendary > 1000) return 'bad_pity';
  if (!Array.isArray(g.disabledItems) || g.disabledItems.some(id => !ITEMS_().some(i => i.id === id))) return 'bad_items';
  for (const k of RARITIES) if (r[k] > 0 && !ITEMS_().some(i => i.rarity === k && !g.disabledItems.includes(i.id))) return 'empty_rarity';
  return null;
}

const rnd = (n) => crypto.randomInt(n);
/** pity = { sinceEpic, sinceLegendary } → { items: [itemId], pity } */
export function roll(cfg, pity, n) {
  let { sinceEpic = 0, sinceLegendary = 0 } = pity ?? {};
  const pool = (rar) => ITEMS_().filter(i => i.rarity === rar && !cfg.disabledItems.includes(i.id));
  const out = [];
  for (let k = 0; k < n; k++) {
    sinceEpic++; sinceLegendary++;
    let rar;
    if (sinceLegendary >= cfg.pityLegendary && pool('legendary').length) rar = 'legendary';
    else {
      const x = rnd(10000) / 100; let acc = 0;
      rar = RARITIES.find(r => (acc += cfg.rates[r]) > x) ?? 'common';
      if (sinceEpic >= cfg.pityEpic && (rar === 'common' || rar === 'rare')) rar = cfg.rates.epic > 0 ? 'epic' : 'legendary';
    }
    if (!pool(rar).length) rar = RARITIES.find(r => pool(r).length);
    const p = pool(rar), item = p[rnd(p.length)];
    if (rar === 'epic' || rar === 'legendary') sinceEpic = 0;
    if (rar === 'legendary') sinceLegendary = 0;
    out.push(item.id);
  }
  return { items: out, pity: { sinceEpic, sinceLegendary } };
}

export const ECON_DEFAULTS = {
  marketFeePct: 5,          // رسوم السوق تُحرق (تقلل التضخم)
  minPrice: 10, maxPrice: 1000000,
  auctionMinIncPct: 5, auctionMinHours: 1, auctionMaxHours: 72,
  tradeExpireHours: 24, maxListingsPerUser: 20,
};
