// الهروب في الممرات (Endless Runner) — 3 ممرات: انتقل، اقفز، انزلق، واجمع العملات.
// المدخل (عند الضغط): 1 يسار · 2 يمين · 4 قفز · 8 انزلاق
import { rnd, ri } from '../rng.js';
export const meta = { id: 'solo-runner', cat: 'runner', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#f97316', maxFrames: 60 * 60 * 20,
  name: { ar: 'الهروب في الممرات', en: 'Lane Runner' }, desc: { ar: 'اركض بلا توقف، تفادَ العوائق واجمع العملات', en: 'Run forever, dodge obstacles and grab coins' },
  how: { ar: 'اسحب يمين/يسار للممر · فوق للقفز · تحت للانزلاق (أو الأسهم)', en: 'Swipe left/right to change lane · up to jump · down to slide (or arrows)' } };
const SPEED = { easy: 7, normal: 8.5, hard: 10 };
export const HIT_Z = 26;
export function init(seed, diff = 'normal') {
  return { rng: seed >>> 0, diff, lane: 0, lx: 0, y: 0, vy: 0, slide: 0, z: 0, speed: SPEED[diff] ?? 8.5, next: 600, obs: [], coins: [], got: 0, score: 0, levels: 0, over: false, pi: 0, f: 0, ev: null };
}
function spawnRow(st) {
  const z = st.z + 1400, k = Math.min(1, st.z / 60000);
  const free = ri(st, 3) - 1, types = ['low', 'high', 'train'];
  for (let l = -1; l <= 1; l++) {
    if (l === free) continue;
    if (rnd(st) < 0.45 + k * 0.35) st.obs.push({ l, z, t: types[ri(st, 3)] });
  }
  // صف عملات في الممر المفتوح (أحياناً فوق قفزة)
  if (rnd(st) < 0.7) for (let i = 0; i < 5; i++) st.coins.push({ l: free, z: z - 200 + i * 60, got: false });
  st.next = st.z + (700 - k * 220) * (0.75 + rnd(st) * 0.5);   // المسافة حتى الصف التالي
}
export function step(st, inp) {
  if (st.over) return;
  st.f++;
  const press = inp & ~st.pi; st.pi = inp;
  if (press & 1 && st.lane > -1) st.lane--; if (press & 2 && st.lane < 1) st.lane++;
  if (press & 4 && st.y === 0 && !st.slide) st.vy = 14;
  if (press & 8) { if (st.y > 0) st.vy = Math.min(st.vy, -14); st.slide = 36; }
  st.lx += (st.lane - st.lx) * 0.35; if (Math.abs(st.lane - st.lx) < 0.02) st.lx = st.lane;
  if (st.y > 0 || st.vy > 0) { st.y += st.vy; st.vy -= 1.05; if (st.y <= 0) { st.y = 0; st.vy = 0; } }
  if (st.slide > 0) st.slide--;
  const sp = st.speed + Math.min(8, st.z / 9000);
  st.z += sp;
  if (st.z >= st.next) spawnRow(st);
  const lane = Math.round(st.lx);
  for (const o of st.obs) {
    const d = o.z - st.z; if (d > HIT_Z || d < -HIT_Z || o.l !== lane) continue;
    const ok = (o.t === 'low' && st.y > 34) || (o.t === 'high' && st.slide > 0);
    if (!ok) { st.over = true; st.ev = { t: 'hit', o: o.t }; }
  }
  for (const c of st.coins) { const d = c.z - st.z; if (!c.got && Math.abs(d) < HIT_Z && c.l === lane && st.y < 70) { c.got = true; st.got++; st.ev = { t: 'coin', f: st.f }; } }
  st.obs = st.obs.filter(o => o.z > st.z - 200); st.coins = st.coins.filter(c => c.z > st.z - 200 && !c.got);
  st.score = Math.floor(st.z / 20) + st.got * 10; st.levels = Math.floor(st.z / 20000);
}
