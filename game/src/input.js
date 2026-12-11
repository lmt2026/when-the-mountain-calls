// input.js — keyboard controls. Arrows, WASD and vi-keys all move (diagonals included);
// the rest is one key per verb, listed on screen and in the help overlay.

const DIRECTIONS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
  q: [-1, -1], e: [1, -1], z: [-1, 1], c: [1, 1],
};

/** The [dx, dy] a key means, or null when the key is not a direction. */
export function directionForKey(key) {
  return DIRECTIONS[key] ?? DIRECTIONS[key.toLowerCase()] ?? null;
}

/**
 * Translate a keydown into a command for main.js:
 * move / wait / pickup / use / throw-mode / shove-mode / help / restart / new-seed /
 * confirm / cancel. Shift with a direction shoves instead of moving.
 */
export function commandForKey(event) {
  const key = event.key;
  const dir = directionForKey(key);
  if (dir && event.shiftKey) return { type: 'shove', dx: dir[0], dy: dir[1] };
  if (dir) return { type: 'move', dx: dir[0], dy: dir[1] };
  switch (key) {
    case '.':
    case ' ':
      return { type: 'wait' };
    case 'g':
    case 'G':
      return { type: 'pickup' };
    case '1': case '2': case '3': case '4': case '5':
      return { type: 'use', index: Number(key) - 1 };
    case 't':
    case 'T':
      return { type: 'throw-mode', kind: 'stone' };
    case 'f':
    case 'F':
      return { type: 'throw-mode', kind: 'flask' };
    case '?':
      return { type: 'help' };
    case 'r':
    case 'R':
      return { type: 'restart' };
    case 'N':
      return { type: 'new-seed' };
    case 'Enter':
      return { type: 'confirm' };
    case 'Escape':
      return { type: 'cancel' };
    default:
      return null;
  }
}
