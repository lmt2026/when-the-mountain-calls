// actors.js — the things that live in the pass, and how they see.
// Every dangerous monster telegraphs: the archer aims before loosing, the brute winds up
// before slamming, the Beast paws the ground before charging. The player always gets one
// turn to answer — break line of sight, step out of the marked ground, throw a stone.

import { OPAQUE, tileAt } from './world.js';

/** Monster kinds: glyph, toughness, damage, and the one-line legend the panel shows. */
export const MONSTERS = {
  wolf: { glyph: 'w', name: 'Wolf', hp: 7, dmg: [1, 3], legend: 'pack hunter, flanks you' },
  archer: { glyph: 'a', name: 'Bandit Archer', hp: 8, dmg: [2, 4], legend: 'aims, then looses' },
  brute: { glyph: 'B', name: 'Brute', hp: 18, dmg: [3, 6], legend: 'telegraphed slam' },
  spitter: { glyph: 's', name: 'Spitter', hp: 9, dmg: [1, 3], legend: 'spits acid pools' },
  crow: { glyph: 'c', name: 'Thief Crow', hp: 4, dmg: [0, 1], legend: 'steals from your pack' },
  guardian: { glyph: 'G', name: 'Shrine Guardian', hp: 20, dmg: [3, 5], legend: 'wakes on your return' },
  beast: { glyph: '&', name: 'the Beast', hp: 34, dmg: [3, 5], legend: 'charges in a straight line' },
};

/** A fresh monster of `kind` standing at (x, y), with its intent state cleared. */
export function makeMonster(kind, x, y) {
  const def = MONSTERS[kind];
  return {
    kind,
    glyph: def.glyph,
    name: def.name,
    x,
    y,
    hp: def.hp,
    maxHp: def.hp,
    stun: 0, // turns left unable to act (a thrown stone does this)
    poison: 0,
    aiming: false, // archer: looses next turn if the line stays clear
    slamAt: null, // brute: {x, y} centre of next turn's slam
    chargeDir: null, // beast: [dx, dy] of next turn's charge
    carrying: null, // crow: the pack item it stole
    fleeing: false,
    awake: kind !== 'guardian', // guardians sleep until the return journey
    lastSeen: null, // where it last saw the player (grass breaks the trail)
  };
}

export const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); // Chebyshev
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Tiles on the straight line from a to b, endpoints included (Bresenham). */
export function lineTiles(a, b) {
  const tiles = [];
  let x = a.x;
  let y = a.y;
  const dx = Math.abs(b.x - x);
  const dy = -Math.abs(b.y - y);
  const sx = x < b.x ? 1 : -1;
  const sy = y < b.y ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    tiles.push({ x, y });
    if (x === b.x && y === b.y) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return tiles;
}

/** Can `a` see `b`? Pines, cliffs, crystals and boulders block the line; the ends never do. */
export function hasLineOfSight(region, a, b) {
  const line = lineTiles(a, b);
  for (let i = 1; i < line.length - 1; i += 1) {
    if (OPAQUE.has(tileAt(region, line[i].x, line[i].y))) return false;
  }
  return true;
}

/**
 * One greedy step for a monster toward (tx, ty): the neighbouring tile that most closes
 * the distance without entering rock, deep water, another monster, or the player.
 * `game` supplies the region, the monster list and the player; returns true if it moved.
 */
export function stepToward(game, m, tx, ty, avoidWater = true) {
  const region = game.region;
  let best = null;
  let bestScore = manhattan(m, { x: tx, y: ty });
  for (const [dx, dy] of DIRS8) {
    const nx = m.x + dx;
    const ny = m.y + dy;
    if (!game.monsterCanEnter(m, nx, ny, avoidWater)) continue;
    const score = manhattan({ x: nx, y: ny }, { x: tx, y: ty })
      + (tileAt(region, nx, ny) === 'x' || tileAt(region, nx, ny) === 'f' ? 3 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = { x: nx, y: ny };
    }
  }
  if (best) {
    m.x = best.x;
    m.y = best.y;
    return true;
  }
  return false;
}

/** One greedy step away from (tx, ty), for archers keeping range and crows fleeing. */
export function stepAway(game, m, tx, ty) {
  let best = null;
  let bestScore = manhattan(m, { x: tx, y: ty });
  for (const [dx, dy] of DIRS8) {
    const nx = m.x + dx;
    const ny = m.y + dy;
    if (!game.monsterCanEnter(m, nx, ny, true)) continue;
    const score = manhattan({ x: nx, y: ny }, { x: tx, y: ty });
    if (score > bestScore) {
      bestScore = score;
      best = { x: nx, y: ny };
    }
  }
  if (best) {
    m.x = best.x;
    m.y = best.y;
    return true;
  }
  return false;
}

export const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** The panel's threat line for a monster that is about to do something the player can answer. */
export function threatText(m) {
  if (m.stun > 0) return `${m.name} is stunned.`;
  if (m.kind === 'archer' && m.aiming) return 'Archer aims at you - break line of sight!';
  if (m.kind === 'brute' && m.slamAt) return 'Brute winds up a slam - leave the marked ground!';
  if (m.kind === 'beast' && m.chargeDir) return 'The Beast paws the ground - it will charge!';
  if (m.kind === 'crow' && m.carrying) return `Crow flees with your ${m.carrying}!`;
  return null;
}
