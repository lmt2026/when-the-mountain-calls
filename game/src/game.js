// game.js — the rules of the climb. One keyboard turn at a time: the player acts, the
// pass answers. Gear found in the regions gates the danger ahead (rope for deep water,
// pitons for scree and wind, a lantern for the dark, a cloak for the cold, and the one
// tool the clue names for the quest itself). Settling the quest changes the pass behind
// you — storm, flood, rockslide, hunting wolves — and the run ends at the Trailhead,
// one way or the other. Death is permanent; the outcome is reported either way.

import { makeRng } from './rng.js';
import { generatePass, tileAt, setTile, isWalkable, BLOCKING, W, H, ITEMS } from './world.js';
import {
  makeMonster, dist, manhattan, hasLineOfSight, lineTiles,
  stepToward, stepAway, DIRS8, threatText,
} from './actors.js';

export const PACK_LIMIT = 5;
const key = (x, y) => y * W + x;

export function createGame(seedText) {
  const genRng = makeRng(seedText);
  const pass = generatePass(genRng);
  const game = {
    seed: String(seedText),
    rng: makeRng(`${seedText}:run`),
    regions: pass.regions,
    quest: pass.quest,
    clue: pass.clue,
    clueKnown: false,
    hermit: pass.hermit,
    trailhead: pass.trailhead,
    regionIndex: 0,
    phase: 'climb', // climb -> return -> won | dead
    turn: 0,
    kills: 0,
    regionsReached: 1,
    banner: null,
    storm: false,
    causeOfDeath: null,
    log: [],
    player: {
      x: pass.trailhead.x,
      y: pass.trailhead.y + 1,
      hp: 24,
      maxHp: 24,
      pack: ['ration', 'stone', 'stone'],
      poison: 0,
      carryingObjective: false,
    },
  };
  for (const region of game.regions) {
    region.monsters = region.monsters.map((m) => makeMonster(m.kind, m.x, m.y));
    region.fire = new Map(); // tile key -> turns left burning
    region.acid = new Map(); // tile key -> turns left corrosive
  }
  game.regions[0].visited = true;
  Object.defineProperty(game, 'region', { get() { return this.regions[this.regionIndex]; } });

  game.say = (text, kind = 'info') => {
    game.log.push({ text, kind });
    if (game.log.length > 80) game.log.shift();
  };
  game.hasGear = (kind) => game.player.pack.includes(kind);
  game.toolName = () => game.quest.tool;
  game.itemName = (kind) => (kind === 'tool' ? game.quest.tool : ITEMS[kind].name);
  game.monsterAt = (x, y) => game.region.monsters.find((m) => m.x === x && m.y === y && m.hp > 0);
  game.itemAt = (x, y) => game.region.items.find((it) => it.x === x && it.y === y);
  game.playerHidden = () => tileAt(game.region, game.player.x, game.player.y) === '"'
    && !game.region.monsters.some((m) => m.hp > 0 && dist(m, game.player) <= 1);
  game.sightRadius = () => {
    if (game.region.dark) return game.hasGear('lantern') ? 10 : 3;
    if (game.storm && game.region.outdoor) return 8;
    return 99;
  };
  game.threats = () => game.region.monsters
    .filter((m) => m.hp > 0)
    .map(threatText)
    .filter(Boolean);

  game.say(`Seed ${game.seed}. ${game.quest.title}. The pass climbs north through nine regions.`, 'quest');
  game.say('Find the hermit on the Scree Slope (3): his clue is true.', 'hint');
  return game;
}

/** Can a monster stand at (x, y)? Rock, other monsters and the player say no. */
export function monsterCanEnter(game, m, x, y, avoidWater = true) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const ch = tileAt(game.region, x, y);
  if (BLOCKING.has(ch) || ch === '>' || ch === '<') return false;
  if (avoidWater && ch === '~') return false;
  if (game.player.x === x && game.player.y === y) return false;
  if (game.hermit && game.regionIndex === game.hermit.region
    && game.hermit.x === x && game.hermit.y === y) return false;
  return !game.monsterAt(x, y);
}

