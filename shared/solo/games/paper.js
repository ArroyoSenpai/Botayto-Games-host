// السيطرة على الأرض — اخرج من أرضك ارسم مساراً وارجع لتضم المساحة.
// تموت لو صدمت نفسك (مسارك) أو صدمت حية ثانية (مسارها أو راسها) أو الحافة. والخصوم نفس الشي: لو صدموا مسارك يموتون.
// المدخل: الاتجاه المطلوب 1 يسار · 2 يمين · 4 أعلى · 8 أسفل
import { ri, rnd } from '../rng.js';
export const meta = { id: 'solo-paper', cat: 'more', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#a855f7', maxFrames: 60 * 60 * 3 + 60,
  name: { ar: 'السيطرة على الأرض', en: 'Territory' }, desc: { ar: 'وسّع أرضك ضد 3 خصوم افتراضيين خلال 3 دقائق', en: 'Grow your land against 3 bots in 3 minutes' },
  how: { ar: 'اسحب أو الأسهم لتغيير الاتجاه. ارجع لأرضك لتضم المساحة — لو صدمت حية ثانية أو صدمت نفسك تخسر', en: 'Swipe or arrows to steer. Return home to claim — hitting another snake or yourself loses' } };
export const G = 40, TICK = { easy: 7, normal: 6, hard: 5 };
const DIRS = { 1: [-1, 0], 2: [1, 0], 4: [0, -1], 8: [0, 1] };
export function init(seed, diff = 'normal') {
  const st = { rng: seed >>> 0, diff, own: new Array(G * G).fill(0), trail: new Array(G * G).fill(0), p: [], score: 0, best: 0, kills: 0, levels: 0, over: false, f: 0, tick: TICK[diff] ?? 6, ev: null };
  const spots = [[8, 8], [31, 8], [8, 31], [31, 31]];
  for (let k = 0; k < 4; k++) { const [x, y] = spots[k]; st.p.push({ id: k + 1, x, y, d: k === 0 ? 2 : [1, 8, 4][k - 1], alive: true, respawn: 0, ai: { n: 0, turns: 0 } }); claimBox(st, k + 1, x, y); }
  return st;
}
function claimBox(st, id, x, y) { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < G && Y < G) st.own[Y * G + X] = id; } }
function kill(st, q) {
  q.alive = false; q.respawn = st.f + 180;
  for (let i = 0; i < G * G; i++) { if (st.trail[i] === q.id) st.trail[i] = 0; if (st.own[i] === q.id) st.own[i] = 0; }
  if (q.id === 1) st.over = true;
}
function capture(st, id) {
  for (let i = 0; i < G * G; i++) if (st.trail[i] === id) { st.own[i] = id; st.trail[i] = 0; }
  // كل ما لا يمكن الوصول له من الحافة دون المرور بأرض اللاعب = محاط → يصبح له
  const seen = new Uint8Array(G * G), stack = [];
  for (let i = 0; i < G; i++) for (const c of [i, (G - 1) * G + i, i * G, i * G + G - 1]) if (st.own[c] !== id && !seen[c]) { seen[c] = 1; stack.push(c); }
  while (stack.length) { const c = stack.pop(), x = c % G, y = (c - x) / G; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= G || Y >= G) continue; const n = Y * G + X; if (!seen[n] && st.own[n] !== id) { seen[n] = 1; stack.push(n); } } }
  for (let i = 0; i < G * G; i++) if (!seen[i] && st.own[i] !== id) { if (st.trail[i]) { const v = st.p[st.trail[i] - 1]; if (v.id !== id) kill(st, v); } st.own[i] = id; }
}
function aiTurn(st, q) {
  // يخرج بضع خطوات، يلتف، ثم يعود لأرضه — بدون الاصطدام بمساره أو الحواف
  const home = st.own[q.y * G + q.x] === q.id;
  if (home) { q.ai.n = 0; q.ai.turns = 0; if (rnd(st) < 0.25) q.d = [1, 2, 4, 8][ri(st, 4)]; }
  else { q.ai.n++; if (q.ai.n >= 4 + ri(st, 5) && q.ai.turns < 2) { q.d = turn(q.d, rnd(st) < 0.5); q.ai.n = 0; q.ai.turns++; } }
  for (let tries = 0; tries < 4; tries++) {
    const [dx, dy] = DIRS[q.d], X = q.x + dx, Y = q.y + dy;
    if (X >= 0 && Y >= 0 && X < G && Y < G && !st.trail[Y * G + X] && !headAt(st, X, Y, q.id)) return;
    q.d = turn(q.d, tries % 2 === 0);
  }
}
const headAt = (st, x, y, not) => st.p.some(o => o.alive && o.id !== not && o.x === x && o.y === y);
const turn = (d, left) => ({ 1: left ? 8 : 4, 2: left ? 4 : 8, 4: left ? 1 : 2, 8: left ? 2 : 1 })[d];
const opposite = { 1: 2, 2: 1, 4: 8, 8: 4 };
export function step(st, inp) {
  if (st.over) return;
  st.f++;
  const me = st.p[0];
  const want = [1, 2, 4, 8].find(b => inp & b);
  if (want && want !== opposite[me.d]) me.d = want;
  if (st.f % st.tick !== 0) return;
  for (const q of st.p) {
    if (!q.alive) { if (q.id !== 1 && st.f >= q.respawn) { let x, y, guard = 0; do { x = 3 + ri(st, G - 6); y = 3 + ri(st, G - 6); } while (st.own[y * G + x] && guard++ < 40); q.x = x; q.y = y; q.alive = true; claimBox(st, q.id, x, y); } continue; }
    if (q.id !== 1) aiTurn(st, q);
    const [dx, dy] = DIRS[q.d], X = q.x + dx, Y = q.y + dy;
    if (X < 0 || Y < 0 || X >= G || Y >= G) { kill(st, q); continue; }
    const c = Y * G + X;
    if (st.trail[c] === q.id) { kill(st, q); continue; }                       // صدم نفسه
    if (st.trail[c] || headAt(st, X, Y, q.id)) {                                 // صدم حية ثانية (مسارها أو راسها)
      const owner = st.trail[c] || st.p.find(o => o.alive && o.id !== q.id && o.x === X && o.y === Y)?.id;
      kill(st, q); if (owner === 1 && q.id !== 1) st.kills++;                     // خصم صدمك = نقاط لك
      continue;
    }
    q.x = X; q.y = Y;
    if (st.own[c] === q.id) { if (st.trail.some(t => t === q.id)) capture(st, q.id); }
    else st.trail[c] = q.id;
  }
  const mine = st.own.reduce((a, v) => a + (v === 1), 0);
  st.score = Math.floor((mine * 100) / (G * G)) + st.kills * 5; st.best = Math.max(st.best, st.score); st.levels = Math.floor(st.best / 25);
  if (st.f >= 60 * 60 * 3) st.over = true;
}
