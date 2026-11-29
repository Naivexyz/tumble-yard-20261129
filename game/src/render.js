// render.js — all drawing. Canvas 2D, no assets: sky, sun, clouds, grass,
// textured-looking parts (stripes, bolts, spokes), particles, ghost preview.

export function drawStarShape(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#b8860b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

export function drawScene(ctx, world, view, ui) {
  const W = world.width, H = world.height;
  // Sky gradient.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#4facfe');
  sky.addColorStop(0.55, '#8fd3ff');
  sky.addColorStop(1, '#cfeeff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // Sun + clouds.
  ctx.fillStyle = '#fff176';
  ctx.beginPath(); ctx.arc(1000, 84, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff9c4';
  ctx.beginPath(); ctx.arc(1000, 84, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [cx, cy, s] of [[220, 90, 1], [520, 60, 0.7], [800, 120, 0.9]]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34 * s, cy + 6, 36 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#7ed491';
  ctx.beginPath();
  ctx.moveTo(0, world.groundY);
  ctx.quadraticCurveTo(260, world.groundY - 90, 540, world.groundY);
  ctx.quadraticCurveTo(820, world.groundY - 70, 1084, world.groundY);
  ctx.lineTo(1084, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();

  // Ground: dirt + grass strip.
  ctx.fillStyle = '#8d5a2b';
  ctx.fillRect(0, world.groundY, W, H - world.groundY);
  ctx.fillStyle = '#6b4423';
  for (let x = 0; x < W; x += 46) ctx.fillRect(x, world.groundY + 26, 22, 8);
  ctx.fillStyle = '#2ed573';
  ctx.fillRect(0, world.groundY, W, 12);
  ctx.fillStyle = '#7bed9f';
  for (let x = 8; x < W; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x, world.groundY);
    ctx.lineTo(x + 4, world.groundY - 9);
    ctx.lineTo(x + 8, world.groundY);
    ctx.fill();
  }

  // Ropes and springs (under bodies so they read as links).
  for (const j of world.joints) {
    const pa = j.worldAnchor(j.a, j.ax, j.ay);
    const pb = j.worldAnchor(j.b, j.bx, j.by);
    ctx.strokeStyle = j.mode === 'spring' ? '#2ed573' : '#8d6e3f';
    ctx.lineWidth = j.mode === 'spring' ? 4 : 3;
    ctx.beginPath();
    if (j.mode === 'spring') {
      const segs = 8;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const px = pa.x + (pb.x - pa.x) * t;
        const py = pa.y + (pb.y - pa.y) * t + (i % 2 === 0 ? -7 : 7) * Math.sin(t * Math.PI);
        ctx[i === 0 ? 'moveTo' : 'lineTo'](px, py);
      }
    } else {
      ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
    }
    ctx.stroke();
  }

  // Bodies.
  for (const b of world.bodies) {
    if (b.kind === 'ground') continue;
    drawBody(ctx, b, world.time);
  }

  // Particles (explosions, star bursts).
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(p.life / p.maxLife, 0);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Ghost preview while dragging a plank / aiming a part.
  if (ui.ghost) drawGhost(ctx, ui.ghost);

  // Big banner (CLEARED / PAUSED) drawn by ui.js as DOM; canvas keeps a
  // subtle vignette so screenshots read as a finished game, not a toy.
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
}

function drawBody(ctx, b, time) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (b.shape === 'circle') {
    if (b.kind === 'star') {
      ctx.restore();
      if (!b.collected) {
        const pulse = 1 + Math.sin(time * 4 + b.x) * 0.08;
        drawStarShape(ctx, b.x, b.y, b.r * pulse, '#ffd700');
      }
      return;
    }
    if (b.kind === 'bomb') {
      ctx.fillStyle = '#2f3542';
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#57606f';
      ctx.beginPath(); ctx.arc(-5, -5, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffa502';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(8, -12); ctx.quadraticCurveTo(16, -22, 12, -26); ctx.stroke();
      ctx.fillStyle = Math.floor(time * 8) % 2 === 0 ? '#ffdd33' : '#ff6b00';
      ctx.beginPath(); ctx.arc(12, -27, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    // Ball / wheel: filled disc + rim + spokes so spin is visible.
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, b.r * 0.55, 0, Math.PI * 2); ctx.stroke();
    if (b.kind === 'wheel') {
      ctx.strokeStyle = '#2f3542';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (b.r - 2), Math.sin(a) * (b.r - 2)); ctx.stroke();
      }
      ctx.fillStyle = '#2f3542';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.arc(-b.r * 0.35, -b.r * 0.35, b.r * 0.28, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    // Box / plank / chassis: face + border + grain lines + bolts.
    ctx.fillStyle = b.color;
    ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 3;
    ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-b.w / 2 + 5, -b.h / 2 + 5);
    ctx.lineTo(b.w / 2 - 5, -b.h / 2 + 5);
    ctx.stroke();
    if (b.kind === 'plank') {
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-b.w / 2 + 6, 0); ctx.lineTo(b.w / 2 - 6, 0); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.arc(-b.w / 2 + 8, 0, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(b.w / 2 - 8, 0, 2.5, 0, Math.PI * 2); ctx.fill();
    } else if (b.kind === 'chassis') {
      // Car body: cabin window + headlight.
      ctx.fillStyle = '#aee9ff';
      ctx.fillRect(-14, -b.h / 2 + 4, 26, 12);
      ctx.fillStyle = '#fff176';
      ctx.beginPath(); ctx.arc(b.w / 2 - 4, 0, 4, 0, Math.PI * 2); ctx.fill();
    } else {
      // Crate: cross planks + corner bolts.
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-b.w / 2, -b.h / 2); ctx.lineTo(b.w / 2, b.h / 2);
      ctx.moveTo(b.w / 2, -b.h / 2); ctx.lineTo(-b.w / 2, b.h / 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.arc(cx * (b.w / 2 - 6), cy * (b.h / 2 - 6), 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawGhost(ctx, ghost) {
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  if (ghost.kind === 'plank') {
    ctx.beginPath();
    ctx.moveTo(ghost.x1, ghost.y1); ctx.lineTo(ghost.x2, ghost.y2);
    ctx.stroke();
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath(); ctx.arc(ghost.x1, ghost.y1, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ghost.x2, ghost.y2, 5, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = ghost.color || '#ffffff';
    ctx.beginPath(); ctx.arc(ghost.x, ghost.y, ghost.r || 20, 0, Math.PI * 2); ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