function damagePlayer(game, amount, cause) {
  if (game.phase === 'dead' || game.phase === 'won') return;
  game.player.hp -= amount;
  if (game.player.hp <= 0) {
    game.player.hp = 0;
    game.phase = 'dead';
    game.causeOfDeath = cause;
    game.say(`You die: ${cause}.`, 'bad');
  }
}

function damageMonster(game, m, amount, cause) {
  m.hp -= amount;
  if (m.hp > 0) return false;
  game.kills += 1;
  game.say(`${m.name} dies${cause ? ` (${cause})` : ''}.`, 'good');
  if (m.carrying) {
    game.region.items.push({ x: m.x, y: m.y, kind: m.carrying });
    game.say(`It drops your ${game.itemName(m.carrying)}.`, 'good');
    m.carrying = null;
  }
  if (m.kind === 'beast' && game.quest.kind === 'beast' && game.phase === 'climb') {
    secureObjective(game);
  }
  return true;
}

/** The quest is settled: the pass changes behind you, and the way home is the hard part. */
export function beginReturnJourney(game) {
  secureObjective(game);
}

function secureObjective(game) {
  game.phase = 'return';
  game.storm = true;
  game.banner = 'THE PASS HAS CHANGED - storm and flood. Get back to the Trailhead (1)!';
  game.say(game.quest.done, 'quest');
  game.say('Behind you the pass changes: storm, floodwater, falling rock, hunting wolves.', 'bad');
  // The river rises: the ford drowns and the plank bridge washes away.
  const ford = game.regions[1];
  for (let y = 0; y < H; y += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const x = ford.riverX + dx;
      const ch = tileAt(ford, x, y);
      if (ch === ',' || ch === '=') setTile(ford, x, y, '~');
    }
  }
  setTile(ford, ford.riverX, ford.bridgeY, '='); // one plank survives, if you dare
  // A rockslide chokes the Ruins trail with pushable boulders.
  const ruins = game.regions[3];
  let dropped = 0;
  for (let n = 0; n < 60 && dropped < 5; n += 1) {
    const x = game.rng.int(6, W - 7);
    const y = game.rng.int(4, H - 5);
    if (isWalkable(ruins, x, y) && tileAt(ruins, x, y) !== '>' && tileAt(ruins, x, y) !== '<') {
      setTile(ruins, x, y, 'O');
      dropped += 1;
    }
  }
  // Wolves catch the scent and hunt the lower pass.
  for (const [regionIndex, count] of [[0, 3], [1, 2], [2, 2]]) {
    const region = game.regions[regionIndex];
    for (let n = 0; n < count; n += 1) {
      const spot = [...region.reach]
        .map((k) => ({ x: k % W, y: Math.floor(k / W) }))
        .filter((p) => isWalkable(region, p.x, p.y)
          && !region.monsters.some((m) => m.x === p.x && m.y === p.y));
      if (spot.length > 0) {
        const p = game.rng.pick(spot);
        region.monsters.push(makeMonster('wolf', p.x, p.y));
      }
    }
  }
  for (const region of game.regions) {
    for (const m of region.monsters) if (m.kind === 'guardian') m.awake = true;
  }
}

function learnClue(game, fromHermit) {
  if (!game.clueKnown) {
    game.clueKnown = true;
    game.say(`True clue: ${game.clue}`, 'quest');
  }
  if (fromHermit && !game.hasGear('cloak')) {
    if (game.player.pack.length < PACK_LIMIT) {
      game.player.pack.push('cloak');
      game.say('The hermit presses a Wolfskin Cloak on you: "For the cold above."', 'good');
    } else {
      game.region.items.push({ x: game.player.x, y: game.player.y, kind: 'cloak' });
      game.say('The hermit leaves a Wolfskin Cloak at your feet. Your pack is full.', 'hint');
    }
  }
}

