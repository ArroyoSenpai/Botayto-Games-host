// بلياردو — فيزياء الكرات على الطاولة (من فوق). الخادم وحده يحسب الضربة ويرسل حركة الكرات إطار بإطار.
// الطاولة 800×400 (داخل الحواف)، 6 جيوب، الكرة نصف قطرها 11. الكرة 0 = البيضاء، 1-7 سادة، 8 السوداء، 9-15 مقلّمة.
export const TW = 800, TH = 400, R = 11, MAX_V = 1500;
const DT = 1 / 240, SAMPLE = 8, MAX_T = 12, FRICTION = 95, REST_BB = 0.96, REST_CUSH = 0.78;
const CP = 23, MP = 21;   // نصف قطر الجيب (زاوية / نص)
export const POCKETS = [[0, 0, CP], [TW / 2, -4, MP], [TW, 0, CP], [0, TH, CP], [TW / 2, TH + 4, MP], [TW, TH, CP]];
export const HEAD = [200, 200], FOOT = [600, 200];

/** الترتيب الأولي: مثلث 15 كرة، الـ8 بالنص، وزاوية سادة وزاوية مقلّمة (ترتيب ثابت + خلط بسيط بالبذرة) */
export function rack(seed = 1) {
  let s = seed >>> 0 || 1; const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  const others = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
  // الزاويتين الخلفيتين: وحدة سادة ووحدة مقلّمة
  const solid = others.find(n => n < 8), stripe = others.find(n => n > 8);
  const rest = others.filter(n => n !== solid && n !== stripe);
  const order = []; let k = 0;
  const balls = Array.from({ length: 16 }, () => null);
  balls[0] = [...HEAD];
  const dx = R * 2 * Math.cos(Math.PI / 6) + 0.2;
  for (let row = 0; row < 5; row++) for (let j = 0; j <= row; j++) {
    const x = FOOT[0] + row * dx, y = FOOT[1] + (j - row / 2) * (R * 2 + 0.2);
    let n;
    if (row === 2 && j === 1) n = 8;
    else if (row === 4 && j === 0) n = solid;
    else if (row === 4 && j === 4) n = stripe;
    else n = rest[k++];
    balls[n] = [x, y]; order.push(n);
  }
  return balls;
}

/**
 * ضربة: balls = مصفوفة 16 ([x,y] أو null لو دخلت). shot = { angle, power 0..1 }
 * يرجّع { balls (بعد الضربة), potted: [أرقام بترتيب الدخول], first: أول كرة لمستها البيضاء (أو null), rails: عدد مرات لمس الحافة بعد أول لمسة, frames, ms }
 */
export function strike(balls0, shot) {
  const b = balls0.map(p => (p ? { x: p[0], y: p[1], vx: 0, vy: 0, in: false } : null));
  const ang = Number(shot.angle) || 0, pw = Math.max(0.03, Math.min(1, Number(shot.power) || 0.5));
  b[0].vx = Math.cos(ang) * pw * MAX_V; b[0].vy = Math.sin(ang) * pw * MAX_V;
  const potted = []; let first = null, rails = 0, t = 0, step = 0;
  const frames = [];
  const snap = () => { const f = []; for (const q of b) f.push(q && !q.in ? Math.round(q.x) : -1, q && !q.in ? Math.round(q.y) : -1); frames.push(f); };
  snap();
  const nearPocket = (q) => POCKETS.some(([px, py, pr]) => Math.hypot(q.x - px, q.y - py) < pr * 1.9);
  while (t < MAX_T) {
    t += DT; step++;
    let moving = false;
    for (const q of b) {
      if (!q || q.in) continue;
      const s = Math.hypot(q.vx, q.vy);
      if (s > 0) { const ns = Math.max(0, s - FRICTION * DT); q.vx *= ns / s; q.vy *= ns / s; if (ns > 0) moving = true; }
      q.x += q.vx * DT; q.y += q.vy * DT;
    }
    // تصادم الكرات
    for (let i = 0; i < 16; i++) { const a = b[i]; if (!a || a.in) continue;
      for (let j = i + 1; j < 16; j++) { const c = b[j]; if (!c || c.in) continue;
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
        if (d < R * 2 && d > 1e-6) {
          const nx = dx / d, ny = dy / d, over = (R * 2 - d) / 2;
          a.x -= nx * over; a.y -= ny * over; c.x += nx * over; c.y += ny * over;
          const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
          if (rel > 0) { const k = (1 + REST_BB) * rel / 2; a.vx -= k * nx; a.vy -= k * ny; c.vx += k * nx; c.vy += k * ny; }
          if (first === null && (i === 0 || j === 0)) first = i === 0 ? j : i;
        }
      } }
    // الجيوب ثم الحواف
    for (let i = 0; i < 16; i++) { const q = b[i]; if (!q || q.in) continue;
      if (POCKETS.some(([px, py, pr]) => Math.hypot(q.x - px, q.y - py) < pr)) { q.in = true; q.vx = q.vy = 0; potted.push(i); continue; }
      if (nearPocket(q)) { if (q.x < -R * 2 || q.x > TW + R * 2 || q.y < -R * 2 || q.y > TH + R * 2) { q.in = true; potted.push(i); } continue; }   // داخل فتحة الجيب: ما فيه حافة
      let hit = false;
      if (q.x < R) { q.x = R; q.vx = Math.abs(q.vx) * REST_CUSH; hit = true; } else if (q.x > TW - R) { q.x = TW - R; q.vx = -Math.abs(q.vx) * REST_CUSH; hit = true; }
      if (q.y < R) { q.y = R; q.vy = Math.abs(q.vy) * REST_CUSH; hit = true; } else if (q.y > TH - R) { q.y = TH - R; q.vy = -Math.abs(q.vy) * REST_CUSH; hit = true; }
      if (hit && first !== null) rails++;
    }
    if (step % SAMPLE === 0) snap();
    if (!moving) break;
  }
  snap();
  return { balls: b.map(q => (q && !q.in ? [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10] : null)), potted, first, rails, frames, ms: Math.round(t * 1000) + 250 };
}
export const group = (n) => (n >= 1 && n <= 7 ? 'solid' : n >= 9 && n <= 15 ? 'stripe' : n === 8 ? 'eight' : 'cue');
export function freeSpot(balls, x, y) {
  if (!(x >= R && x <= TW - R && y >= R && y <= TH - R)) return false;
  return balls.every((p, i) => i === 0 || !p || Math.hypot(p[0] - x, p[1] - y) >= R * 2 + 0.5);
}
