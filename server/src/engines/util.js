// أدوات مشتركة للمحرّكات
import crypto from 'node:crypto';

// TIME_SCALE لتسريع كل المؤقتات في الاختبارات (مثلاً 0.02)
const SCALE = Number(process.env.TIME_SCALE) || 1;
export const secs = (s) => Math.round(s * 1000 * SCALE);

export const rand = (n) => crypto.randomInt(n);
export const pick = (arr) => arr[rand(arr.length)];
export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** يحسب الأصوات { voter: target } ويعيد { counts, top: [ids], max } */
export function tally(votes, ignore = []) {
  const counts = {};
  for (const t of Object.values(votes)) if (t && !ignore.includes(t)) counts[t] = (counts[t] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  return { counts, max, top: max ? Object.keys(counts).filter(k => counts[k] === max) : [] };
}

export const addPoints = (points, id, n) => { points[id] = (points[id] ?? 0) + n; };