function changeRegion(game, delta) {
  game.regionIndex += delta;
  const region = game.region;
  region.visited = true;
  game.regionsReached = Math.max(game.regionsReached, game.regionIndex + 1);
  const gate = delta > 0 ? region.entry : region.exit;
  game.player.x = Math.min(W - 2, Math.max(1, gate.x + (gate.x === 0 ? 1 : gate.x === W - 1 ? -1 : 0)));
  game.player.y = Math.min(H - 2, Math.max(1, gate.y + (gate.y === 0 ? 1 : gate.y === H - 1 ? -1 : 0)));
  if (game.phase === 'return') {
    for (const m of region.monsters) if (m.kind === 'guardian') m.awake = true;
  }
  game.say(`Region ${game.regionIndex + 1}/9 - ${region.name}.`, 'info');
  if (region.dark && !game.hasGear('lantern')) game.say('Dark. Without a lantern you see almost nothing.', 'bad');
  if (region.cold && !game.hasGear('cloak')) game.say('Bitter cold. Without a cloak it will bite.', 'bad');
}

/** Terrain that moves you: ice slides, scree slips. Pitons make both safe. */
function terrainSlide(game, dx, dy) {
  if (game.hasGear('pitons')) return;
  const p = game.player;
  let ch = tileAt(game.region, p.x, p.y);
  if (ch === '*') {
    let slid = 0;
    while (ch === '*' && slid < 8) {
      const nx = p.x + dx;
      const ny = p.y + dy;
      if (!isWalkable(game.region, nx, ny) || game.monsterAt(nx, ny)) break;
      if (tileAt(game.region, nx, ny) === '>' || tileAt(game.region, nx, ny) === '<') break;
      p.x = nx;
      p.y = ny;
      slid += 1;
      ch = tileAt(game.region, p.x, p.y);
    }
    if (slid > 0) game.say('You slide across the ice!', 'hint');
  } else if (ch === '^' && game.rng.chance(0.35)) {
    const nx = p.x + game.rng.pick([-1, 0, 1]);
    const ny = p.y + 1; // downhill is south, back the way you came
    if (isWalkable(game.region, nx, ny) && !game.monsterAt(nx, ny)
      && tileAt(game.region, nx, ny) !== '>' && tileAt(game.region, nx, ny) !== '<') {
      p.x = nx;
      p.y = ny;
      game.say('Scree slips under your boots; you skid downhill.', 'hint');
    }
  }
}

function bumpObjective(game) {
  if (game.phase !== 'climb') return;
  if (!game.hasGear('tool')) {
    game.say(game.quest.sealed, 'bad');
    game.say(game.clueKnown
      ? `You need the ${game.quest.tool}. The clue says where it lies.`
      : 'A true clue would name the tool for this. The hermit knows.', 'hint');
    return;
  }
  const items = game.region.items;
  const at = items.findIndex((it) => it.kind === 'objective');
  if (at >= 0) items.splice(at, 1);
  game.player.carryingObjective = true;
  game.say(game.quest.kind === 'relic'
    ? `The ${game.quest.tool} cracks the shrine ice. The Sun Relic is yours!`
    : `The ${game.quest.tool} smashes the idol. You take its cursed heart.`, 'quest');
  secureObjective(game);
}

