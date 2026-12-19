// القيم الافتراضية لنظام التقدم (كلها قابلة للتعديل من لوحة الإدارة)
export const PROG_DEFAULTS = {
  levels: { coinPerLevel: 40, boxEvery: 5, box: 'box-rare' },
  daily7: { bonusCoins: 100, box: 'box-rare' },
  vip: { enabled: true, price: 3000, days: 30 },
  pass: { premiumMode: 'vip', premiumPrice: 1500, tiers: 30, spPerTier: 100, spPlay: 10, spWin: 15, seasonDays: 30 },
};
const O = (id, itemId, price, extra = {}) => ({ id, itemId, price, stock: null, perUser: null, vipOnly: false, active: true, ...extra });
export const SHOP_DEFAULTS = [
  O('s-box-basic', 'box-basic', 150), O('s-box-rare', 'box-rare', 450), O('s-box-frame', 'box-frame', 700),
  O('s-frame-neon', 'frame-neon', 300), O('s-frame-mint', 'frame-mint', 300), O('s-frame-sunset', 'frame-sunset', 900), O('s-frame-ice', 'frame-ice', 900),
  O('s-frame-fire', 'frame-fire', 2500), O('s-frame-galaxy', 'frame-galaxy', 2500), O('s-frame-gold', 'frame-gold', 8000),   // إطار VIP يأتي مع الاشتراك تلقائياً (لا يُباع)
  O('s-frame-ocean', 'frame-ocean', 300), O('s-frame-forest', 'frame-forest', 300), O('s-frame-rose', 'frame-rose', 300), O('s-frame-steel', 'frame-steel', 350),
  O('s-frame-aurora', 'frame-aurora', 1000), O('s-frame-candy', 'frame-candy', 900), O('s-frame-lava', 'frame-lava', 1000), O('s-frame-cyber', 'frame-cyber', 900),
  O('s-frame-rainbow', 'frame-rainbow', 3000), O('s-frame-thunder', 'frame-thunder', 2800), O('s-frame-sakura', 'frame-sakura', 2600), O('s-frame-toxic', 'frame-toxic', 2600),
  O('s-frame-diamond', 'frame-diamond', 9000), O('s-frame-phoenix', 'frame-phoenix', 9000), O('s-frame-royal', 'frame-royal', 8500), O('s-frame-botayto', 'frame-botayto', 10000),
  O('s-title-night-hero', 'title-night-hero', 800), O('s-title-point-hunter', 'title-point-hunter', 800), O('s-title-chaos-king', 'title-chaos-king', 2000), O('s-title-mastermind', 'title-mastermind', 2000),
  O('s-title-unbeatable', 'title-unbeatable', 5000), O('s-title-sultan', 'title-sultan', 6000), O('s-title-server-legend', 'title-server-legend', 5000), O('s-title-potato-king', 'title-potato-king', 15000),
  O('s-neon-ninja', 'neon-ninja', 800, { perUser: 1 }), O('s-moon-fox', 'moon-fox', 800, { perUser: 1 }), O('s-void-samurai', 'void-samurai', 3000, { perUser: 1, stock: 50 }),
];
// ألقاب المستويات
export const LEVEL_TITLES = [
  { level: 1, id: 'rookie', ar: 'مبتدئ', en: 'Rookie' }, { level: 5, id: 'player', ar: 'لاعب', en: 'Player' }, { level: 10, id: 'pro', ar: 'محترف', en: 'Pro' },
  { level: 20, id: 'elite', ar: 'نخبة', en: 'Elite' }, { level: 30, id: 'legend', ar: 'أسطورة', en: 'Legend' }, { level: 50, id: 'immortal', ar: 'خالد', en: 'Immortal' },
];
