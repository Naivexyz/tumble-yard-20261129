// physics.js — Tumble Yard's own tiny 2D rigid-body engine.
// Circles and oriented boxes, impulse collisions, distance joints, ropes and
// springs. No external library: every line below was written for this game.
// Units: pixels, seconds. Fixed step 1/60 with substeps for stability.

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

// Deterministic RNG so scripted scenes and probes reproduce exactly.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let NEXT_ID = 1;

export class Body {
  constructor(opts) {
    this.id = NEXT_ID++;
    this.shape = opts.shape; // 'circle' | 'box'
    this.x = opts.x; this.y = opts.y;
    this.vx = opts.vx || 0; this.vy = opts.vy || 0;
    this.angle = opts.angle || 0;
    this.angVel = opts.angVel || 0;
    this.r = opts.r || 0;            // circle radius
    this.w = opts.w || 0; this.h = opts.h || 0; // box half extents * 2 (full size)
    this.fixed = !!opts.fixed;
    this.kind = opts.kind || 'part'; // ball | box | plank | wheel | bomb | chassis | star | ground
    this.color = opts.color || '#888888';
    this.label = opts.label || '';
    this.restitution = opts.restitution ?? 0.25;
    this.friction = opts.friction ?? 0.45;
    this.grabbed = false;
    this.dead = false;
    this.sleep = 0; // frames spent nearly still (used by probes, not by the solver)
    const density = opts.density ?? 0.002;
    if (this.shape === 'circle') {
      this.mass = Math.PI * this.r * this.r * density;
    } else {
      this.mass = this.w * this.h * density;
    }
    if (this.fixed || this.mass === 0) {
      this.invMass = 0; this.invInertia = 0;
    } else {
      this.invMass = 1 / this.mass;
      this.invInertia = this.shape === 'circle'
        ? 1 / (0.5 * this.mass * this.r * this.r)
        : 12 / (this.mass * (this.w * this.w + this.h * this.h));
    }
  }
  // World-space corners of a box (clockwise from top-left, unrotated order).
  corners() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const hw = this.w / 2, hh = this.h / 2;
    const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    return pts.map(([px, py]) => ({
      x: this.x + px * c - py * s,
      y: this.y + px * s + py * c,
    }));
  }
}

// A joint between two bodies (or one body and a fixed world point).
// mode: 'distance' (rigid rod), 'rope' (only pulls, never pushes),
// 'spring' (Hooke force, soft).
export class Joint {
  constructor(a, b, opts = {}) {
    this.a = a; this.b = b; // b may be null -> world anchor
    this.ax = opts.ax || 0; this.ay = opts.ay || 0; // local anchor on a
    this.bx = opts.bx || 0; this.by = opts.by || 0; // local anchor on b (or world point)
    this.mode = opts.mode || 'distance';
    this.stiffness = opts.stiffness ?? 1; // 0..1 positional correction per iteration
    this.springK = opts.springK ?? 0.02;
    this.rest = opts.rest ?? 0;
    this.dead = false;
  }
  worldAnchor(body, lx, ly) {
    if (!body) return { x: lx, y: ly };
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
  }
  solve() {
    const pa = this.worldAnchor(this.a, this.ax, this.ay);
    const pb = this.worldAnchor(this.b, this.bx, this.by);
    let dx = pb.x - pa.x, dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    if (this.mode === 'spring') {
      const f = (dist - this.rest) * this.springK;
      const nx = dx / dist, ny = dy / dist;
      if (this.a && this.a.invMass) { this.a.vx += nx * f * this.a.invMass * 60; this.a.vy += ny * f * this.a.invMass * 60; }
      if (this.b && this.b.invMass) { this.b.vx -= nx * f * this.b.invMass * 60; this.b.vy -= ny * f * this.b.invMass * 60; }
      return;
    }
    // Rope only acts when stretched beyond its rest length.
    if (this.mode === 'rope' && dist <= this.rest) return;
    const diff = (dist - this.rest) / dist;
    const wA = this.a ? this.a.invMass : 0;
    const wB = this.b ? this.b.invMass : 0;
    const wSum = wA + wB;
    if (wSum === 0) return;
    const k = this.stiffness;
    const cx = dx * diff * k, cy = dy * diff * k;
    if (this.a && wA) { this.a.x += cx * (wA / wSum); this.a.y += cy * (wA / wSum); }
    if (this.b && wB) { this.b.x -= cx * (wB / wSum); this.b.y -= cy * (wB / wSum); }
  }
}

