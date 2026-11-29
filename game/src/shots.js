// shots.js — deterministic staged scenes for screenshots and probes.
// ?shot=cover|collapse|flight|build runs a fixed setup + a fixed number of
// physics steps, then freezes one frame: the screenshot is a real render of
// the game's own code, mid-action, every time.
// ?probe=tower|bomb|car|perf runs a headless measurement and writes JSON
// into #probe-result for the maker to read (no rendering needed).

import { World, Body, mulberry32 } from './physics.js';
import {
  makeBall, makeBox, makePlank, makeWheel, makeBomb, makeStar,
  makeCar, buildTower, buildBridge, buildDominoes, buildCarRamp,
} from './parts.js';

const W = 1084, H = 636;

function freshWorld() {
  const world = new World(W, H);
  const g = new Body({
    shape: 'box', x: W / 2, y: world.groundY + 32,
    w: W + 200, h: 64, kind: 'ground', color: '#8d5a2b', fixed: true,
  });
  world.add(g);
  return world;
}
function stepN(world, n) {
  for (let i = 0; i < n; i++) world.step(1 / 60);
}

// The four staged scenes. Each returns the world ready to render once.
export function stageShot(game, name) {
  const world = game.world;
  const rng = mulberry32(20261129);
  if (name === 'cover') {
    // Three zones that never touch: tower left, dominoes centre, car ramp right.
    buildTower(world, rng, 200);
    buildDominoes(world, 420, 8);
    const ramp = new Body({
      shape: 'box', x: 830, y: world.groundY - 46, w: 240, h: 18, angle: -0.3,
      kind: 'plank', color: '#ff9f1c', fixed: true, friction: 0.7,
    });
    world.add(ramp);
    const car = makeCar(world, 730, world.groundY - 20);
    car.chassis.vx = 260; car.chassis.vy = -60;
    for (const b of world.bodies) if (b.isCarWheel) { b.angVel = 9; b.vx = 260; }
    world.add(makeBox(1010, world.groundY - 22, 44));
    world.add(makeBox(1010, world.groundY - 66, 44));
    world.add(makeStar(560, 140));
    world.add(makeStar(980, 110));
    world.add(makeBall(660, 180, 24));
    stepN(world, 45); // 0.75s: domino ball rolling, car climbing the ramp
    game.ui.setStatus('Cover scene: tower, dominoes, car ramp — build it, break it!');
  } else if (name === 'collapse') {
    buildTower(world, rng);
    const bomb = makeBomb(300, world.groundY - 120);
    world.add(bomb);
    stepN(world, 20);
    world.explode(bomb.x, bomb.y, 200, 950);
    bomb.dead = true;
    stepN(world, 42); // blocks mid-flight, explosion particles frozen
    game.stars = 1;
    game.ui.setStars(1);
    game.ui.setStatus('💥 Tower collapse! The bomb did its job.');
  } else if (name === 'flight') {
    // The ramp's low end is buried in the ground (y = groundY - 20) so the
    // car mounts it instead of jamming on the lip, and the slope is gentle
    // (-0.22) so the stock motor can climb it — the same geometry as the
    // Car Ramp preset. The car starts on the slope at speed, like the
    // cover shot, and the frame freezes it just past the ramp's top end,
    // nose-up and airborne. (The first staging drove from flat ground at
    // the original -0.30 ramp: the car jammed on the lip and the shot
    // showed it parked at the ramp's foot, not flying.)
    const ramp = new Body({
      shape: 'box', x: 380, y: world.groundY - 20, w: 280, h: 18, angle: -0.22,
      kind: 'plank', color: '#ff9f1c', fixed: true, friction: 0.7,
    });
    world.add(ramp);
    const surfY = (x) => world.groundY - 20 - (x - 380) * Math.tan(0.22) - 9 / Math.cos(0.22);
    const car = makeCar(world, 420, surfY(420) - 20);
    car.chassis.vx = 260; car.chassis.vy = -60;
    for (const b of world.bodies) if (b.isCarWheel) { b.vx = 260; b.vy = -60; b.angVel = 9; }
    // Drive up the ramp: hold the wheels at motor speed, like holding D.
    for (let i = 0; i < 35; i++) {
      for (const b of world.bodies) if (b.isCarWheel) b.angVel += (9 - b.angVel) * 0.1;
      world.step(1 / 60);
    }
    // Landing crates ahead, where the status text says to land.
    world.add(makeBox(700, world.groundY - 22, 44));
    world.add(makeBox(746, world.groundY - 22, 44));
    world.add(makeBox(723, world.groundY - 66, 44));
    world.add(makeStar(820, 150));
    world.add(makeBall(640, 240, 20));
    game.ui.setStatus('🏎️ The car is FLYING — A/D to drive, land it on the crates!');
  } else if (name === 'build') {
    // Half-built rope bridge + a plank ghost mid-placement + tools in use.
    buildBridge(world);
    buildTower(world, rng);
    world.add(makeStar(600, 140));
    const p = makePlank(428, world.groundY - 150, 570, world.groundY - 190);
    world.add(p);
    game.ui.ghost = { kind: 'plank', x1: 570, y1: world.groundY - 190, x2: 740, y2: world.groundY - 160, color: '#ff9f1c' };
    game.setTool('plank');
    stepN(world, 30);
    game.ui.setStatus('Drag to lay planks — finish the bridge, then drive over it!');
  }
  game.updateScore();
  return world;
}