function movePlayer(game, dx, dy) {
  const p = game.player;
  const nx = p.x + dx;
  const ny = p.y + dy;
  const target = game.monsterAt(nx, ny);
  if (target) { // bump to attack
    let dmg = game.rng.int(3, 6);
    if (target.kind === 'beast' && !game.hasGear('tool')) {
      dmg = 1;
      game.say(`Your knife skids off the Beast's hide. (1)`, 'bad');
    } else {
      game.say(`You hit the ${target.name} for ${dmg}.`, 'info');
    }
    damageMonster(game, target, dmg);
    return true;
  }
  if (game.hermit && game.regionIndex === game.hermit.region
    && game.hermit.x === nx && game.hermit.y === ny) {
    game.say('The hermit squints at you. "Climbing, are you? Then listen."', 'info');
    learnClue(game, true);
    return true;
  }
  const ch = tileAt(game.region, nx, ny);
  if (ch === 'O') { // push a boulder
    const bx = nx + dx;
    const by = ny + dy;
    const beyond = tileAt(game.region, bx, by);
    if (isWalkable(game.region, bx, by) && beyond !== '>' && beyond !== '<' && !game.monsterAt(bx, by)) {
      setTile(game.region, nx, ny, '.');
      setTile(game.region, bx, by, beyond === '~' ? ',' : 'O');
      game.say(beyond === '~' ? 'The boulder splashes in, making a stepping stone.' : 'You heave the boulder aside.', 'hint');
      p.x = nx;
      p.y = ny;
      return true;
    }
    game.say('The boulder will not budge that way.', 'hint');
    return false;
  }
  if (!isWalkable(game.region, nx, ny)) return false;
  const item = game.itemAt(nx, ny);
  if (item && item.kind === 'objective') {
    bumpObjective(game);
    return true;
  }
  p.x = nx;
  p.y = ny;
  if (ch === '>') { changeRegion(game, +1); return true; }
  if (ch === '<') {
    if (game.regionIndex === 0) {
      game.say('The trail down to the valley. Not yet: the quest first.', 'hint');
      p.x -= dx;
      p.y -= dy;
      return false;
    }
    changeRegion(game, -1);
    return true;
  }
  if (ch === '?') {
    game.say("The hermit's mark is carved here, old and sure.", 'info');
    learnClue(game, false);
  }
  if (game.regionIndex === 0 && nx === game.trailhead.x && ny === game.trailhead.y) {
    if (game.phase === 'return') {
      game.phase = 'won';
      game.say('You lay the quest to rest at the Trailhead shrine. The mountain lets you go.', 'quest');
      return true;
    }
    game.say('The Trailhead shrine. Begin here; end here.', 'hint');
  }
  const under = game.itemAt(p.x, p.y);
  if (under) {
    game.say(`Here: ${game.itemName(under.kind)} (${ITEMS[under.kind]?.blurb ?? 'the quest itself'}). Press g to take.`, 'hint');
  }
  terrainSlide(game, dx, dy);
  return true;
}

function shove(game, dx, dy) {
  const p = game.player;
  const m = game.monsterAt(p.x + dx, p.y + dy);
  if (!m) {
    game.say('Nothing there to shove.', 'hint');
    return false;
  }
  if (m.kind === 'beast' || m.kind === 'guardian') {
    game.say(`The ${m.name} is far too heavy to shove.`, 'hint');
    return true;
  }
  if (m.kind === 'crow') {
    game.say('The crow flutters out of reach.', 'hint');
    return true;
  }
  const tx = m.x + dx;
  const ty = m.y + dy;
  const dest = tileAt(game.region, tx, ty);
  if (dest === '~') {
    m.x = tx;
    m.y = ty;
    game.say(`You shove the ${m.name} into deep water!`, 'good');
    damageMonster(game, m, 3, 'half-drowned');
    m.stun = Math.max(m.stun, 1);
  } else if (isWalkable(game.region, tx, ty) && !game.monsterAt(tx, ty) && dest !== '>' && dest !== '<') {
    m.x = tx;
    m.y = ty;
    game.say(`You shove the ${m.name} back.`, 'info');
    if (dest === 'x' || dest === 'f') damageMonster(game, m, 2, dest === 'x' ? 'acid' : 'fire');
  } else {
    game.say(`You slam the ${m.name} against the rock!`, 'good');
    damageMonster(game, m, 2, 'rock');
    if (game.rng.chance(0.5)) m.stun = Math.max(m.stun, 1);
  }
  return true;
}

