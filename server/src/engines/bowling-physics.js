// بولينق — فيزياء الكرة والقوارير (من فوق). الخادم وحده يحسب الرمية ويرسل الحركة إطار بإطار للمتصفحات.
// الحارة: x من 12 إلى 116 (عرض 104)، والقنوات على الجنبين. خط الرمي y=600، والقوارير فوق، والحفرة y<40.
export const W = 128, LANE_L = 12, LANE_R = 116, FOUL_Y = 600, PIT_Y = 40, BALL_R = 11, PIN_R = 6;
const DT = 1 / 240, SAMPLE = 8, MAX_T = 4.5;
const BALL_M = 7, PIN_M = 1.5, REST_BP = 0.75, REST_PP = 0.8, PIN_FRICTION = 200, BALL_FRICTION = 18, FALL_DIST = 4, FALL_SPEED = 45;
const HOOK = 260;   // قوة الالتفاف (spin) بعد نص الحارة

// مواقع القوارير العشر (المثلث): 1 قدام، و7-10 ورا
export const PINS = [[64, 150], [49, 124], [79, 124], [34, 98], [64, 98], [94, 98], [19, 72], [49, 72], [79, 72], [109, 72]];

/**
 * رمية وحدة.
 * shot: { x: مكان الكرة على خط الرمي, angle: ميلان (راديان، 0 = مستقيم لفوق), power: 0..1, spin: -1..1 }
 * standing: مصفوفة 10 (true = القارورة واقفة)
 * يرجّع { frames: [[bx,by, ...pins(x,y,fallen)]], knocked: [indexes], gutter, ms }
 */
