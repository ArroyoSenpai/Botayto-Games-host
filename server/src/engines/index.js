// سجل محرّكات الألعاب. كل لعبة وحدة مستقلة تطبّق نفس الواجهة:
//   minPlayers, maxPlayers, options
//   init({ players, options, now, prev }) -> state         (prev = حالة المباراة السابقة عند الإعادة)
//   action(state, userId, payload, now) -> { ok } | { error }
//   tick?(state, now) -> boolean (هل تغيرت الحالة)
//   view(state, userId|null) -> ما يُرسل لهذا اللاعب فقط (لا تُرسل أسرار الآخرين)
//   isFinished(state) -> boolean
//   result(state) -> { winners: [], losers: [], draw: boolean, reason }
//   playerLeft?(state, userId, now) -> boolean
//   resultOnEnd?: true  (تُحسب النتيجة عند إنهاء المضيف للجولة)
import xo from './xo.js';
import tapRush from './tap-rush.js';
import rps from './rps.js';
import oot from './oot.js';
import spyfall from './spyfall.js';
import mafia from './mafia.js';
// المجموعة الثانية
import g2_situations from './situations.js';
import g2_two_truths from './two-truths.js';
import g2_faker from './faker.js';
import g2_split_steal from './split-steal.js';
import g2_blind_auction from './blind-auction.js';
import g2_emoji_draw from './emoji-draw.js';
import g2_blind_painter from './blind-painter.js';
import g2_ludo from './ludo.js';
import g2_last_card from './last-card.js';
import g2_deal from './deal.js';
import g2_golf from './golf.js';
import g2_bowling from './bowling.js';
import g2_snake_gold from './snake-gold.js';
import g2_tower from './tower.js';
import g2_fries from './fries.js';
import g2_size_xo from './size-xo.js';
import g2_tycoon from './tycoon.js';
import g2_pool from './pool.js';
import g2_chameleon from './chameleon.js';
import g2_codenames from './codenames.js';
import g2_saboteur from './saboteur.js';
import g2_court from './court.js';
import g2_one_word_story from './one-word-story.js';
// المجموعة الأولى
import wordChain from './word-chain.js';
import bombParty from './bomb-party.js';
import counting from './counting.js';
import memory from './memory.js';
import g_typeracer from './typeracer.js';
import g_scramble from './scramble.js';
import g_flags from './flags.js';
import g_emoji from './emoji.js';
import g_guess_number from './guess-number.js';
import g_odd_color from './odd-color.js';
import g_whats_changed from './whats-changed.js';
import g_stop_timer from './stop-timer.js';
import g_hidden_object from './hidden-object.js';

// المجموعة الثالثة
import g3_boss_raid from './boss-raid.js';
import g3_roulette from './roulette.js';
import g3_live_race from './live-race.js';
import g3_mines from './mines.js';

const RAW = { fries: g2_fries, 'size-xo': g2_size_xo, tower: g2_tower, 'snake-gold': g2_snake_gold, deal: g2_deal, golf: g2_golf, bowling: g2_bowling, tycoon: g2_tycoon, pool: g2_pool, 'boss-raid': g3_boss_raid, 'roulette': g3_roulette, 'live-race': g3_live_race, 'mines': g3_mines, 'chameleon': g2_chameleon, 'codenames': g2_codenames, 'saboteur': g2_saboteur, 'court': g2_court, 'one-word-story': g2_one_word_story, 'situations': g2_situations, 'two-truths': g2_two_truths, 'faker': g2_faker, 'split-steal': g2_split_steal, 'blind-auction': g2_blind_auction, 'emoji-draw': g2_emoji_draw, 'blind-painter': g2_blind_painter, ludo: g2_ludo, 'last-card': g2_last_card, 'word-chain': wordChain, 'bomb-party': bombParty, counting, memory, xo, rps, oot, spyfall, mafia, 'sync-test': tapRush, 'typeracer': g_typeracer, 'scramble': g_scramble, 'flags': g_flags, 'emoji': g_emoji, 'guess-number': g_guess_number, 'odd-color': g_odd_color, 'whats-changed': g_whats_changed, 'stop-timer': g_stop_timer, 'hidden-object': g_hidden_object };

// غلاف أمان موحّد: يرفض الحمولات غير الكائنية والمستخدمين غير اللاعبين قبل منطق اللعبة، ولا يسمح لخطأ داخلي بإيقاف الخادم
function guard(id, e) {
  return { ...e, action(st, userId, payload, now) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof payload.type !== 'string') return { error: 'bad_request' };
    if (Array.isArray(st?.players) && !st.players.includes(userId)) return { error: 'not_player' };
    try { return e.action(st, userId, payload, now); } catch (err) { console.error(`[engine ${id}]`, err); return { error: 'bad_request' }; }
  },
  // من ينسحب أثناء المباراة لا يُحسب فائزاً (ولا يأخذ مكافأة الفوز) حتى لو فاز فريقه
  result(st) {
    const r = e.result(st), left = Array.isArray(st?.left) ? st.left : [];
    if (!r || !left.length) return r;
    const winners = r.winners.filter(p => !left.includes(p)), moved = r.winners.filter(p => left.includes(p));
    return { ...r, winners, losers: [...new Set([...(r.losers ?? []), ...moved])], draw: r.draw };
  } };
}
export const ENGINES = Object.fromEntries(Object.entries(RAW).map(([id, e]) => [id, guard(id, e)]));