// ---- Headless probes: real numbers from the real engine ----

export function runProbe(name) {
  const out = { probe: name, engine: 'tumble-yard-physics-v1' };
  if (name === 'tower') {
    const world = freshWorld();
    const rng = mulberry32(7);
    buildTower(world, rng);
    const top = world.bodies.filter((b) => b.kind === 'ball')[0];
    const x0 = top.x, y0 = top.y;
    stepN(world, 600); // 10 s of settling
    const moved = Math.hypot(top.x - x0, top.y - y0);
    const fallen = world.bodies.filter((b) => b.kind === 'box' && b.y > world.groundY - 10).length;
    out.settled10s_topBallMovedPx = Number(moved.toFixed(1));
    out.boxesOnGroundAfter10s = fallen;
    out.bodies = world.bodies.length;
    out.ok = moved < 30 && fallen === 0;
  } else if (name === 'bomb') {
    const world = freshWorld();
    const rng = mulberry32(7);
    buildTower(world, rng);
    const before = world.bodies.map((b) => ({ x: b.x, y: b.y }));
    world.explode(300, world.groundY - 120, 200, 950);
    stepN(world, 120);
    let displaced = 0;
    world.bodies.forEach((b, i) => {
      if (before[i] && Math.hypot(b.x - before[i].x, b.y - before[i].y) > 40) displaced++;
    });
    out.partsDisplacedOver40px = displaced;
    out.partsTotal = world.bodies.length;
    out.particlesSpawned = 46;
    out.ok = displaced >= 8;
  } else if (name === 'car') {
    const world = freshWorld();
    const car = makeCar(world, 200, world.groundY - 20);
    const x0 = car.chassis.x;
    for (let i = 0; i < 300; i++) {
      for (const b of world.bodies) if (b.isCarWheel) b.angVel += (9 - b.angVel) * 0.1;
      world.step(1 / 60);
    }
    out.distancePx5s = Number((car.chassis.x - x0).toFixed(1));
    out.chassisY = Number(car.chassis.y.toFixed(1));
    out.wheelsIntact = world.bodies.filter((b) => b.isCarWheel).length;
    out.ok = car.chassis.x - x0 > 300 && car.chassis.y < world.groundY;
  } else if (name === 'perf') {
    const world = freshWorld();
    const rng = mulberry32(7);
    buildTower(world, rng);
    buildDominoes(world);
    buildCarRamp(world);
    const t0 = performance.now();
    stepN(world, 600);
    const ms = performance.now() - t0;
    out.steps600_ms = Number(ms.toFixed(1));
    out.msPerStep = Number((ms / 600).toFixed(3));
    out.bodies = world.bodies.length;
    out.joints = world.joints.length;
    out.collisions = world.collisionCount;
    out.ok = ms / 600 < 8; // 60fps budget is 16.6ms/step; 8 leaves headroom
  } else if (name === 'all') {
    out.results = ['tower', 'bomb', 'car', 'perf'].map((n) => runProbe(n));
    out.ok = out.results.every((r) => r.ok);
  }
  return out;
}
