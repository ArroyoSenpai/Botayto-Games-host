// الإنجازات: عامة + لكل لعبة (تُولّد تلقائياً لكل لعبة جاهزة، بما فيها الألعاب المستقبلية) + نادرة وسرية
// كل إنجاز يُقيَّم من العدادات المخزنة في الخادم فقط
import { ENGINES } from '../engines/index.js';
import { GAMES } from '../games.js';
import { ITEMS } from '../economy/items.js';
import { SOLO, SOLO_PAR } from '../../../shared/solo/index.js';

const A = (id, icon, rarity, ar, en, dar, den, test, target, reward, extra = {}) => ({ id, icon, rarity, name: { ar, en }, desc: { ar: dar, en: den }, test, target, reward, ...extra });
const c = (k) => (s) => s.c[k] ?? 0;
const STATIC = [
  A('first-win', '🥇', 'common', 'أول انتصار', 'First Win', 'افز بأول مباراة', 'Win your first match', c('wins'), 1, { coins: 50, xp: 50 }),
  A('wins-10', '🏅', 'common', 'منافس', 'Contender', 'افز 10 مباريات', 'Win 10 matches', c('wins'), 10, { coins: 100, xp: 100 }),
  A('wins-50', '🎖️', 'rare', 'بطل', 'Champion', 'افز 50 مباراة', 'Win 50 matches', c('wins'), 50, { coins: 300, xp: 300 }),
  A('wins-200', '🏆', 'legendary', 'لا يُقهر', 'Unstoppable', 'افز 200 مباراة', 'Win 200 matches', c('wins'), 200, { coins: 1500, xp: 1000 }),
  A('plays-10', '🎮', 'common', 'بداية الطريق', 'Getting Started', 'العب 10 مباريات', 'Play 10 matches', c('plays'), 10, { coins: 50, xp: 50 }),
  A('plays-100', '🕹️', 'rare', 'مدمن ألعاب', 'Dedicated', 'العب 100 مباراة', 'Play 100 matches', c('plays'), 100, { coins: 250, xp: 250 }),
  A('plays-500', '👾', 'epic', 'محارب قديم', 'Veteran', 'العب 500 مباراة', 'Play 500 matches', c('plays'), 500, { coins: 800, xp: 600 }),
  A('explorer', '🧭', 'rare', 'مستكشف', 'Explorer', 'العب 8 ألعاب مختلفة', 'Play 8 different games', (s) => s.gamesPlayed, 8, { coins: 200, xp: 150 }),
  A('globetrotter', '🌍', 'epic', 'جرّب كل شيء', 'Globetrotter', 'العب 20 لعبة مختلفة', 'Play 20 different games', (s) => s.gamesPlayed, 20, { coins: 600, xp: 400 }),
  A('level-5', '⭐', 'common', 'صاعد', 'Rising', 'وصل للمستوى 5', 'Reach level 5', (s) => s.level, 5, { coins: 100 }),
  A('level-10', '🌟', 'rare', 'نجم', 'Star', 'وصل للمستوى 10', 'Reach level 10', (s) => s.level, 10, { coins: 300 }),
  A('level-25', '💫', 'epic', 'نجم ساطع', 'Superstar', 'وصل للمستوى 25', 'Reach level 25', (s) => s.level, 25, { coins: 1000 }),
  A('first-pull', '🎰', 'common', 'أول سحبة', 'First Pull', 'اسحب أول شخصية', 'Make your first pull', c('pulls'), 1, { coins: 20 }),
  A('collector', '🎴', 'rare', 'جامع', 'Collector', 'اجمع 10 شخصيات مختلفة', 'Collect 10 different characters', (s) => s.uniqueChars, 10, { coins: 300, xp: 200 }),
  A('completionist', '📚', 'legendary', 'المجموعة الكاملة', 'Completionist', `اجمع كل الشخصيات الأساسية (${ITEMS.length})`, `Collect all ${ITEMS.length} base characters`, (s) => s.uniqueBase, ITEMS.length, { coins: 3000, xp: 2000 }),
  A('legendary-owner', '🐉', 'epic', 'صاحب أسطورة', 'Legend Owner', 'احصل على شخصية أسطورية', 'Get a legendary character', c('legendaries'), 1, { coins: 200 }),
  A('box-opener', '🎁', 'common', 'فاتح الصناديق', 'Unboxer', 'افتح 5 صناديق', 'Open 5 boxes', c('boxes'), 5, { coins: 80 }),
  A('trader', '🤝', 'rare', 'تاجر', 'Trader', 'أكمل أول تبادل', 'Complete a trade', c('trades'), 1, { coins: 100, xp: 50 }),
  A('merchant', '💰', 'rare', 'رجل أعمال', 'Merchant', 'بِع 5 عناصر في السوق', 'Sell 5 items on the market', c('sales'), 5, { coins: 200, xp: 100 }),
  A('streak-7', '🔥', 'rare', 'ملتزم', 'Committed', 'سلسلة دخول 7 أيام', '7-day login streak', c('bestStreak'), 7, { coins: 200 }),
  A('streak-30', '☄️', 'legendary', 'وفي', 'Loyal', 'سلسلة دخول 30 يوماً', '30-day login streak', c('bestStreak'), 30, { coins: 1500, xp: 800 }),
  A('missions-20', '📋', 'rare', 'منجز', 'Achiever', 'أكمل 20 مهمة', 'Complete 20 missions', c('missions'), 20, { coins: 300 }),
  // سرية: الوصف مخفي حتى تُفتح
  A('lucky', '🍀', 'legendary', 'محظوظ', 'Lucky', 'شخصية أسطورية من سحبة واحدة', 'A legendary from a single pull', c('luckyPull'), 1, { coins: 500 }, { secret: true }),
  A('dragon-slayer', '🗡️', 'epic', 'قاتل التنانين', 'Dragon Slayer', 'اهزم زعيماً على الصعوبة الصعبة', 'Defeat a boss on hard', c('bossHard'), 1, { coins: 400, xp: 300 }, { secret: true }),
  A('high-roller', '🎲', 'epic', 'المقامر الكبير', 'High Roller', 'أنهِ الروليت بـ 5000 رقاقة أو أكثر', 'Finish roulette with 5000+ chips', c('rouletteBig'), 1, { coins: 300 }, { secret: true }),
  A('photo-finish', '🏁', 'rare', 'خط النهاية', 'Photo Finish', 'افز بسباق مباشر', 'Win a live race', c('wins:g:live-race'), 1, { coins: 150 }, { secret: true }),
];

