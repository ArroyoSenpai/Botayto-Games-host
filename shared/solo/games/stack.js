// البرج (Stack) — كتلة تتحرك ذهاباً وإياباً، اضغط لتثبيتها فوق البرج. الجزء الخارج يسقط. المدخل: 16 = تثبيت
export const meta = { id: 'solo-stack', cat: 'arcade', kind: 'realtime', diffs: ['easy', 'normal', 'hard'], color: '#ec4899', maxFrames: 60 * 60 * 20,
  name: { ar: 'البرج', en: 'Stack Tower' }, desc: { ar: 'كدّس الكتل بدقة وابنِ أعلى برج', en: 'Stack blocks precisely and build the tallest tower' },
  how: { ar: 'اضغط الشاشة أو مسافة لتثبيت الكتلة — التطابق التام يكبّر البرج', en: 'Tap or Space to drop the block — perfect drops grow it back' } };
const SPD = { easy: 1.6, normal: 2.1, hard: 2.7 };
export function init(seed, diff = 'normal') {
  return { rng: seed >>> 0, diff, layers: [{ x: 0, z: 0, w: 160, d: 160 }], cur: null, dir: 1, axis: 0, t: -140, speed: SPD[diff] ?? 2.1, score: 0, combo: 0, perfect: 0, levels: 0, over: false, pi: 0, f: 0, falls: [] };
}
function spawn(st) {
  const top = st.layers[st.layers.length - 1];
  st.axis = st.layers.length % 2; st.t = -150; st.dir = 1;
  st.cur = { ...top };
}
export function step(st, inp) {
  if (st.over) return;
  st.f++;
  if (!st.cur) spawn(st);
  const press = inp & 16 & ~st.pi; st.pi = inp;
  const sp = st.speed + Math.min(3, st.score * 0.045);
  st.t += sp * st.dir; if (st.t > 150) { st.t = 150; st.dir = -1; } if (st.t < -150) { st.t = -150; st.dir = 1; }
  const top = st.layers[st.layers.length - 1];
  if (st.axis === 0) st.cur.x = top.x + st.t; else st.cur.z = top.z + st.t;
  if (!press) return;
  const off = st.axis === 0 ? st.cur.x - top.x : st.cur.z - top.z, size = st.axis === 0 ? top.w : top.d;
  if (Math.abs(off) <= 3) {                                  // تطابق تام
    st.combo++; st.perfect++;
    const grow = st.combo >= 3 ? 6 : 0;
    const L = { x: top.x, z: top.z, w: Math.min(160, top.w + (st.axis === 0 ? grow : 0)), d: Math.min(160, top.d + (st.axis === 1 ? grow : 0)) };
    st.layers.push(L);
  } else {
    st.combo = 0;
    const keep = size - Math.abs(off);
    if (keep <= 0) { st.over = true; st.falls.push({ ...st.cur, f: st.f }); return; }
    const L = st.axis === 0 ? { x: top.x + off / 2, z: top.z, w: keep, d: top.d } : { x: top.x, z: top.z + off / 2, w: top.w, d: keep };
    const cut = st.axis === 0 ? { x: off > 0 ? L.x + keep / 2 + Math.abs(off) / 2 : L.x - keep / 2 - Math.abs(off) / 2, z: top.z, w: Math.abs(off), d: top.d } : { x: top.x, z: off > 0 ? L.z + keep / 2 + Math.abs(off) / 2 : L.z - keep / 2 - Math.abs(off) / 2, w: top.w, d: Math.abs(off) };
    st.falls.push({ ...cut, y: st.layers.length, f: st.f }); if (st.falls.length > 8) st.falls.shift();
    st.layers.push(L);
  }
  st.score = st.layers.length - 1; st.levels = Math.floor(st.score / 10);
  st.cur = null;
}
