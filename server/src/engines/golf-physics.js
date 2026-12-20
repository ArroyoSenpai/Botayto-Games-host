// قولف صغير — فيزياء الكرة والملاعب. الخادم وحده يحسب الضربة ويرسل المسار للمتصفحات تعرضه.
// الملعب 400×640 (طولي يناسب الجوال). العناصر: جدار، مصدّ دائري، رمل، ماء، سير (أسهم تدفع الكرة).
export const W = 400, H = 640, BALL_R = 7, HOLE_R = 12, MAX_V = 950;
const DT = 1 / 240, SAMPLE = 8;           // 240 خطوة بالثانية، نحفظ نقطة كل 8 خطوات (30 إطار/ث)
const GRASS = 250, SAND = 1100, BELT_A = 560, REST = 0.78, BUMP_BOOST = 1.15, SINK_V = 430, MAX_T = 12;

const wall = (x, y, w, h) => ({ t: 'wall', x, y, w, h });
const bump = (x, y, r = 22) => ({ t: 'bump', x, y, r });
const sand = (x, y, w, h) => ({ t: 'sand', x, y, w, h });
const water = (x, y, w, h) => ({ t: 'water', x, y, w, h });
const belt = (x, y, w, h, dx, dy) => ({ t: 'belt', x, y, w, h, dx, dy });

// 9 ملاعب مرتبة تقريباً من الأسهل للأصعب. كل ملعب نجربه في الاختبار ببوت يدخل الحفرة خلال 6 ضربات.
export const COURSES = [
  { id: 1, par: 2, tee: [200, 575], hole: [200, 95], items: [bump(200, 330, 26), wall(0, 0, 70, 640), wall(330, 0, 70, 640)] },
  { id: 2, par: 3, tee: [70, 580], hole: [90, 95], items: [wall(120, 420, 280, 24), wall(0, 220, 280, 24), bump(330, 330, 18)] },
  { id: 3, par: 2, tee: [200, 580], hole: [200, 85], items: [belt(0, 270, 400, 90, 1, 0), wall(0, 140, 90, 20), wall(310, 140, 90, 20)] },
  { id: 4, par: 3, tee: [200, 590], hole: [200, 80], items: [water(95, 240, 210, 150), bump(60, 200, 18), bump(340, 200, 18), sand(150, 450, 100, 50)] },
  { id: 5, par: 3, tee: [200, 590], hole: [200, 105], items: [sand(120, 50, 160, 40), sand(120, 150, 160, 30), bump(95, 340, 22), bump(305, 340, 22), bump(200, 420, 22), wall(0, 250, 50, 20), wall(350, 250, 50, 20)] },
  { id: 6, par: 4, tee: [60, 590], hole: [60, 75], items: [wall(0, 480, 300, 20), wall(100, 320, 300, 20), wall(0, 165, 300, 20), bump(350, 400, 16), bump(50, 245, 16)] },
  { id: 7, par: 2, tee: [200, 590], hole: [200, 85], items: [belt(150, 150, 100, 300, 0, -1), wall(0, 300, 140, 20), wall(260, 300, 140, 20), water(0, 420, 110, 60), water(290, 420, 110, 60)] },
  { id: 8, par: 3, tee: [200, 590], hole: [200, 70], items: [water(0, 200, 55, 240), water(345, 200, 55, 240), bump(130, 230), bump(270, 230), bump(200, 320), bump(130, 410), bump(270, 410), sand(170, 470, 60, 40)] },
  { id: 9, par: 4, tee: [200, 590], hole: [320, 90], items: [water(0, 200, 170, 60), water(230, 200, 170, 60), wall(0, 380, 160, 20), wall(240, 380, 160, 20), belt(0, 450, 400, 50, -1, 0), bump(320, 160, 14), sand(250, 40, 140, 25)] },
];

const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const walls = (c) => [...c.items.filter(i => i.t === 'wall'), wall(-50, -50, W + 100, 50), wall(-50, H, W + 100, 50), wall(-50, 0, 50, H), wall(W, 0, 50, H)];

