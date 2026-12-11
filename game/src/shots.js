// shots.js — the four screenshot scenes behind ?shot=cover|encounter|return|death.
// Each stages a real game state with the game's own objects (teleport, gear, monster
// intents, log lines) so the frame is a true render of play, and the same seed always
// gives the same frame. Together they show what the brief asks: a complete game with
// seed, region, quest, clue and gear on screen; an ordinary encounter with a real
// tactical choice; the changed pass on the way back; and a run's end with its outcome.

import { isWalkable, setTile, tileAt, W, H } from './world.js';
import { makeMonster, hasLineOfSight } from './actors.js';
import { beginReturnJourney } from './game.js';

/** Nearest walkable, unoccupied tile to (cx, cy), searching outward in rings. */
function spotNear(game, cx, cy) {
  for (let r = 0; r < 14; r += 1) {
    for (let y = cy - r; y <= cy + r; y += 1) {
      for (let x = cx - r; x <= cx + r; x += 1) {
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
        if (!isWalkable(game.region, x, y)) continue;
        const ch = tileAt(game.region, x, y);
        if (ch === '>' || ch === '<' || ch === '~') continue;
        if (game.monsterAt(x, y)) continue;
        if (game.player.x === x && game.player.y === y) continue;
        return { x, y };
      }
    }
  }
  return { x: cx, y: cy };
}

function placePlayer(game, regionIndex, cx, cy) {
  game.regionIndex = regionIndex;
  for (let i = 0; i <= regionIndex; i += 1) game.regions[i].visited = true;
  game.regionsReached = Math.max(game.regionsReached, regionIndex + 1);
  const spot = spotNear(game, cx, cy);
  game.player.x = spot.x;
  game.player.y = spot.y;
  return spot;
}

function placeMonster(game, kind, cx, cy, tweak) {
  const spot = spotNear(game, cx, cy);
  const m = makeMonster(kind, spot.x, spot.y);
  if (tweak) tweak(m);
  game.region.monsters.push(m);
  return m;
}

/** Clear a sight lane between two tiles so an archer's aim line reads in the frame. */
function clearLane(game, a, b) {
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  for (let i = 1; i < steps; i += 1) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / steps);
    const y = Math.round(a.y + ((b.y - a.y) * i) / steps);
    const ch = tileAt(game.region, x, y);
    if (ch === 'T' || ch === '#' || ch === '%') setTile(game.region, x, y, '.');
  }
}

function cover(game) {
  // Mid-climb in the Watchtower Ruins: gear carried, clue known, wolves flanking,
  // an archer drawing a bead, a brute closing in. The whole game on one screen.
  const p = placePlayer(game, 3, 20, 11);
  game.clueKnown = true;
  game.turn = 87;
  game.kills = 6;
  game.player.hp = 19;
  game.player.pack = ['rope', 'lantern', 'cloak', 'stone', 'flask'];
  game.region.monsters = game.region.monsters.filter((m) => m.kind === 'guardian');
  placeMonster(game, 'wolf', p.x - 3, p.y + 2);
  placeMonster(game, 'wolf', p.x + 3, p.y - 2, (m) => { m.hp = 4; });
  const archer = placeMonster(game, 'archer', p.x + 7, p.y - 3);
  clearLane(game, archer, p);
  if (hasLineOfSight(game.region, archer, p)) archer.aiming = true;
  placeMonster(game, 'brute', p.x - 6, p.y - 4);
  placeMonster(game, 'crow', p.x + 5, p.y + 4);
  game.log = [];
  game.say('Region 4/9 - Watchtower Ruins.', 'info');
  game.say('True clue learned from the hermit. The pack is full: choose well.', 'quest');
  game.say('Wolves circle to flank you. Back against a wall, or scatter them.', 'hint');
  game.say('The archer draws a bead on you...', 'bad');
}

function encounter(game) {
  // An ordinary encounter at the River Ford with three answers on the table:
  // leave the brute's marked slam, break the archer's line, or shove a wolf in.
  const ford = game.regions[1];
  const p = placePlayer(game, 1, ford.riverX - 3, ford.fordY);
  game.clueKnown = true;
  game.turn = 41;
  game.kills = 3;
  game.player.hp = 16;
  game.player.pack = ['rope', 'stone', 'flask', 'ration'];
  game.region.monsters = [];
  const brute = placeMonster(game, 'brute', p.x - 2, p.y - 1);
  brute.slamAt = { x: p.x, y: p.y };
  const archer = placeMonster(game, 'archer', ford.riverX + 5, ford.fordY - 2);
  clearLane(game, archer, p);
  if (hasLineOfSight(game.region, archer, p)) archer.aiming = true;
  placeMonster(game, 'wolf', p.x + 1, p.y + 2);
  setTile(game.region, p.x - 1, p.y + 2, 'O'); // a boulder to push, or to hide behind
  game.log = [];
  game.say('Region 2/9 - River Ford. The ford is shallow; the river is not.', 'info');
  game.say('Tactics: step out of the slam, break the archer\'s line,', 'hint');
  game.say('shove the wolf into deep water, or stun with a stone (t).', 'hint');
  game.say('The Brute heaves both fists overhead...', 'bad');
}

function returnJourney(game) {
  // The quest settled, the pass changed: storm, flooded ford, wolves hunting the scent.
  game.clueKnown = true;
  game.player.carryingObjective = game.quest.kind !== 'beast';
  beginReturnJourney(game);
  const ford = game.regions[1];
  const p = placePlayer(game, 1, ford.riverX + 4, ford.fordY + 1);
  game.turn = 196;
  game.kills = 14;
  game.player.hp = 13;
  game.player.pack = ['rope', 'cloak', 'ration'];
  game.region.monsters = game.region.monsters.filter((m) => m.kind !== 'wolf');
  placeMonster(game, 'wolf', p.x + 4, p.y - 2);
  placeMonster(game, 'wolf', p.x + 6, p.y + 2, (m) => { m.hp = 5; });
  const archer = placeMonster(game, 'archer', p.x - 8, p.y - 3);
  clearLane(game, archer, p);
  if (hasLineOfSight(game.region, archer, p)) archer.aiming = true;
  game.log = [];
  game.say(game.quest.done, 'quest');
  game.say('The ford has drowned and the bridge washed away. One plank remains.', 'bad');
  game.say('Wolves hunt your scent through the storm. Keep moving.', 'bad');
}

function death(game) {
  // A run's end in the Ice Gully: permadeath, with the outcome reported in full.
  const p = placePlayer(game, 4, 22, 11);
  game.clueKnown = true;
  game.turn = 143;
  game.kills = 11;
  game.player.hp = 0;
  game.player.pack = ['rope', 'pitons', 'ration'];
  game.region.monsters = [];
  placeMonster(game, 'wolf', p.x - 2, p.y);
  placeMonster(game, 'wolf', p.x + 2, p.y + 1);
  placeMonster(game, 'spitter', p.x + 5, p.y - 3);
  game.phase = 'dead';
  game.causeOfDeath = 'mauled by wolves in the Ice Gully';
  game.log = [];
  game.say('The cold bites through your clothes. (1)', 'bad');
  game.say('You slide across the ice, straight into the pack!', 'bad');
  game.say('You die: mauled by wolves in the Ice Gully.', 'bad');
}

/** Stage the named screenshot scene on a fresh game; returns the screen to show. */
export function stageShot(name, game) {
  if (name === 'encounter') { encounter(game); return 'play'; }
  if (name === 'return') { returnJourney(game); return 'play'; }
  if (name === 'death') { death(game); return 'dead'; }
  cover(game);
  return 'play';
}

export { W, H };
