// كتالوج الشخصيات القابلة للجمع (شخصيات أصلية من تصميم المنصة)
export const RARITIES = ['common', 'rare', 'epic', 'legendary'];
export const RARITY_INFO = {
  common: { ar: 'عادي', en: 'Common', color: '#94a3b8' },
  rare: { ar: 'نادر', en: 'Rare', color: '#38bdf8' },
  epic: { ar: 'ملحمي', en: 'Epic', color: '#a855f7' },
  legendary: { ar: 'أسطوري', en: 'Legendary', color: '#f59e0b' },
};
const I = (id, rarity, icon, ar, en, power) => ({ id, rarity, icon, name: { ar, en }, power, category: 'character', stackable: true });
export const ITEMS = [
  I('pixel-cat', 'common', '🐱', 'قط البكسل', 'Pixel Cat', 10), I('dune-runner', 'common', '🏃', 'عدّاء الكثبان', 'Dune Runner', 11),
  I('tea-mage', 'common', '🫖', 'ساحر الشاي', 'Tea Mage', 12), I('robo-chick', 'common', '🐤', 'صوص آلي', 'Robo Chick', 10),
  I('cactus-knight', 'common', '🌵', 'فارس الصبار', 'Cactus Knight', 13), I('pearl-diver', 'common', '🐚', 'غوّاص اللؤلؤ', 'Pearl Diver', 12),
  I('lantern-kid', 'common', '🏮', 'فتى الفانوس', 'Lantern Kid', 11), I('snack-golem', 'common', '🍪', 'غولم البسكويت', 'Snack Golem', 14),
  I('neon-ninja', 'rare', '🥷', 'نينجا النيون', 'Neon Ninja', 22), I('falcon-scout', 'rare', '🦅', 'كشّاف الصقر', 'Falcon Scout', 24),
  I('storm-archer', 'rare', '🏹', 'رامي العاصفة', 'Storm Archer', 23), I('gear-smith', 'rare', '⚙️', 'حدّاد التروس', 'Gear Smith', 21),
  I('moon-fox', 'rare', '🦊', 'ثعلب القمر', 'Moon Fox', 25), I('sand-wizard', 'rare', '🧙', 'ساحر الرمال', 'Sand Wizard', 24),
  I('crystal-sentinel', 'epic', '💎', 'حارس الكريستال', 'Crystal Sentinel', 40), I('void-samurai', 'epic', '⚔️', 'ساموراي الفراغ', 'Void Samurai', 42),
  I('thunder-oryx', 'epic', '🦌', 'مها الرعد', 'Thunder Oryx', 41), I('plasma-dj', 'epic', '🎧', 'دي جي البلازما', 'Plasma DJ', 38),
  I('dragon-of-dunes', 'legendary', '🐉', 'تنين الكثبان', 'Dragon of the Dunes', 70), I('star-sultan', 'legendary', '👑', 'سلطان النجوم', 'Star Sultan', 72),
  I('phoenix-core', 'legendary', '🔥', 'نواة العنقاء', 'Phoenix Core', 75),
];

// ---------- الفئات ----------
export const CATEGORIES = {
  character: { ar: 'شخصيات', en: 'Characters', icon: '🎴' },
  frame: { ar: 'إطارات', en: 'Frames', icon: '🖼️' },
  box: { ar: 'صناديق', en: 'Boxes', icon: '🎁' },
};
// الإطارات: شكلية فقط وغير قابلة للتكديس (نسخة واحدة لكل لاعب)
const F = (id, rarity, ar, en, c1, c2, extra = {}) => ({ id, rarity, icon: '🖼️', name: { ar, en }, category: 'frame', stackable: false, frame: { c1, c2, glow: rarity === 'legendary' || rarity === 'epic' }, ...extra });
export const FRAMES = [
  F('frame-neon', 'common', 'إطار النيون', 'Neon Frame', '#8b5cf6', '#3b82f6'),
  F('frame-mint', 'common', 'إطار النعناع', 'Mint Frame', '#10b981', '#34d399'),
  F('frame-sunset', 'rare', 'إطار الغروب', 'Sunset Frame', '#f97316', '#ec4899'),
  F('frame-ice', 'rare', 'إطار الجليد', 'Ice Frame', '#67e8f9', '#e0f2fe'),
  F('frame-fire', 'epic', 'إطار النار', 'Fire Frame', '#ef4444', '#facc15'),
  F('frame-galaxy', 'epic', 'إطار المجرة', 'Galaxy Frame', '#6366f1', '#d946ef'),
  F('frame-gold', 'legendary', 'الإطار الذهبي', 'Golden Frame', '#f59e0b', '#fde68a'),
  F('frame-vip', 'legendary', 'إطار VIP', 'VIP Frame', '#fbbf24', '#a855f7', { vipOnly: true }),
  F('frame-season1', 'epic', 'إطار الموسم', 'Season Frame', '#22d3ee', '#a78bfa', { passOnly: true }),
];
// الصناديق: تُفتح مرة واحدة وتُستهلك. المحتوى يُحدد في الخادم
const X = (id, rarity, icon, ar, en, contents) => ({ id, rarity, icon, name: { ar, en }, category: 'box', stackable: true, contents });
export const BOXES = [
  X('box-basic', 'common', '📦', 'صندوق عادي', 'Basic Box', { pool: 'character', rates: { common: 70, rare: 25, epic: 5, legendary: 0 }, coins: [20, 60] }),
  X('box-rare', 'rare', '🎁', 'صندوق نادر', 'Rare Box', { pool: 'character', rates: { common: 30, rare: 50, epic: 17, legendary: 3 }, coins: [50, 150] }),
  X('box-frame', 'epic', '🧧', 'صندوق الإطارات', 'Frame Box', { pool: 'frame', rates: { common: 50, rare: 32, epic: 15, legendary: 3 }, coins: [0, 0] }),
];
let CUSTOM = [];
/** عناصر أضافتها الإدارة (تُحفظ في قاعدة البيانات) */
export function setCustomItems(list) { CUSTOM = Array.isArray(list) ? list : []; }
export const customItems = () => CUSTOM;
export const allItems = () => [...ITEMS, ...FRAMES, ...BOXES, ...CUSTOM];
export const itemById = (id) => allItems().find(i => i.id === id);
/** شخصيات السحب = المدمجة + المخصصة من فئة الشخصيات */
export const gachaPool = () => [...ITEMS, ...CUSTOM.filter(i => i.category === 'character' && !i.disabled)];
