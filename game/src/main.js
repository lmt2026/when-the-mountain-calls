// main.js — boot and wiring: canvas, screens (title, play, help, outcome), keyboard
// and mouse input, the animation loop. All rules live in game.js; all drawing in
// render.js. A run is shareable by seed: ?seed=PINE-483 always builds the same pass.

import { createGame, playerAct } from './game.js';
import { drawGame, VIEW_W, VIEW_H } from './render.js';
import { commandForKey, directionForKey } from './input.js';
import { stageShot } from './shots.js';
import { makeRng, freshSeed } from './rng.js';
import { isWalkable, tileAt, W, H } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const status = document.getElementById('status');

const params = new URLSearchParams(location.search);
let seed = params.get('seed') || 'MOUNTAIN-7';
let game = createGame(seed);
const view = { screen: 'title', time: 0, throwMode: null, shoveMode: false };
let walkQueue = [];
let lastStepAt = 0;

const shot = params.get('shot');
if (shot) view.screen = stageShot(shot, game);

/** Fit the 1280x720 stage into the window without stretching the glyphs. */
function fitCanvas() {
  const scale = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
  canvas.style.left = `${Math.floor((innerWidth - VIEW_W * scale) / 2)}px`;
  canvas.style.top = `${Math.floor((innerHeight - VIEW_H * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
addEventListener('resize', fitCanvas);
fitCanvas();

function announce() {
  const last = game.log[game.log.length - 1];
  status.textContent = `Region ${game.regionIndex + 1} of 9, ${game.region.name}. `
    + `HP ${game.player.hp} of ${game.player.maxHp}. ${last ? last.text : ''}`;
}

function startRun(newSeed) {
  seed = newSeed;
  game = createGame(seed);
  view.screen = 'play';
  view.throwMode = null;
  view.shoveMode = false;
  walkQueue = [];
  const url = new URL(location.href);
  url.searchParams.set('seed', seed);
  url.searchParams.delete('shot');
  history.replaceState(null, '', url);
  announce();
}

function afterAction() {
  if (game.phase === 'dead') view.screen = 'dead';
  else if (game.phase === 'won') view.screen = 'won';
  announce();
}

addEventListener('keydown', (event) => {
  const key = event.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(key)) event.preventDefault();
  if (view.screen === 'title') {
    if (key === 'Enter' || key === ' ') startRun(seed);
    else if (key === '?') view.screen = 'help';
    return;
  }
  if (view.screen === 'help') {
    if (key === '?' || key === 'Escape' || key === 'Enter') view.screen = game.turn === 0 ? 'title' : 'play';
    return;
  }
  if (view.screen === 'dead' || view.screen === 'won') {
    if (key === 'r' || key === 'R') startRun(seed);
    else if (key === 'n' || key === 'N') startRun(freshSeed(makeRng(`${seed}:${game.turn}:${game.kills}`)));
    return;
  }
  // Play screen. Throw and shove modes wait for one direction key.
  if (view.throwMode || view.shoveMode) {
    const dir = directionForKey(key);
    if (key === 'Escape') {
      view.throwMode = null;
      view.shoveMode = false;
    } else if (dir) {
      const action = view.throwMode
        ? { type: 'throw', kind: view.throwMode, dx: dir[0], dy: dir[1] }
        : { type: 'shove', dx: dir[0], dy: dir[1] };
      view.throwMode = null;
      view.shoveMode = false;
      if (playerAct(game, action)) afterAction();
    }
    return;
  }
  const command = commandForKey(event);
  if (!command) return;
  walkQueue = [];
  switch (command.type) {
    case 'move':
    case 'wait':
    case 'pickup':
    case 'use':
    case 'shove':
      if (playerAct(game, command)) afterAction();
      break;
    case 'throw-mode':
      if (game.player.pack.includes(command.kind)) view.throwMode = command.kind;
      else game.say(`No ${command.kind} in your pack.`, 'hint');
      break;
    case 'help':
      view.screen = 'help';
      break;
    case 'restart':
      startRun(seed);
      break;
    case 'new-seed':
      startRun(freshSeed(makeRng(`${seed}:${game.turn}:${game.kills}`)));
      break;
    default:
  }
});

/** Breadth-first path across the current region, for click-to-walk. */
function pathTo(tx, ty) {
  const start = { x: game.player.x, y: game.player.y };
  const prev = new Map([[start.y * W + start.x, null]]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.x === tx && cur.y === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (prev.has(ny * W + nx)) continue;
      if (!isWalkable(game.region, nx, ny)) continue;
      if (game.monsterAt(nx, ny) && !(nx === tx && ny === ty)) continue;
      prev.set(ny * W + nx, cur);
      queue.push({ x: nx, y: ny });
    }
  }
  if (!prev.has(ty * W + tx)) return [];
  const path = [];
  let cur = { x: tx, y: ty };
  while (cur && !(cur.x === start.x && cur.y === start.y)) {
    path.unshift(cur);
    cur = prev.get(cur.y * W + cur.x);
  }
  return path;
}

canvas.addEventListener('click', (event) => {
  if (view.screen === 'title') {
    startRun(seed);
    return;
  }
  if (view.screen !== 'play') return;
  const rect = canvas.getBoundingClientRect();
  const vx = ((event.clientX - rect.left) / rect.width) * VIEW_W;
  const vy = ((event.clientY - rect.top) / rect.height) * VIEW_H;
  const tx = Math.floor((vx - 14) / 17);
  const ty = Math.floor((vy - 62) / 27);
  if (tx < 0 || ty < 0 || tx >= W || ty >= H) return;
  if (tileAt(game.region, tx, ty) === '?' || game.itemAt(tx, ty)) {
    walkQueue = pathTo(tx, ty);
    return;
  }
  walkQueue = pathTo(tx, ty);
});

function frame(now) {
  view.time = now;
  if (game.shake > 0) game.shake -= 1;
  // Click-to-walk: one step at a time, stopping the moment danger shows itself.
  if (view.screen === 'play' && walkQueue.length > 0 && now - lastStepAt > 140) {
    lastStepAt = now;
    const next = walkQueue[0];
    const dx = Math.sign(next.x - game.player.x);
    const dy = Math.sign(next.y - game.player.y);
    const regionBefore = game.regionIndex;
    if (playerAct(game, { type: 'move', dx, dy })) {
      walkQueue.shift();
      afterAction();
      if (game.regionIndex !== regionBefore || game.threats().length > 0
        || game.region.monsters.some((m) => m.hp > 0
          && Math.max(Math.abs(m.x - game.player.x), Math.abs(m.y - game.player.y)) <= 1)) {
        walkQueue = [];
      }
    } else walkQueue = [];
  }
  drawGame(ctx, game, view);
  requestAnimationFrame(frame);
}
announce();
requestAnimationFrame(frame);