// يرجّع { path:[[x,y]...], end:[x,y], sunk, water, ms }
export function simulate(course, from, angle, power) {
  const ws = course.__walls ??= walls(course);
  let x = from[0], y = from[1];
  const p = Math.max(0.05, Math.min(1, Number(power) || 0)) * MAX_V;
  let vx = Math.cos(angle) * p, vy = Math.sin(angle) * p;
  const path = [[Math.round(x), Math.round(y)]];
  let t = 0, step = 0, still = 0, lastX = x, lastY = y;
  const [hx, hy] = course.hole;
  while (t < MAX_T) {
    t += DT; step++;
    // أرضية: سير يدفع، رمل يبطّئ بقوة
    let onBelt = false, decel = GRASS;
    for (const it of course.items) {
      if (it.t === 'belt' && inRect(x, y, it)) { vx += it.dx * BELT_A * DT; vy += it.dy * BELT_A * DT; onBelt = true; }
      else if (it.t === 'sand' && inRect(x, y, it)) decel = SAND;
    }
    const sp = Math.hypot(vx, vy);
    if (sp > 0) { const ns = Math.max(0, sp - decel * DT); vx *= ns / sp; vy *= ns / sp; }
    x += vx * DT; y += vy * DT;
    // جدران (دائرة مع مستطيل)
    for (const r of ws) {
      const cx = Math.max(r.x, Math.min(x, r.x + r.w)), cy = Math.max(r.y, Math.min(y, r.y + r.h));
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
      if (d < BALL_R) {
        let nx, ny;
        if (d > 1e-6) { nx = dx / d; ny = dy / d; }
        else { // المركز داخل الجدار: ادفعه لأقرب حافة
          const opts = [[x - r.x, -1, 0], [r.x + r.w - x, 1, 0], [y - r.y, 0, -1], [r.y + r.h - y, 0, 1]].sort((a, b) => a[0] - b[0]);
          [, nx, ny] = opts[0];
        }
        const pen = BALL_R - (d > 1e-6 ? d : -Math.min(...[x - r.x, r.x + r.w - x, y - r.y, r.y + r.h - y]));
        x += nx * pen; y += ny * pen;
        const vn = vx * nx + vy * ny;
        if (vn < 0) { vx -= (1 + REST) * vn * nx; vy -= (1 + REST) * vn * ny; }
      }
    }
    // مصدّات
    for (const b of course.items) {
      if (b.t !== 'bump') continue;
      const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy), m = b.r + BALL_R;
      if (d < m && d > 1e-6) {
        const nx = dx / d, ny = dy / d; x = b.x + nx * m; y = b.y + ny * m;
        const vn = vx * nx + vy * ny;
        if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; vx *= BUMP_BOOST; vy *= BUMP_BOOST; }
        const s2 = Math.hypot(vx, vy); if (s2 > MAX_V) { vx *= MAX_V / s2; vy *= MAX_V / s2; }
      }
    }
    // الحفرة: لازم تكون بطيئة كفاية، وإلا تطلع من الحافة
    const hd = Math.hypot(x - hx, y - hy), s = Math.hypot(vx, vy);
    if (hd < HOLE_R - 2) {
      if (s < SINK_V) { path.push([hx, hy]); return { path, end: [hx, hy], sunk: true, water: false, ms: Math.round(t * 1000) + 250 }; }
      vx *= 0.985; vy *= 0.985;                                                  // حافة الحفرة تبطّئها شوي
      if (s < SINK_V * 1.25) { vx += (hx - x) * 6; vy += (hy - y) * 6; }         // وتسحبها لو كانت قريبة من السرعة المناسبة
    }
    // ماء: الكرة ترجع مكان الضربة
    if (course.items.some(it => it.t === 'water' && inRect(x, y, it))) {
      path.push([Math.round(x), Math.round(y)]);
      return { path, end: [...from], sunk: false, water: true, ms: Math.round(t * 1000) + 500 };
    }
    if (step % SAMPLE === 0) {
      path.push([Math.round(x), Math.round(y)]);
      // كرة واقفة (أو محبوسة على سير عند جدار)
      if (Math.hypot(x - lastX, y - lastY) < 0.6) still++; else still = 0;
      lastX = x; lastY = y;
      if (still >= (onBelt ? 15 : 2)) break;
    }
    if (!onBelt && Math.hypot(vx, vy) < 4) break;
  }
  const end = [Math.round(x), Math.round(y)];
  path.push(end);
  return { path, end, sunk: false, water: false, ms: Math.round(t * 1000) };
}

// نسخة للمتصفح (بدون الحقول الداخلية)
export const pubCourse = (c) => ({ id: c.id, par: c.par, tee: c.tee, hole: c.hole, items: c.items, w: W, h: H, ballR: BALL_R, holeR: HOLE_R });
