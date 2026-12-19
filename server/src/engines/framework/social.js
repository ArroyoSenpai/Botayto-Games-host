// أدوات مشتركة للألعاب الاجتماعية: مراحل بمؤقت، نصوص اللاعبين الآمنة، النقاط والفائزين.
import { secs } from '../util.js';
import { norm } from './rounds.js';

// كلمات مسيئة تُخفى (قائمة أساسية — وسّعها حسب مجتمعك)
const BAD = ['fuck', 'shit', 'bitch', 'cunt', 'nigger', 'faggot', 'whore', 'slut', 'retard', 'حمار', 'زق', 'خرا', 'شرموط', 'شرموطه', 'قحبه', 'منيوك', 'زب', 'كس', 'طيز', 'تفو', 'لعنه'];
const BAD_N = BAD.map(norm);

/** نص من اللاعب: يقص الطول، يحذف الروابط والرموز الخفية، ويخفي الكلمات المسيئة */
export function cleanText(s, max = 120) {
  let t = String(s ?? '').normalize('NFKC').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  t = t.replace(/(https?:\/\/|www\.)\S+/gi, '🔗').replace(/discord\.gg\/\S+/gi, '🔗').replace(/@(everyone|here)/gi, '@​$1');
  t = t.split(' ').map(w => (BAD_N.includes(norm(w)) ? '★'.repeat(Math.min(5, [...w].length)) : w)).join(' ');
  return [...t].slice(0, max).join('');
}

export const active = (st) => st.players.filter(p => !st.left.includes(p));
export function go(st, phase, now, s) { st.phase = phase; st.phaseMs = s ? secs(s) : 0; st.deadline = s ? now + secs(s) : null; }
export const allIn = (st, map, who = active(st)) => who.every(p => map[p] !== undefined);

/** ينهي المباراة: الفائزون = أعلى نقاط */
export function finishByPoints(st, reason = 'points') {
  st.phase = 'finished'; st.deadline = null; st.reason = reason;
  const act = active(st);
  const top = Math.max(0, ...act.map(p => st.points[p] ?? 0));
  st.winners = top > 0 ? act.filter(p => (st.points[p] ?? 0) === top) : [];
}
export function pointsResult(st) {
  const pts = Object.fromEntries(st.players.map(p => [p, st.points[p] ?? 0]));
  const act = active(st);
  if (st.reason === 'abandoned' || !st.winners.length || (st.winners.length === act.length && act.length > 1)) return { winners: [], losers: [], draw: true, reason: st.reason, points: pts };
  return { winners: st.winners, losers: act.filter(p => !st.winners.includes(p)), draw: false, reason: st.reason, points: pts };
}
export function base(players, options, prev) {
  return { players: [...players], left: [], points: Object.fromEntries(players.map(p => [p, 0])), winners: [], reason: null, round: (prev?.round ?? 0) + 1, options };
}
export { secs };
