// main.js — entry point. Wires the canvas, the Game, the shot/probe hooks,
// and the console-error trap (any error lands in #errors for the maker).
// No network requests: everything is local files under game/.

import { Game } from './game.js';
import { stageShot, runProbe } from './shots.js';

const errors = [];
window.addEventListener('error', (e) => {
  errors.push(String(e.message || e.error || 'error'));
  const el = document.getElementById('errors');
  if (el) el.textContent = JSON.stringify(errors);
});
window.addEventListener('unhandledrejection', (e) => {
  errors.push('rejection: ' + String(e.reason));
  const el = document.getElementById('errors');
  if (el) el.textContent = JSON.stringify(errors);
});

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('game');
const game = new Game(canvas);

const shot = params.get('shot');
const probe = params.get('probe');

if (probe) {
  // Headless measurement: run synchronously, publish JSON, render nothing.
  const result = runProbe(probe);
  const pre = document.getElementById('probe-result');
  if (pre) pre.textContent = JSON.stringify(result, null, 2);
  document.title = 'PROBE ' + (result.ok ? 'OK' : 'FAIL') + ' ' + probe;
} else if (shot) {
  // Staged screenshot: fresh yard, fixed scene, fixed steps, one frozen frame.
  game.clearParts();
  stageShot(game, shot);
  game.render();
  document.title = 'SHOT READY ' + shot;
  window.__shotReady = true; // polled by the screenshot driver
} else {
  game.start();
}

// Expose for debugging in the browser console.
window.__tumbleYard = game;
