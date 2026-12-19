// القيم الافتراضية لنظام التقدم (كلها قابلة للتعديل من لوحة الإدارة)
export const PROG_DEFAULTS = {
  levels: { coinPerLevel: 40, boxEvery: 5, box: 'box-rare' },
  daily7: { bonusCoins: 100, box: 'box-rare' },
  vip: { enabled: true, price: 3000, days: 30 },
  pass: { premiumPrice: 1500, tiers: 30, spPerTier: 100, spPlay: 10, spWin: 15, seasonDays: 30 },
};
const O = (id, itemId, price, extra = {}) => ({ id, itemId, price, stock: null, perUser: null, vipOnly: false, active: true, ...extra });
export const SHOP_DEFAULTS = [
  O('s-box-basic', 'box-basic', 150), O('s-box-rare', 'box-rare', 450), O('s-box-frame', 'box-frame', 700),
  O('s-frame-neon', 'frame-neon', 300), O('s-frame-mint', 'frame-mint', 300), O('s-frame-sunset', 'frame-sunset', 900), O('s-frame-ice', 'frame-ice', 900),
  O('s-frame-fire', 'frame-fire', 2500), O('s-frame-galaxy', 'frame-galaxy', 2500), O('s-frame-gold', 'frame-gold', 8000), O('s-frame-vip', 'frame-vip', 500, { vipOnly: true }),
  O('s-neon-ninja', 'neon-ninja', 800, { perUser: 1 }), O('s-moon-fox', 'moon-fox', 800, { perUser: 1 }), O('s-void-samurai', 'void-samurai', 3000, { perUser: 1, stock: 50 }),
];
// ألقاب المستويات
export const LEVEL_TITLES = [
  { level: 1, id: 'rookie', ar: 'مبتدئ', en: 'Rookie' }, { level: 5, id: 'player', ar: 'لاعب', en: 'Player' }, { level: 10, id: 'pro', ar: 'محترف', en: 'Pro' },
  { level: 20, id: 'elite', ar: 'نخبة', en: 'Elite' }, { level: 30, id: 'legend', ar: 'أسطورة', en: 'Legend' }, { level: 50, id: 'immortal', ar: 'خالد', en: 'Immortal' },
];
