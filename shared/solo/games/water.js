// فرز الألوان (Water Sort) — اسكب الطبقة العليا في أنبوب فارغ أو أعلاه نفس اللون. كل أنبوب = لون واحد.
// حركة: [من, إلى] · 'h' تلميح (يكلف نقاطاً) · 'r' إعادة المرحلة · 'end' إنهاء
// كل مرحلة مولّدة من البذرة ومؤكد أنها قابلة للحل (حلّال حتمي على الخادم والمتصفح).
import { ri, hash32 } from '../rng.js';
export const meta = { id: 'solo-water', cat: 'puzzle', kind: 'turn', diffs: ['easy', 'normal', 'hard'], color: '#3b82f6', levels: true,
  name: { ar: 'فرز الألوان', en: 'Water Sort' }, desc: { ar: 'افرز السوائل الملوّنة حتى يصير كل أنبوب بلون واحد', en: 'Sort the colored liquids until every tube holds one color' },
  how: { ar: 'اضغط أنبوباً ثم أنبوباً آخر للسكب. 💡 تلميح عند الحاجة', en: 'Tap a tube, then another to pour. 💡 Hint when stuck' } };
export const CAP = 4;
const BASE = { easy: 3, normal: 5, hard: 7 }, MAXC = { easy: 6, normal: 8, hard: 10 };
export function colorsFor(diff, level) { return Math.min(MAXC[diff] ?? 8, (BASE[diff] ?? 5) + Math.floor(level / 2)); }
export function init(seed, diff = 'normal') {
  const st = { seed: seed >>> 0, diff, level: 0, levels: 0, score: 0, moves: 0, hints: 0, over: false, tubes: [], start: [] };
  newLevel(st); return st;
}
function newLevel(st) {
  const nC = colorsFor(st.diff, st.level);
  for (let attempt = 0; attempt < 50; attempt++) {
    const r = { rng: hash32(st.seed, st.level, attempt) };
    const balls = []; for (let c = 1; c <= nC; c++) for (let k = 0; k < CAP; k++) balls.push(c);
    for (let i = balls.length - 1; i > 0; i--) { const j = ri(r, i + 1); [balls[i], balls[j]] = [balls[j], balls[i]]; }
    const tubes = []; for (let t = 0; t < nC; t++) tubes.push(balls.slice(t * CAP, t * CAP + CAP));
    tubes.push([], []);
    if (solved(tubes) || tubes.some(t => t.length === CAP && t.every(x => x === t[0]))) continue;
    if (solve(tubes, 40000)) { st.tubes = tubes; st.start = tubes.map(t => [...t]); st.moves = 0; return; }
  }
  // احتياط (نادر جداً): مرحلة سهلة مضمونة
  const tubes = []; for (let c = 1; c <= nC; c++) tubes.push([c, c, c, c]); const a = tubes[0].pop(), b = tubes[1].pop(); tubes[0].push(b); tubes[1].push(a); tubes.push([], []);
  st.tubes = tubes; st.start = tubes.map(t => [...t]); st.moves = 0;
}
export const solved = (tubes) => tubes.every(t => !t.length || (t.length === CAP && t.every(x => x === t[0])));
export function canPour(tubes, a, b) {
  const A = tubes[a], B = tubes[b];
  if (!A || !B || a === b || !A.length || B.length >= CAP) return false;
  return !B.length || B[B.length - 1] === A[A.length - 1];
}
export function pour(tubes, a, b) {
  const A = tubes[a], B = tubes[b], c = A[A.length - 1];
  let n = 0; while (A.length && A[A.length - 1] === c && B.length < CAP) { B.push(A.pop()); n++; }
  return n;
}
const key = (tubes) => tubes.map(t => t.join('')).sort().join('|');
/** حلّال DFS حتمي: يعيد قائمة الحركات أو null */
export function solve(start, limit = 40000) {
  const seen = new Set(); let nodes = 0;
  const tubes = start.map(t => [...t]);
  const path = [];
  function dfs() {
    if (solved(tubes)) return true;
    if (++nodes > limit) return false;
    const k = key(tubes); if (seen.has(k)) return false; seen.add(k);
    for (let a = 0; a < tubes.length; a++) for (let b = 0; b < tubes.length; b++) {
      if (!canPour(tubes, a, b)) continue;
      const A = tubes[a];
      if (!tubes[b].length && A.every(x => x === A[0])) continue;       // نقل أنبوب أحادي اللون إلى فارغ = بلا فائدة
      const n = pour(tubes, a, b); path.push([a, b]);
      if (dfs()) return true;
      path.pop(); for (let i = 0; i < n; i++) tubes[a].push(tubes[b].pop());
      if (nodes > limit) return false;
    }
    return false;
  }
  return dfs() ? path : null;
}
export const hint = (st) => solve(st.tubes, 40000)?.[0] ?? null;
export function act(st, a) {
  if (st.over) return false;
  if (a === 'end') { st.over = true; return true; }
  if (a === 'h') { st.hints++; st.score = Math.max(0, st.score - 15); return true; }
  if (a === 'r') { st.tubes = st.start.map(t => [...t]); st.moves = 0; st.score = Math.max(0, st.score - 10); return true; }
  if (!Array.isArray(a) || a.length !== 2 || !Number.isInteger(a[0]) || !Number.isInteger(a[1]) || !canPour(st.tubes, a[0], a[1])) return false;
  pour(st.tubes, a[0], a[1]); st.moves++;
  if (solved(st.tubes)) {
    const nC = st.tubes.filter(t => t.length).length;
    st.score += 100 + Math.max(0, nC * 4 - st.moves) * 5;
    st.levels++; st.level++; st.justSolved = true;
    newLevel(st);
  } else st.justSolved = false;
  return true;
}
