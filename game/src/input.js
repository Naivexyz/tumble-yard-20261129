// input.js — mouse placement/dragging and keyboard controls.
// Mouse: click to place a part, drag to lay a plank, drag a body to throw it.
// Keyboard: Space pause, F slow-mo, G gravity cycle, 1-8 tools, A/D drive,
// B plant bomb + boom, R reset scene, C clear, H help.

export class Input {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.mouse = { x: 0, y: 0, down: false };
    this.dragStart = null;   // {x,y} where a plank drag began
    this.dragBody = null;    // body currently grabbed
    this.dragOffset = { x: 0, y: 0 };
    this.linkFrom = null;    // first body picked for a spring/rope link
    this.keys = new Set();
    canvas.addEventListener('mousedown', (e) => this.onDown(e));
    canvas.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
  }
  pos(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  }
  bodyAt(x, y) {
    // Topmost body first (later bodies draw on top).
    for (let i = this.game.world.bodies.length - 1; i >= 0; i--) {
      const b = this.game.world.bodies[i];
      if (b.kind === 'ground' || b.kind === 'star') continue;
      if (b.shape === 'circle') {
        if (Math.hypot(b.x - x, b.y - y) <= b.r + 4) return b;
      } else {
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        const dx = x - b.x, dy = y - b.y;
        const lx = dx * c - dy * s, ly = dx * s + dy * c;
        if (Math.abs(lx) <= b.w / 2 + 4 && Math.abs(ly) <= b.h / 2 + 4) return b;
      }
    }
    return null;
  }
  onDown(e) {
    const p = this.pos(e);
    this.mouse.down = true;
    this.mouse.x = p.x; this.mouse.y = p.y;
    const g = this.game;
    if (g.tool === 'erase') {
      const b = this.bodyAt(p.x, p.y);
      if (b) { g.removeBody(b); g.sounds.clack(); }
      return;
    }
    if (g.tool === 'grab') {
      const b = this.bodyAt(p.x, p.y);
      if (b) {
        this.dragBody = b;
        this.dragOffset = { x: b.x - p.x, y: b.y - p.y };
        b.grabbed = true;
      }
      return;
    }
    if (g.tool === 'spring' || g.tool === 'rope') {
      const b = this.bodyAt(p.x, p.y);
      if (b) {
        if (!this.linkFrom) { this.linkFrom = b; g.setStatus(`Link from ${b.kind} — now click a second body`); }
        else if (b !== this.linkFrom) { g.linkBodies(this.linkFrom, b, g.tool); this.linkFrom = null; }
      }
      return;
    }
    if (g.tool === 'plank') { this.dragStart = p; return; }
    // One-click placement tools.
    g.placeAt(g.tool, p.x, p.y);
  }
  onMove(e) {
    const p = this.pos(e);
    this.mouse.x = p.x; this.mouse.y = p.y;
    const g = this.game;
    if (this.dragBody) {
      this.dragBody.x = p.x + this.dragOffset.x;
      this.dragBody.y = p.y + this.dragOffset.y;
      this.dragBody.vx = 0; this.dragBody.vy = 0; this.dragBody.angVel = 0;
      return;
    }
    if (this.dragStart && g.tool === 'plank') {
      g.ui.ghost = { kind: 'plank', x1: this.dragStart.x, y1: this.dragStart.y, x2: p.x, y2: p.y, color: '#ff9f1c' };
    } else if (g.tool === 'ball' || g.tool === 'box' || g.tool === 'wheel' || g.tool === 'bomb' || g.tool === 'car') {
      g.ui.ghost = { kind: 'circle', x: p.x, y: p.y, r: g.tool === 'car' ? 46 : 22, color: '#ffffff' };
    } else {
      g.ui.ghost = null;
    }
  }
  onUp(e) {
    const p = this.pos(e);
    this.mouse.down = false;
    const g = this.game;
    if (this.dragBody) { this.dragBody.grabbed = false; this.dragBody = null; return; }
    if (this.dragStart && g.tool === 'plank') {
      const d = Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y);
      if (d >= 40) g.placePlank(this.dragStart.x, this.dragStart.y, p.x, p.y);
      this.dragStart = null;
      g.ui.ghost = null;
    }
  }
  onKey(e, down) {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (down) this.keys.add(k); else this.keys.delete(k);
    if (!down) return;
    const g = this.game;
    if (k === ' ') { e.preventDefault(); g.togglePause(); }
    else if (k === 'f') g.cycleTimeScale();
    else if (k === 'g') g.cycleGravity();
    else if (k === 'r') g.resetScene();
    else if (k === 'c') g.clearParts();
    else if (k === 'b') g.detonateAll();
    else if (k === 'h') g.toggleHelp();
    else if (k >= '1' && k <= '9') {
      const tools = ['grab', 'ball', 'box', 'plank', 'wheel', 'spring', 'rope', 'bomb', 'car'];
      const idx = Number(k) - 1;
      if (tools[idx]) g.setTool(tools[idx]);
    }
  }
}