function throwItem(game, kind, dx, dy) {
  const p = game.player;
  const at = p.pack.indexOf(kind);
  if (at < 0) {
    game.say(`No ${game.itemName(kind)} in your pack.`, 'hint');
    return false;
  }
  p.pack.splice(at, 1);
  const range = kind === 'stone' ? 6 : 5;
  let x = p.x;
  let y = p.y;
  for (let step = 0; step < range; step += 1) {
    x += dx;
    y += dy;
    if (BLOCKING.has(tileAt(game.region, x, y))) break;
    const m = game.monsterAt(x, y);
    if (m) {
      if (kind === 'stone') {
        game.say(`Your stone cracks the ${m.name} for 2 and stuns it!`, 'good');
        m.aiming = false;
        m.slamAt = null;
        m.chargeDir = null;
        damageMonster(game, m, 2, 'stone');
        if (m.hp > 0) m.stun = Math.max(m.stun, 1);
      } else {
        ignite(game, x, y);
        game.say(`The flask bursts over the ${m.name}!`, 'good');
      }
      return true;
    }
  }
  if (kind === 'flask') {
    ignite(game, x, y);
    game.say('The flask bursts into flame.', 'info');
  } else {
    game.say('Your stone clatters away.', 'hint');
  }
  return true;
}

function ignite(game, cx, cy) {
  for (let y = cy - 1; y <= cy + 1; y += 1) {
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      const ch = tileAt(game.region, x, y);
      if (ch === '"' || ch === 'T' || ch === '.' || ch === ',' || ch === "'" || ch === ':') {
        if (ch === '"' || ch === 'T' || game.rng.chance(0.6)) {
          setTile(game.region, x, y, 'f');
          game.region.fire.set(key(x, y), 3);
        }
      }
    }
  }
}

function useItem(game, index) {
  const p = game.player;
  const kind = p.pack[index];
  if (!kind) return false;
  if (ITEMS[kind]?.gear) {
    game.say(`${game.itemName(kind)}: ${ITEMS[kind].blurb}. It works while carried.`, 'hint');
    return false;
  }
  p.pack.splice(index, 1);
  if (kind === 'ration') {
    p.hp = Math.min(p.maxHp, p.hp + 8);
    game.say(`You eat. (+8 HP, now ${p.hp})`, 'good');
  } else if (kind === 'herb') {
    p.poison = 0;
    p.hp = Math.min(p.maxHp, p.hp + 3);
    game.say(`Bitter herb: poison cured, +3 HP (now ${p.hp}).`, 'good');
  } else {
    game.say(`Throw it instead: ${kind === 'stone' ? 't' : 'f'}, then a direction.`, 'hint');
    p.pack.splice(index, 0, kind);
    return false;
  }
  return true;
}

function pickup(game) {
  const p = game.player;
  const items = game.region.items;
  const at = items.findIndex((it) => it.x === p.x && it.y === p.y);
  if (at < 0) {
    game.say('Nothing here to take.', 'hint');
    return false;
  }
  const item = items[at];
  if (item.kind === 'objective') {
    bumpObjective(game);
    return true;
  }
  if (p.pack.length >= PACK_LIMIT) {
    game.say(`Your pack is full (${PACK_LIMIT}). Choose what to leave behind.`, 'bad');
    return false;
  }
  items.splice(at, 1);
  p.pack.push(item.kind);
  game.say(`Taken: ${game.itemName(item.kind)} - ${ITEMS[item.kind].blurb}.`, 'good');
  return true;
}

