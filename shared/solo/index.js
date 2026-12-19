// سجل الألعاب الفردية — مصدر واحد للخادم والمتصفح (لا تكرار للمعرّفات)
import * as g2048 from './games/g2048.js';
import * as blocks from './games/blocks.js';
import * as tetris from './games/tetris.js';
import * as water from './games/water.js';
import * as sweeper from './games/sweeper.js';
import * as flappy from './games/flappy.js';
import * as stack from './games/stack.js';
import * as helix from './games/helix.js';
import * as jump from './games/jump.js';
import * as bricks from './games/bricks.js';
import * as runner from './games/runner.js';
import * as dash from './games/dash.js';
import * as cross from './games/cross.js';
import * as candy from './games/candy.js';
import * as paper from './games/paper.js';
import * as merge from './games/merge.js';
export const SOLO = Object.fromEntries([blocks, g2048, tetris, water, sweeper, flappy, stack, helix, jump, bricks, runner, dash, cross, candy, paper, merge].map(m => [m.meta.id, m]));
// مكافأة «مباراة جيدة» لكل لعبة: par = نتيجة جيدة، والمكافأة تتدرج معها (بحد أقصى ضعف par)
export const SOLO_PAR = {
  'solo-blocks': 400, 'solo-2048': 3000, 'solo-tetris': 4000, 'solo-water': 600, 'solo-sweeper': 800,
  'solo-flappy': 20, 'solo-stack': 30, 'solo-helix': 120, 'solo-jump': 2500, 'solo-bricks': 800,
  'solo-runner': 1500, 'solo-dash': 100, 'solo-cross': 60, 'solo-candy': 3000, 'solo-paper': 40, 'solo-merge': 2000,
};
export const SOLO_CATS = [
  { id: 'puzzle', name: { ar: 'ألغاز', en: 'Puzzle' }, icon: '🧩' },
  { id: 'arcade', name: { ar: 'أركيد', en: 'Arcade' }, icon: '🕹️' },
  { id: 'runner', name: { ar: 'ركض وأكشن', en: 'Runner & Action' }, icon: '🏃' },
  { id: 'more', name: { ar: 'ألغاز وأركيد إضافية', en: 'More Puzzle & Arcade' }, icon: '✨' },
];
/** إعادة تشغيل كاملة من سجل المدخلات — تُستخدم في الخادم للتحقق، وفي الاختبارات */
export function replay(id, seed, diff, log) {
  const g = SOLO[id]; if (!g) return { error: 'bad_game' };
  const st = g.init(seed, diff);
  if (g.meta.kind === 'turn') {
    const acts = Array.isArray(log?.actions) ? log.actions : null; if (!acts) return { error: 'bad_log' };
    for (const a of acts) { if (st.over) break; if (!g.act(st, a)) return { error: 'bad_move' }; }
    return { st, steps: acts.length };
  }
  const frames = log?.frames, ch = log?.changes;
  if (!Number.isInteger(frames) || frames < 0 || frames > (g.meta.maxFrames ?? 108000) || !Array.isArray(ch)) return { error: 'bad_log' };
  let k = 0, inp = 0, prevF = -1;
  for (const c of ch) { if (!Array.isArray(c) || !Number.isInteger(c[0]) || !Number.isInteger(c[1]) || c[0] <= prevF || c[0] >= frames || Math.abs(c[1]) > 1e7) return { error: 'bad_log' }; prevF = c[0]; }
  let f = 0;
  for (; f < frames && !st.over; f++) { while (k < ch.length && ch[k][0] === f) inp = ch[k++][1]; g.step(st, inp); }
  return { st, steps: f };
}