export function roll(shot, standing) {
  let bx = clamp(Number(shot.x) || 64, LANE_L + BALL_R, LANE_R - BALL_R), by = FOUL_Y;
  const ang = clamp(Number(shot.angle) || 0, -0.3, 0.3), pw = clamp(Number(shot.power) || 0.6, 0.2, 1), spin = clamp(Number(shot.spin) || 0, -1, 1);
  const sp = 420 + pw * 620;
  let vx = Math.sin(ang) * sp, vy = -Math.cos(ang) * sp;
  const pins = PINS.map(([x, y], i) => ({ x, y, ox: x, oy: y, vx: 0, vy: 0, up: !!standing[i], fallen: !standing[i], gone: !standing[i], hit: false }));
  let gutter = false, t = 0, step = 0, ballGone = false;
  const frames = [];
  const snap = () => { const f = [Math.round(bx * 10) / 10, Math.round(by * 10) / 10]; for (const p of pins) f.push(p.gone ? -1 : Math.round(p.x * 10) / 10, p.gone ? -1 : Math.round(p.y * 10) / 10, p.fallen ? 1 : 0); frames.push(f); };
  snap();
  while (t < MAX_T) {
    t += DT; step++;
    if (!ballGone) {
      // الالتفاف يبدأ بعد نص الحارة (مثل البولينق الحقيقي)
      if (!gutter && by < 380 && by > PIT_Y) vx += spin * HOOK * DT;
      const s = Math.hypot(vx, vy); if (s > 0) { const ns = Math.max(0, s - BALL_FRICTION * DT); vx *= ns / s; vy *= ns / s; }
      bx += vx * DT; by += vy * DT;
      if (!gutter && (bx - BALL_R * 0.4 < LANE_L || bx + BALL_R * 0.4 > LANE_R)) { gutter = true; vx = 0; bx = bx < W / 2 ? LANE_L / 2 : (LANE_R + W) / 2; }   // طاحت بالقناة
      if (by < PIT_Y - 20) ballGone = true;
    }
    // تصادم الكرة مع القوارير (الكرة بالقناة ما تلمس شي)
    if (!gutter && !ballGone) for (const p of pins) if (!p.gone) {
      const dx = p.x - bx, dy = p.y - by, d = Math.hypot(dx, dy), m = BALL_R + PIN_R;
      if (d < m && d > 1e-6) {
        const nx = dx / d, ny = dy / d, rel = (vx - p.vx) * nx + (vy - p.vy) * ny;
        p.x = bx + nx * m; p.y = by + ny * m;
        if (rel > 0) { const j = (1 + REST_BP) * rel / (1 / BALL_M + 1 / PIN_M); vx -= j / BALL_M * nx; vy -= j / BALL_M * ny; p.vx += j / PIN_M * nx; p.vy += j / PIN_M * ny; p.hit = true; }
      }
    }
    // القوارير مع بعض
    for (let i = 0; i < 10; i++) { const a = pins[i]; if (a.gone) continue;
      for (let k = i + 1; k < 10; k++) { const b = pins[k]; if (b.gone) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = PIN_R * 2;
        if (d < m && d > 1e-6) {
          const nx = dx / d, ny = dy / d, over = (m - d) / 2; a.x -= nx * over; a.y -= ny * over; b.x += nx * over; b.y += ny * over;
          const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (rel > 0) { const j = (1 + REST_PP) * rel / 2; a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny; a.hit = b.hit = true; }
        }
      } }
    // حركة القوارير + الطيحة
    for (const p of pins) {
      if (p.gone) continue;
      const s = Math.hypot(p.vx, p.vy);
      if (s > 0) { const ns = Math.max(0, s - PIN_FRICTION * DT); p.vx *= ns / s; p.vy *= ns / s; }
      p.x += p.vx * DT; p.y += p.vy * DT;
      if (!p.fallen && (Math.hypot(p.x - p.ox, p.y - p.oy) > FALL_DIST || s > FALL_SPEED)) p.fallen = true;
      if (p.x < LANE_L - 2 || p.x > LANE_R + 2 || p.y < PIT_Y - 10 || p.y > FOUL_Y) { p.fallen = true; p.gone = true; }   // طاحت بالقناة أو الحفرة
    }
    if (step % SAMPLE === 0) snap();
    const moving = pins.some(p => !p.gone && Math.hypot(p.vx, p.vy) > 2);
    if (ballGone && !moving) break;
  }
  snap();
  const knocked = pins.map((p, i) => (standing[i] && p.fallen ? i : -1)).filter(i => i >= 0);
  return { frames, knocked, gutter, ms: Math.round(t * 1000) + 300 };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- الحساب ----------
/** rolls: مصفوفة إطارات، كل إطار [ضربات] — يرجّع { cum: مجموع تراكمي لكل إطار (null لو ما اكتمل)، total } */
export function scoreOf(frames, nFrames) {
  const flat = []; frames.forEach((f, i) => f.forEach(v => flat.push({ v, f: i })));
  const cum = []; let total = 0, idx = 0;
  for (let i = 0; i < nFrames; i++) {
    const f = frames[i] ?? [];
    if (!f.length) { cum.push(null); continue; }
    const at = idx, last = i === nFrames - 1;
    let s = null;
    if (last) { const need = f[0] === 10 || (f[0] + (f[1] ?? 0) === 10 && f.length >= 2) ? 3 : 2; s = f.length >= need ? f.reduce((a, b) => a + b, 0) : null; }
    else if (f[0] === 10) { const nx = flat.slice(at + 1, at + 3); s = nx.length === 2 ? 10 + nx[0].v + nx[1].v : null; }
    else if (f.length === 2 && f[0] + f[1] === 10) { const nx = flat[at + 2]; s = nx ? 10 + nx.v : null; }
    else if (f.length === 2) s = f[0] + f[1];
    idx += f.length;
    if (s === null) { cum.push(null); total = null; continue; }
    if (total !== null) { total += s; cum.push(total); } else cum.push(null);
  }
  // المجموع الحالي (حتى لو فيه مكافآت معلقة): للعرض فقط
  let live = 0; for (let i = 0; i < nFrames; i++) { const c = cum[i]; if (c !== null) live = c; }
  return { cum, total: cum[nFrames - 1] ?? null, live };
}
/** هل خلص الإطار؟ */
export function frameDone(f, last) {
  if (!last) return f[0] === 10 || f.length >= 2;
  if (f.length < 2) return false;
  if (f[0] === 10 || f[0] + f[1] === 10) return f.length >= 3;
  return true;
}