/** One monster's turn. Telegraphs resolve first; then it decides its next intent. */
function monsterTurn(game, m) {
  const p = game.player;
  const region = game.region;
  if (m.hp <= 0 || game.phase === 'dead' || game.phase === 'won') return;
  if (m.poison > 0) {
    m.poison -= 1;
    if (damageMonster(game, m, 1, 'poison')) return;
  }
  if (m.stun > 0) {
    m.stun -= 1;
    return;
  }
  const d = dist(m, p);
  const sees = d <= 9 && hasLineOfSight(region, m, p) && !game.playerHidden();
  if (sees) m.lastSeen = { x: p.x, y: p.y };
  const target = sees ? p : m.lastSeen;

  if (m.kind === 'guardian' && !m.awake) {
    if (d <= 1) {
      m.awake = true;
      game.say('A Shrine Guardian wakes!', 'bad');
    } else return;
  }

  // Resolve telegraphs: the player had a turn to answer them.
  if (m.kind === 'archer' && m.aiming) {
    m.aiming = false;
    if (sees && d <= 8) {
      if (game.rng.chance(0.75)) {
        const dmg = game.rng.int(2, 4);
        game.say(`An arrow hits you for ${dmg}!`, 'bad');
        damagePlayer(game, dmg, 'shot by a bandit archer');
      } else game.say('An arrow whistles past.', 'hint');
    } else game.say('The archer loses the shot.', 'hint');
    return;
  }
  if (m.kind === 'brute' && m.slamAt) {
    const { x: cx, y: cy } = m.slamAt;
    m.slamAt = null;
    game.shake = 6;
    game.say('The Brute slams the ground!', 'bad');
    for (let y = cy - 1; y <= cy + 1; y += 1) {
      for (let x = cx - 1; x <= cx + 1; x += 1) {
        const ch = tileAt(region, x, y);
        if (ch === 'O' || ch === 'T') setTile(region, x, y, ',');
      }
    }
    if (Math.abs(p.x - cx) <= 1 && Math.abs(p.y - cy) <= 1) {
      const dmg = game.rng.int(4, 7);
      game.say(`The slam catches you for ${dmg}!`, 'bad');
      damagePlayer(game, dmg, 'crushed by a brute');
    }
    for (const other of region.monsters) {
      if (other !== m && other.hp > 0 && Math.abs(other.x - cx) <= 1 && Math.abs(other.y - cy) <= 1) {
        damageMonster(game, other, game.rng.int(3, 6), 'the slam');
      }
    }
    return;
  }
  if (m.kind === 'beast' && m.chargeDir) {
    const [dx, dy] = m.chargeDir;
    m.chargeDir = null;
    game.shake = 6;
    for (let step = 0; step < 7; step += 1) {
      const nx = m.x + dx;
      const ny = m.y + dy;
      if (BLOCKING.has(tileAt(region, nx, ny))) {
        game.say('The Beast crashes into stone and staggers!', 'good');
        m.stun = 2;
        damageMonster(game, m, 3, 'the crash');
        return;
      }
      m.x = nx;
      m.y = ny;
      if (m.x === p.x && m.y === p.y) {
        const dmg = game.rng.int(5, 8);
        game.say(`The Beast's charge hurls you for ${dmg}!`, 'bad');
        damagePlayer(game, dmg, 'gored by the Beast');
        const kx = p.x + dx;
        const ky = p.y + dy;
        if (isWalkable(region, kx, ky) && !game.monsterAt(kx, ky)) { p.x = kx; p.y = ky; }
        return;
      }
    }
    game.say('The Beast thunders past.', 'hint');
    return;
  }

  if (!target) { // wander its home ground
    if (game.rng.chance(0.4)) {
      const [dx, dy] = game.rng.pick(DIRS8);
      if (monsterCanEnter(game, m, m.x + dx, m.y + dy)) { m.x += dx; m.y += dy; }
    }
    return;
  }

  switch (m.kind) {
    case 'wolf': {
      const pack = region.monsters.filter((o) => o.kind === 'wolf' && o.hp > 0 && o !== m);
      if (m.hp <= 2 && pack.length === 0 && d <= 3) {
        stepAway(game, m, p.x, p.y);
        return;
      }
      if (d <= 1 && sees) {
        const dmg = game.rng.int(1, 3);
        game.say(`A wolf bites you for ${dmg}.`, 'bad');
        damagePlayer(game, dmg, 'mauled by wolves');
        return;
      }
      // Flank: aim for the tile opposite a packmate, so standing in the open is punished.
      let tx = target.x;
      let ty = target.y;
      if (pack.length > 0 && sees) {
        const mate = pack[0];
        tx = p.x + Math.sign(p.x - mate.x);
        ty = p.y + Math.sign(p.y - mate.y);
      }
      stepToward(game, m, tx, ty);
      return;
    }
    case 'archer': {
      if (sees && d >= 3 && d <= 7) {
        m.aiming = true;
        game.say('The archer draws a bead on you...', 'bad');
      } else if (d < 3) stepAway(game, m, p.x, p.y);
      else stepToward(game, m, target.x, target.y);
      return;
    }
    case 'brute': {
      if (sees && d <= 2) {
        m.slamAt = { x: p.x, y: p.y };
        game.say('The Brute heaves both fists overhead...', 'bad');
      } else if (game.turn % 2 === 0) stepToward(game, m, target.x, target.y);
      return;
    }
    case 'spitter': {
      if (sees && d >= 2 && d <= 5) {
        setTile(region, p.x, p.y, 'x');
        region.acid.set(key(p.x, p.y), 4);
        if (game.rng.chance(0.7)) {
          const dmg = game.rng.int(1, 3);
          p.poison = Math.max(p.poison, 3);
          game.say(`Acid splashes you for ${dmg} and poisons you!`, 'bad');
          damagePlayer(game, dmg, 'dissolved by a spitter');
        } else game.say('Acid sizzles where you stood.', 'hint');
      } else if (d < 2) stepAway(game, m, p.x, p.y);
      else stepToward(game, m, target.x, target.y);
      return;
    }
    case 'crow': {
      if (m.carrying) {
        if (d <= 2) stepAway(game, m, p.x, p.y);
        return;
      }
      if (d <= 1 && sees && p.pack.length > 0) {
        const consumables = p.pack.filter((k) => !ITEMS[k]?.gear);
        const loot = consumables.length > 0 ? game.rng.pick(consumables) : game.rng.pick(p.pack);
        p.pack.splice(p.pack.indexOf(loot), 1);
        m.carrying = loot;
        m.fleeing = true;
        game.say(`A crow snatches your ${game.itemName(loot)} and flaps away!`, 'bad');
        stepAway(game, m, p.x, p.y);
      } else stepToward(game, m, target.x, target.y, false);
      return;
    }
    case 'guardian': {
      if (d <= 1 && sees) {
        const dmg = game.rng.int(3, 5);
        game.say(`The Guardian's stone fist hits you for ${dmg}.`, 'bad');
        damagePlayer(game, dmg, 'struck down by a shrine guardian');
      } else stepToward(game, m, target.x, target.y);
      return;
    }
    case 'beast': {
      const aligned = (m.x === p.x || m.y === p.y || Math.abs(m.x - p.x) === Math.abs(m.y - p.y));
      if (sees && aligned && d >= 2 && d <= 6) {
        m.chargeDir = [Math.sign(p.x - m.x), Math.sign(p.y - m.y)];
        game.say('The Beast paws the ground, eyes fixed on you...', 'bad');
      } else if (d <= 1 && sees) {
        const dmg = game.rng.int(3, 5);
        game.say(`The Beast mauls you for ${dmg}.`, 'bad');
        damagePlayer(game, dmg, 'mauled by the Beast');
      } else stepToward(game, m, target.x, target.y);
      return;
    }
    default:
  }
}

