// إطار مشترك لألعاب الأدوار بالقلوب (سلسلة الكلمات، خطر القنبلة):
// ترتيب الأدوار، القلوب، الإقصاء، تخطي المنسحبين، والفائز عند بقاء لاعب واحد.
import { createRequire } from 'node:module';
import { secs } from '../util.js';
import { norm } from './rounds.js';
const require = createRequire(import.meta.url);

let EN = null;
export const englishWord = (w) => { EN ??= new Set(require('an-array-of-english-words')); return EN.has(String(w).toLowerCase()); };

export function livesState(players, options) {
  return { players: [...players], left: [], lives: Object.fromEntries(players.map(p => [p, options.lives ?? 2])), turn: 0, order: [...players], winner: null, phase: 'play', events: [] };
}
export const alive = (st) => st.order.filter(p => st.lives[p] > 0 && !st.left.includes(p));
export const current = (st) => st.order[st.turn % st.order.length];

export function advance(st) {
  if (alive(st).length <= 1) return finishLives(st);
  do { st.turn = (st.turn + 1) % st.order.length; } while (!alive(st).includes(current(st)));
}
export function loseLife(st, id, reason, now) {
  st.lives[id] = Math.max(0, st.lives[id] - 1);
  st.events.push({ type: 'life', id, reason, at: now, out: st.lives[id] === 0 });
  if (st.events.length > 30) st.events.shift();
}
export function finishLives(st) {
  st.phase = 'finished'; st.deadline = null;
  const a = alive(st);
  st.winner = a.length === 1 ? a[0] : null;
}
export function livesResult(st) {
  const pts = Object.fromEntries(st.players.map(p => [p, st.points?.[p] ?? 0]));
  if (!st.winner) return { winners: [], losers: [], draw: true, reason: st.reason ?? 'none', points: pts };
  return { winners: [st.winner], losers: st.players.filter(p => p !== st.winner), draw: false, reason: 'last_standing', points: pts };
}
// اعتراض اللاعبين على كلمة (للعربية التي لا يوجد لها قاموس): نصف البقية = رفض
export const objectionNeeded = (st, author) => Math.max(1, Math.ceil(alive(st).filter(p => p !== author).length / 2));
export { secs, norm };