/** إنجاز "سيد اللعبة" لكل لعبة لها محرك (يشمل أي لعبة تُضاف مستقبلاً تلقائياً) */
function perGame() {
  return GAMES.filter(g => ENGINES[g.id] && g.id !== 'sync-test' && !g.page).map(g => A(`master-${g.id}`, '👑', 'rare', `سيد ${g.name.ar}`, `${g.name.en} Master`,
    `افز 10 مرات في ${g.name.ar}`, `Win 10 times in ${g.name.en}`, (s) => s.c['wins:g:' + g.id] ?? 0, 10, { coins: 150, xp: 100 }, { game: g.id }));
}
// SOLO GAMES: إنجازات عامة + «خبير» لكل لعبة فردية (نتيجة ≥ النتيجة الجيدة للعبة)
const soloPlayed = (s) => Object.keys(s.c).filter(k => k.startsWith('solo:plays:g:')).length;
const SOLO_STATIC = [
  A('solo-first', '🕹️', 'common', 'لاعب فردي', 'Solo Starter', 'العب أول لعبة فردية', 'Play your first solo game', c('solo:plays'), 1, { coins: 30, xp: 30 }),
  A('solo-50', '🎯', 'rare', 'محترف الفردي', 'Solo Pro', 'العب 50 جولة فردية', 'Play 50 solo rounds', c('solo:plays'), 50, { coins: 250, xp: 200 }),
  A('solo-explorer', '🗺️', 'rare', 'جرّب الفردي', 'Solo Explorer', 'العب 8 ألعاب فردية مختلفة', 'Play 8 different solo games', soloPlayed, 8, { coins: 200, xp: 150 }),
  A('solo-daily', '📅', 'common', 'تحدي اليوم', 'Daily Challenger', 'أكمل كل تحديات اليوم الفردية', 'Complete all daily solo challenges', c('solo:dailyAll'), 1, { coins: 100, xp: 80 }),
];
const soloMasters = () => Object.values(SOLO).map(g => A(`solo-ace-${g.meta.id.slice(5)}`, '💎', 'rare', `خبير ${g.meta.name.ar}`, `${g.meta.name.en} Ace`,
  `حقق ${SOLO_PAR[g.meta.id]} نقطة في ${g.meta.name.ar}`, `Score ${SOLO_PAR[g.meta.id]} in ${g.meta.name.en}`, (s) => s.c['solo:best:g:' + g.meta.id] ?? 0, SOLO_PAR[g.meta.id] ?? 100, { coins: 120, xp: 80 }, { solo: g.meta.id }));
export const achievements = () => [...STATIC, ...perGame(), ...SOLO_STATIC, ...soloMasters()];
export const achievementById = (id) => achievements().find(a => a.id === id);
