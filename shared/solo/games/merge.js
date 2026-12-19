// دمج بالإسقاط (Drop Merge) — أسقط المكعب المرقّم في عمود؛ المتطابقة المتجاورة تندمج (سلاسل!). حركة = رقم العمود 0..4
// ليست نسخة من 2048: لا انزلاق للوحة كاملة، بل إسقاط واندماج متسلسل حول المكعب.
import { ri } from '../rng.js';
export const meta = { id: 'solo-merge', cat: 'more', kind: 'turn', diffs: ['easy', 'normal', 'hard'], color: '#22c55e',
  name: { ar: 'دمج بالإسقاط', en: 'Drop Merge' }, desc: { ar: 'أسقط الأرقام في الأعمدة وادمجها بسلاسل لأرقام أعلى', en: 'Drop numbers into columns and chain merges to higher values' },
  how: { ar: 'اضغط عموداً لإسقاط المكعب. المتطابقة المتجاورة تندمج — امتلاء كل الأعمدة = نهاية', en: 'Tap a column to drop. Matching neighbors merge — all columns full = game over' } };
export const COLS = 5, ROWS = 7;
const MAXSTART = { easy: 4, normal: 5, hard: 6 };
export function init(seed, diff = 'normal') {
  const st = { rng: seed >>> 0, diff, g: Array(COLS * ROWS).fill(0), next: 2, after: 2, score: 0, best: 2, levels: 0, over: false, drops: 0, chain: 0 };
  st.next = pickVal(st); st.after = pickVal(st); return st;
}
function pickVal(st) { const top = Math.max(2, Math.min(64, st.best / 8)); let mx = 1; while (2 ** (mx + 1) <= top) mx++; mx = Math.min(MAXSTART[st.diff] ?? 5, Math.max(1, mx)); return 2 ** (1 + ri(st, mx)); }
const at = (x, y) => y * COLS + x;
function gravity(st) { for (let x = 0; x < COLS; x++) { const col = []; for (let y = ROWS - 1; y >= 0; y--) if (st.g[at(x, y)]) col.push(st.g[at(x, y)]); for (let y = ROWS - 1, k = 0; y >= 0; y--, k++) st.g[at(x, y)] = col[k] ?? 0; } }
export function act(st, col) {
  if (st.over || !Number.isInteger(col) || col < 0 || col >= COLS) return false;
  let y = ROWS - 1; while (y >= 0 && st.g[at(col, y)]) y--;
  if (y < 0) return false;                                       // العمود ممتلئ
  st.g[at(col, y)] = st.next; st.drops++;
  let focus = [[col, y]]; st.chain = 0;
  while (focus.length) {
    const nextFocus = [];
    for (const [fx, fy] of focus) {
      const v = st.g[at(fx, fy)]; if (!v) continue;
      const same = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [fx + dx, fy + dy]).filter(([x, yy]) => x >= 0 && yy >= 0 && x < COLS && yy < ROWS && st.g[at(x, yy)] === v);
      if (!same.length) continue;
      for (const [x, yy] of same) st.g[at(x, yy)] = 0;
      const nv = v * 2 ** same.length; st.g[at(fx, fy)] = nv; st.score += nv; st.chain++;
      st.best = Math.max(st.best, nv);
      gravity(st);
      // موضع المكعب المدموج بعد الجاذبية
      let ny = ROWS - 1; for (let yy = ROWS - 1; yy >= 0; yy--) if (st.g[at(fx, yy)] === nv) { ny = yy; break; }
      nextFocus.push([fx, ny]);
      for (let x = 0; x < COLS; x++) for (let yy = 0; yy < ROWS; yy++) if (st.g[at(x, yy)] && !(x === fx && yy === ny)) { const vv = st.g[at(x, yy)]; if ([[1, 0], [0, 1]].some(([dx, dy]) => x + dx < COLS && yy + dy < ROWS && st.g[at(x + dx, yy + dy)] === vv)) nextFocus.push([x, yy]); }
    }
    focus = nextFocus.slice(0, 40);
  }
  let lv = 0; for (let v = 512; v <= st.best; v *= 2) lv++; st.levels = lv;
  st.next = st.after; st.after = pickVal(st);
  if (st.g.slice(0, COLS).every(v => v)) st.over = true;         // الصف العلوي ممتلئ بالكامل
  return true;
}