/** Fire, acid, cold, wind and floodwater: the pass itself takes a turn. */
function environmentTurn(game) {
  const p = game.player;
  const region = game.region;
  // Fire burns and spreads through grass and pine.
  const newFire = [];
  for (const [k, turns] of [...region.fire]) {
    const x = k % W;
    const y = Math.floor(k / W);
    if (p.x === x && p.y === y) {
      game.say('You are standing in fire! (2)', 'bad');
      damagePlayer(game, 2, 'burned alive');
    }
    for (const m of region.monsters) {
      if (m.hp > 0 && m.x === x && m.y === y) damageMonster(game, m, 2, 'fire');
    }
    if (turns <= 1) {
      region.fire.delete(k);
      if (tileAt(region, x, y) === 'f') setTile(region, x, y, ',');
    } else {
      region.fire.set(k, turns - 1);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ch = tileAt(region, x + dx, y + dy);
        if ((ch === '"' || ch === 'T') && game.rng.chance(0.3)) newFire.push([x + dx, y + dy]);
      }
    }
  }
  for (const [x, y] of newFire) {
    setTile(region, x, y, 'f');
    region.fire.set(key(x, y), 3);
  }
  // Acid pools corrode whoever stands in them, then fade.
  for (const [k, turns] of [...region.acid]) {
    const x = k % W;
    const y = Math.floor(k / W);
    if (p.x === x && p.y === y) {
      game.say('Acid eats at your boots. (1)', 'bad');
      damagePlayer(game, 1, 'dissolved in acid');
    }
    for (const m of region.monsters) {
      if (m.hp > 0 && m.x === x && m.y === y && m.kind !== 'spitter') damageMonster(game, m, 1, 'acid');
    }
    if (turns <= 1) {
      region.acid.delete(k);
      if (tileAt(region, x, y) === 'x') setTile(region, x, y, ',');
    } else region.acid.set(k, turns - 1);
  }
  if (p.poison > 0) {
    p.poison -= 1;
    game.say('Poison burns in your veins. (1)', 'bad');
    damagePlayer(game, 1, 'poisoned');
  }
  // Deep water without a rope sweeps you downstream.
  if (tileAt(region, p.x, p.y) === '~' && !game.hasGear('rope')) {
    game.say('The current takes you! (2) A rope would hold you.', 'bad');
    damagePlayer(game, 2, 'drowned in the ford');
    if (isWalkable(region, p.x, p.y + 1) && !game.monsterAt(p.x, p.y + 1)) p.y += 1;
  }
  // Cold bites the uncloaked, a little at a time.
  if (region.cold && !game.hasGear('cloak') && game.turn % 4 === 0) {
    game.say('The cold bites through your clothes. (1)', 'bad');
    damagePlayer(game, 1, 'frozen on the mountain');
  }
  // Wind on the ridge (and everywhere outdoors once the storm rises) shoves the unprepared.
  if ((region.windy || (game.storm && region.outdoor)) && game.turn % 5 === 0 && !game.hasGear('pitons')) {
    const dx = game.rng.pick([-1, 1]);
    const nx = p.x + dx;
    if (isWalkable(region, nx, p.y) && !game.monsterAt(nx, p.y)
      && tileAt(region, nx, p.y) !== '>' && tileAt(region, nx, p.y) !== '<') {
      p.x = nx;
      game.say('A gust shoves you sideways! Pitons would anchor you.', 'hint');
    }
  }
}

