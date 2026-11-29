// game.js — Tumble Yard game state: tools, presets, car driving, stars,
// scoring, pause/slow-mo/gravity/wind, and the probe + screenshot hooks.

import { World, Body, Joint, mulberry32 } from './physics.js';
import { drawScene } from './render.js';
import {
  PART_DEFS, makeBall, makeBox, makePlank, makeWheel, makeBomb, makeStar,
  makeCar, buildTower, buildBridge, buildDominoes, buildCarRamp, buildStarterYard,
} from './parts.js';
import { SoundBank } from './audio.js';
import { UI } from './ui.js';
import { Input } from './input.js';

export const GRAVITY_LEVELS = [0.2, 0.5, 1, 1.5, 2];
export const TIME_SCALES = [1, 0.5, 0.25];

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = new World(canvas.width, canvas.height);
    this.sounds = new SoundBank();
    this.ui = new UI(this);
    this.input = new Input(canvas, this);
    this.tool = 'plank';
    this.paused = false;
    this.timeScaleIdx = 0;
    this.gravityIdx = 2;
    this.stars = 0;
    this.starTotal = 3;
    this.timer = 0;
    this.cleared = false;
    this.score = 0;
    this.partsBuilt = 0;
    this.cars = [];
    this.lastCollisionCount = 0;
    this.fps = 0;
    this.frameTimes = [];
    this.over = false;
    this.setupGround();
    this.resetScene();
    this.ui.setActiveTool(this.tool);
    this.ui.setStatus('Drag to lay planks — build a tower, then BOOM it!');
  }
  setupGround() {
    const g = new Body({
      shape: 'box', x: this.world.width / 2, y: this.world.groundY + 32,
      w: this.world.width + 200, h: 64, kind: 'ground', color: '#8d5a2b', fixed: true,
    });
    this.world.add(g);
  }
  clearParts() {
    for (const b of this.world.bodies) {
      if (b.kind !== 'ground') b.dead = true;
    }
    for (const j of this.world.joints) j.dead = true;
    this.world.removeDead();
    this.cars = [];
    this.stars = 0;
    this.timer = 0;
    this.cleared = false;
    this.ui.hideBanner();
    this.ui.setStars(0);
    this.ui.setTimer(0);
    this.placeStars();
    this.ui.setStatus('Yard cleared — fresh stars placed, build something new!');
  }
  placeStars() {
    const spots = [[600, 140], [150, 130], [1000, 110]];
    for (const [x, y] of spots) this.world.add(makeStar(x, y));
  }
  resetScene() {
    this.clearParts();
    const rng = mulberry32(20261129);
    buildStarterYard(this.world, rng);
    this.cars = this.world.bodies.filter((b) => b.isCar).map((b) => b);
    this.partsBuilt = this.world.bodies.length;
    this.ui.setStatus('Starter yard ready: tower, dominoes, car, 3 stars. Build or break!');
    this.updateScore();
  }
  preset(name) {
    const rng = mulberry32(1000 + name.length * 77);
    let built;
    if (name === 'tower') built = buildTower(this.world, rng);
    else if (name === 'bridge') built = buildBridge(this.world);
    else if (name === 'dominoes') built = buildDominoes(this.world);
    else if (name === 'ramp') built = buildCarRamp(this.world);
    if (built) {
      this.partsBuilt += built.parts || 0;
      this.score += 10;
      this.sounds.pop();
      this.ui.setStatus(`${built.name} built! ${built.parts || ''} parts — now knock it down.`);
      this.updateScore();
    }
  }
  setTool(tool) {
    this.tool = tool;
    this.input.linkFrom = null;
    this.ui.setActiveTool(tool);
    this.sounds.click();
    const def = PART_DEFS[tool];
    this.ui.setStatus(def ? def.hint : 'Drag bodies around');
  }
  setWind(v) {
    this.world.wind = v;
    this.ui.setWind(v);
  }
  cycleGravity() {
    this.gravityIdx = (this.gravityIdx + 1) % GRAVITY_LEVELS.length;
    const level = GRAVITY_LEVELS[this.gravityIdx];
    this.world.gravityLevel = level;
    this.ui.setGravity(level);
    this.ui.setStatus(`Gravity ${level}× — ${level < 1 ? 'floaty moon physics!' : level > 1 ? 'heavy! everything slams down.' : 'back to Earth.'}`);
  }
  cycleTimeScale() {
    this.timeScaleIdx = (this.timeScaleIdx + 1) % TIME_SCALES.length;
    this.ui.setTimeScale(TIME_SCALES[this.timeScaleIdx]);
  }
  togglePause() {
    this.paused = !this.paused;
    this.ui.setPaused(this.paused);
    this.ui.setStatus(this.paused ? 'Paused — press Space to resume' : 'Running!');
  }
  toggleHelp() { this.ui.toggleHelp(); }
  setStatus(t) { this.ui.setStatus(t); }

  placeAt(tool, x, y) {
    let body = null;
    if (tool === 'ball') body = makeBall(x, y);
    else if (tool === 'box') body = makeBox(x, y);
    else if (tool === 'wheel') body = makeWheel(x, y);
    else if (tool === 'bomb') body = makeBomb(x, y);
    else if (tool === 'car') {
      const car = makeCar(this.world, x, y);
      this.cars.push(car.chassis);
      this.partsBuilt += 3;
      this.score += 5;
      this.sounds.pop();
      this.ui.setStatus('Car spawned! Hold A / D to drive it.');
      this.updateScore();
      return;
    }
    if (!body) return;
    this.world.add(body);
    this.partsBuilt++;
    this.score += 2;
    this.sounds.pop();
    this.updateScore();
  }
  placePlank(x1, y1, x2, y2) {
    const p = makePlank(x1, y1, x2, y2);
    this.world.add(p);
    this.partsBuilt++;
    this.score += 2;
    this.sounds.pop();
    this.updateScore();
  }
  linkBodies(a, b, mode) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const j = new Joint(a, b, {
      ax: 0, ay: 0, bx: 0, by: 0,
      mode, rest: mode === 'spring' ? dist : dist,
      stiffness: 0.85, springK: 0.015,
    });
    this.world.addJoint(j);
    this.score += 3;
    this.sounds.clack();
    this.ui.setStatus(`${mode === 'spring' ? 'Spring' : 'Rope'} linked ${a.kind} ↔ ${b.kind}`);
    this.updateScore();
  }
  removeBody(b) {
    b.dead = true;
    this.world.removeDead();
    this.updateScore();
  }
  detonateAll() {
    const bombs = this.world.bodies.filter((b) => b.kind === 'bomb' && !b.dead);
    if (bombs.length === 0) {
      this.ui.setStatus('No bombs planted — pick the Bomb tool and click somewhere first!');
      return;
    }
    let totalHit = 0;
    for (const bomb of bombs) {
      totalHit += this.world.explode(bomb.x, bomb.y, 190, 900);
      bomb.dead = true;
    }
    this.world.removeDead();
    this.sounds.boom();
    this.score += totalHit;
    this.ui.setStatus(`💥 BOOM! ${bombs.length} bomb${bombs.length > 1 ? 's' : ''} threw ${totalHit} parts flying!`);
    this.updateScore();
  }
  driveCars(dt) {
    const keys = this.input.keys;
    const throttle = (keys.has('d') || keys.has('arrowright') ? 1 : 0)
      - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    if (!throttle) return;
    for (const b of this.world.bodies) {
      if (!b.isCarWheel) continue;
      // Motor: drive wheel spin toward a target angular velocity.
      const target = throttle * 9;
      b.angVel += (target - b.angVel) * Math.min(1, dt * 6);
    }
  }
  collectStars() {
    for (const s of this.world.bodies) {
      if (s.kind !== 'star' || s.collected) continue;
      for (const b of this.world.bodies) {
        if (b.fixed || b.kind === 'star' || b.kind === 'ground') continue;
        if (Math.hypot(b.x - s.x, b.y - s.y) < s.r + 18) {
          s.collected = true;
          this.stars++;
          this.score += 50;
          this.world.burst(s.x, s.y, '#ffd700', 26);
          this.sounds.star();
          this.ui.setStars(this.stars);
          this.ui.setStatus(`⭐ Star ${this.stars}/3 collected! ${3 - this.stars} to go.`);
          if (this.stars >= this.starTotal && !this.cleared) {
            this.cleared = true;
            const rating = this.timer < 30 ? '★★★' : this.timer < 60 ? '★★☆' : '★☆☆';
            this.ui.showBanner('🏆 YARD CLEARED!', `All 3 stars in ${this.timer.toFixed(1)}s — ${rating}`);
            this.sounds.win();
            this.score += 100;
          }
          this.updateScore();
          break;
        }
      }
    }
  }
  updateScore() {
    const parts = this.world.bodies.filter((b) => b.kind !== 'ground' && b.kind !== 'star').length;
    this.ui.setScore(parts, this.score);
  }
  update(dt) {
    if (this.paused) return;
    const scaled = dt * TIME_SCALES[this.timeScaleIdx];
    this.driveCars(scaled);
    this.world.step(scaled);
    if (!this.cleared) this.timer += scaled;
    this.collectStars();
    // Collision sounds: a burst of new contacts makes a thud.
    const fresh = this.world.collisionCount - this.lastCollisionCount;
    this.lastCollisionCount = this.world.collisionCount;
    if (fresh > 40) this.sounds.thud(Math.min(fresh / 120, 1));
    this.ui.setTimer(this.timer);
  }
  render() {
    drawScene(this.ctx, this.world, null, this.ui);
  }
  frame(now) {
    const dt = Math.min((now - (this.lastNow ?? now)) / 1000, 1 / 20);
    this.lastNow = now;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 120) this.frameTimes.shift();
    if (this.frameTimes.length >= 30) {
      const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
      this.fps = Math.round(1 / Math.max(avg, 0.001));
    }
    this.update(dt);
    this.render();
  }
  start() {
    const loop = (now) => { this.frame(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
}