export class World {
  constructor(width, height) {
    this.width = width; this.height = height;
    this.bodies = [];
    this.joints = [];
    this.particles = [];
    this.gravity = 900;      // px/s^2 at level 1.0
    this.gravityLevel = 1;   // 0.2 | 0.5 | 1 | 1.5 | 2
    this.wind = 0;           // px/s^2, -300..300
    this.timeScale = 1;      // 0 paused, 0.25 slow-mo, 0.5, 1
    this.time = 0;
    this.stepCount = 0;
    this.collisionCount = 0;
    this.groundY = height - 64;
  }
  add(body) { this.bodies.push(body); return body; }
  addJoint(j) { this.joints.push(j); return j; }
  removeDead() {
    this.bodies = this.bodies.filter((b) => !b.dead);
    this.joints = this.joints.filter((j) => !j.dead && !j.a.dead && !(j.b && j.b.dead));
  }
  ground() {
    return this.bodies.find((b) => b.kind === 'ground');
  }
  step(dt) {
    const sub = 2;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
    this.stepCount++;
    this.time += dt;
    // Particles age on the wall clock of the simulation.
    for (const p of this.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt; }
    this.particles = this.particles.filter((p) => p.life > 0);
    this.removeDead();
  }
  substep(h) {
    const g = this.gravity * this.gravityLevel;
    for (const b of this.bodies) {
      if (b.fixed || b.invMass === 0) continue;
      b.vy += g * h;
      b.vx += this.wind * h;
      // Gentle air drag so chaos settles instead of jittering forever.
      b.vx *= 0.999; b.vy *= 0.999; b.angVel *= 0.995;
      b.x += b.vx * h; b.y += b.vy * h;
      b.angle += b.angVel * h;
    }
    for (let iter = 0; iter < 4; iter++) {
      for (const j of this.joints) j.solve();
      this.collideAll();
    }
    // World bounds: floor is a body; side walls + ceiling are soft clamps.
    for (const b of this.bodies) {
      if (b.fixed) continue;
      const r = b.shape === 'circle' ? b.r : Math.max(b.w, b.h) / 2;
      if (b.x < r) { b.x = r; if (b.vx < 0) b.vx *= -0.4; }
      if (b.x > this.width - r) { b.x = this.width - r; if (b.vx > 0) b.vx *= -0.4; }
      if (b.y < r) { b.y = r; if (b.vy < 0) b.vy *= -0.4; }
    }
  }
  collideAll() {
    const list = this.bodies;
    for (let i = 0; i < list.length; i++) {
      for (let k = i + 1; k < list.length; k++) {
        const a = list[i], b = list[k];
        if (a.fixed && b.fixed) continue;
        if (a.kind === 'star' || b.kind === 'star') continue; // stars are sensors
        this.collidePair(a, b);
      }
    }
  }
  collidePair(a, b) {
    if (a.shape === 'circle' && b.shape === 'circle') return this.circleCircle(a, b);
    if (a.shape === 'circle' && b.shape === 'box') return this.circleBox(a, b);
    if (a.shape === 'box' && b.shape === 'circle') return this.circleBox(b, a);
    return this.boxBox(a, b);
  }
  // Positional correction + impulse at the contact point (cx, cy).
  // Impulse includes rotation: velocity at the contact is v + ω × r, and the
  // lever arm r is clamped to the body's own size, so a huge body (the
  // ground) can never spin a small one with a 100px lever.
  resolve(a, b, nx, ny, pen, cx, cy) {
    const wSum = a.invMass + b.invMass;
    if (wSum === 0) return;
    const percent = 0.8, slop = 0.5;
    const corr = Math.max(pen - slop, 0) * percent / wSum;
    a.x -= nx * corr * a.invMass; a.y -= ny * corr * a.invMass;
    b.x += nx * corr * b.invMass; b.y += ny * corr * b.invMass;
    const maxR = (body) => body.shape === 'circle' ? body.r : Math.hypot(body.w, body.h) / 2;
    const lever = (body) => {
      let rx = cx - body.x, ry = cy - body.y;
      const len = Math.hypot(rx, ry), cap = maxR(body);
      if (len > cap && len > 0.0001) { rx *= cap / len; ry *= cap / len; }
      return { x: rx, y: ry };
    };
    const ra = lever(a), rb = lever(b);
    const cross = (r, x, y) => r.x * y - r.y * x;
    const vaX = a.vx - a.angVel * ra.y, vaY = a.vy + a.angVel * ra.x;
    const vbX = b.vx - b.angVel * rb.y, vbY = b.vy + b.angVel * rb.x;
    const rvx = vbX - vaX, rvy = vbY - vaY;
    const vn = rvx * nx + rvy * ny;
    if (vn > 0) return;
    const e = Math.min(a.restitution, b.restitution);
    const raCn = cross(ra, nx, ny), rbCn = cross(rb, nx, ny);
    const denom = wSum + raCn * raCn * a.invInertia + rbCn * rbCn * b.invInertia;
    const jimp = -(1 + e) * vn / denom;
    const ix = jimp * nx, iy = jimp * ny;
    a.vx -= ix * a.invMass; a.vy -= iy * a.invMass;
    a.angVel -= raCn * jimp * a.invInertia;
    b.vx += ix * b.invMass; b.vy += iy * b.invMass;
    b.angVel += rbCn * jimp * b.invInertia;
    // Friction at the same contact point.
    const tx = -ny, ty = nx;
    const vt = rvx * tx + rvy * ty;
    const mu = Math.sqrt(a.friction * b.friction);
    const raCt = cross(ra, tx, ty), rbCt = cross(rb, tx, ty);
    const denomT = wSum + raCt * raCt * a.invInertia + rbCt * rbCt * b.invInertia;
    const jt = clamp(-vt / denomT, -Math.abs(jimp) * mu, Math.abs(jimp) * mu);
    a.vx -= jt * tx * a.invMass; a.vy -= jt * ty * a.invMass;
    a.angVel -= raCt * jt * a.invInertia;
    b.vx += jt * tx * b.invMass; b.vy += jt * ty * b.invMass;
    b.angVel += rbCt * jt * b.invInertia;
    this.collisionCount++;
  }
  circleCircle(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const pen = a.r + b.r - dist;
    if (pen <= 0) return;
    const n = dist > 0.0001 ? { x: dx / dist, y: dy / dist } : { x: 1, y: 0 };
    this.resolve(a, b, n.x, n.y, pen, a.x + n.x * a.r, a.y + n.y * a.r);
  }
  circleBox(circle, box) {
    // Closest point on the (rotated) box to the circle centre, in box space.
    const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
    const dx = circle.x - box.x, dy = circle.y - box.y;
    const lx = dx * c - dy * s, ly = dx * s + dy * c;
    const qx = clamp(lx, -box.w / 2, box.w / 2);
    const qy = clamp(ly, -box.h / 2, box.h / 2);
    let nx, ny, pen;
    if (qx === lx && qy === ly) {
      // Centre inside the box: push out along the smallest penetration axis.
      const px = box.w / 2 - Math.abs(lx), py = box.h / 2 - Math.abs(ly);
      if (px < py) { nx = lx >= 0 ? 1 : -1; ny = 0; pen = px; }
      else { nx = 0; ny = ly >= 0 ? 1 : -1; pen = py; }
      const cc = Math.cos(box.angle), ss = Math.sin(box.angle);
      const wx = nx * cc - ny * ss, wy = nx * ss + ny * cc;
      // (wx, wy) points from the box toward the circle, so the contact on
      // the circle's near side (facing the box) is centre minus (wx, wy) * r.
      this.resolve(circle, box, -wx, -wy, pen + circle.r, circle.x - wx * circle.r, circle.y - wy * circle.r);
      return;
    }
    const ddx = lx - qx, ddy = ly - qy;
    const dist = Math.hypot(ddx, ddy);
    pen = circle.r - dist;
    if (pen <= 0) return;
    const cc = Math.cos(box.angle), ss = Math.sin(box.angle);
    // (ddx, ddy) points from the box toward the circle, so the world normal
    // below points from b to a; resolve() needs it from a (circle) to b
    // (box), so it is negated at the call.
    nx = (ddx / dist) * cc - (ddy / dist) * ss;
    ny = (ddx / dist) * ss + (ddy / dist) * cc;
    // Contact = closest point on the box, in world space.
    const cqx = qx * cc - qy * ss + box.x, cqy = qx * ss + qy * cc + box.y;
    this.resolve(circle, box, -nx, -ny, pen, cqx, cqy);
  }
  boxBox(a, b) {
    // Separating Axis Theorem on the two boxes' face axes.
    const axes = [];
    for (const body of [a, b]) {
      const c = Math.cos(body.angle), s = Math.sin(body.angle);
      axes.push({ x: c, y: s });
      axes.push({ x: -s, y: c });
    }
    let minPen = Infinity, bestAxis = null;
    const ca = a.corners(), cb = b.corners();
    for (const ax of axes) {
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const p of ca) { const v = p.x * ax.x + p.y * ax.y; minA = Math.min(minA, v); maxA = Math.max(maxA, v); }
      for (const p of cb) { const v = p.x * ax.x + p.y * ax.y; minB = Math.min(minB, v); maxB = Math.max(maxB, v); }
      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= 0) return; // separated on this axis
      if (overlap < minPen) { minPen = overlap; bestAxis = ax; }
    }
    // Normal must point from a to b.
    const dx = b.x - a.x, dy = b.y - a.y;
    if (bestAxis.x * dx + bestAxis.y * dy < 0) { bestAxis = { x: -bestAxis.x, y: -bestAxis.y }; }
    // Contact = average of the corners of each box that lie inside the other
    // (the real touching face), never the centres' midpoint: a huge body like
    // the ground would put that point 100px off the small body.
    const inside = (pt, body) => {
      const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
      const ddx = pt.x - body.x, ddy = pt.y - body.y;
      const lx = ddx * c - ddy * s, ly = ddx * s + ddy * c;
      return Math.abs(lx) <= body.w / 2 + 0.5 && Math.abs(ly) <= body.h / 2 + 0.5;
    };
    const pts = [];
    for (const p of ca) if (inside(p, b)) pts.push(p);
    for (const p of cb) if (inside(p, a)) pts.push(p);
    let cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    if (pts.length > 0) {
      cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    }
    this.resolve(a, b, bestAxis.x, bestAxis.y, minPen, cx, cy);
  }
  // Radial explosion: impulse + particles, returns how many bodies were hit.
  explode(x, y, radius, power) {
    let hit = 0;
    for (const b of this.bodies) {
      if (b.fixed || b.kind === 'star') continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius + 40) continue;
      const fall = 1 - Math.min(d / radius, 1) * 0.75;
      const nx = d > 1 ? dx / d : 0, ny = d > 1 ? dy / d : -1;
      const imp = power * fall;
      b.vx += nx * imp * b.invMass * 60;
      b.vy += ny * imp * b.invMass * 60 - imp * 0.35;
      b.angVel += (Math.random() - 0.5) * 6;
      hit++;
    }
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 420;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
        life: 0.5 + Math.random() * 0.7, maxLife: 1.2,
        color: ['#ffdd33', '#ff8822', '#ff4422', '#ffeeaa'][i % 4],
        size: 3 + Math.random() * 6,
      });
    }
    return hit;
  }
  burst(x, y, color, count = 18) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 260;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80,
        life: 0.4 + Math.random() * 0.6, maxLife: 1,
        color, size: 2 + Math.random() * 5,
      });
    }
  }
}