/**
 * The player's one action for this turn. Returns true when the turn was spent
 * (the pass then answers); false for a refused move that costs nothing.
 */
export function playerAct(game, action) {
  if (game.phase === 'dead' || game.phase === 'won') return false;
  game.monsterCanEnter = (m, x, y, avoidWater) => monsterCanEnter(game, m, x, y, avoidWater);
  let spent = false;
  switch (action.type) {
    case 'move': spent = movePlayer(game, action.dx, action.dy); break;
    case 'wait': spent = true; break;
    case 'pickup': spent = pickup(game); break;
    case 'use': spent = useItem(game, action.index); break;
    case 'throw': spent = throwItem(game, action.kind, action.dx, action.dy); break;
    case 'shove': spent = shove(game, action.dx, action.dy); break;
    default: spent = false;
  }
  if (!spent) return false;
  game.turn += 1;
  if (game.banner && game.turn % 7 === 0) game.banner = null;
  for (const m of [...game.region.monsters]) monsterTurn(game, m);
  game.region.monsters = game.region.monsters.filter((m) => m.hp > 0);
  environmentTurn(game);
  return true;
}

/** Outcome lines for the end screen: the run reports itself, win or lose. */
export function outcomeLines(game) {
  const questLine = game.phase === 'won'
    ? `Quest complete: ${game.quest.title}.`
    : `Quest failed: ${game.quest.title}.`;
  return [
    questLine,
    `Seed ${game.seed} - reached region ${game.regionsReached}/9 (${game.region.name})`,
    `Turns ${game.turn} - monsters slain ${game.kills} - HP ${game.player.hp}/${game.player.maxHp}`,
    game.phase === 'won'
      ? 'You came back down through the changed pass alive.'
      : `Cause of death: ${game.causeOfDeath ?? 'the mountain'}.`,
  ];
}
