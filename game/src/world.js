// world.js — the seeded mountain pass: nine connected regions, generated once per seed.
// Each region is a 44x22 tile map with its own terrain and dangers. The seed also sets the
// one quest (recover a relic, break a curse, or drive out a beast), where the gear that
// gates the danger lies, and the true clue that points the way.

export const W = 44;
export const H = 22;

/** Tiles that stop movement. Boulders (O) can be pushed; the rest cannot. */
export const BLOCKING = new Set(['T', '#', '%', 'O']);
/** Tiles that stop sight: pines, cliffs, crystals, boulders. */
export const OPAQUE = new Set(['T', '#', '%', 'O']);

/** The nine regions in climbing order, with their place on the 3x3 minimap. */
export const REGIONS = [
  { name: 'Trailhead Pines', col: 0, row: 2, outdoor: true },
  { name: 'River Ford', col: 1, row: 2, outdoor: true },
  { name: 'Scree Slope', col: 2, row: 2, outdoor: true },
  { name: 'Watchtower Ruins', col: 2, row: 1, outdoor: true },
  { name: 'Ice Gully', col: 1, row: 1, outdoor: true, cold: true },
  { name: 'Crystal Dark', col: 0, row: 1, outdoor: false, dark: true },
  { name: 'Storm Ridge', col: 0, row: 0, outdoor: true, cold: true, windy: true },
  { name: "Beast's Hollow", col: 1, row: 0, outdoor: true, cold: true },
  { name: 'Summit Shrine', col: 2, row: 0, outdoor: true, cold: true },
];

/** Direction from region i to region i+1, as [dx, dy]. The pass snakes up the mountain. */
const NEXT_DIR = [[1, 0], [1, 0], [0, -1], [-1, 0], [-1, 0], [0, -1], [1, 0], [1, 0]];

export const QUESTS = {
  relic: {
    title: 'Recover the Sun Relic',
    objective: 'Sun Relic',
    glyph: '$',
    tool: 'Ember Pick',
    toolGlyph: ')',
    sealed: 'The Sun Relic sleeps frozen in shrine ice.',
    done: 'You hold the Sun Relic. Now get back down to the Trailhead.',
  },
  curse: {
    title: 'Break the Curse',
    objective: 'Cursed Idol Heart',
    glyph: 'I',
    tool: 'Iron Hammer',
    toolGlyph: ')',
    sealed: 'The idol hums with the curse. Bare hands cannot break it.',
    done: 'The idol cracks. You carry its heart down to burn at the Trailhead.',
  },
  beast: {
    title: 'Drive Out the Beast',
    objective: 'the Beast',
    glyph: '&',
    tool: 'Silver Spear',
    toolGlyph: ')',
    sealed: "The Beast's hide turns ordinary blades.",
    done: 'The Beast is driven out. The pass is yours to descend.',
  },
};

/** Everything that can lie on the ground or ride in the pack. */
export const ITEMS = {
  rope: { name: 'Rope', glyph: '(', gear: true, blurb: 'cross deep water safely' },
  pitons: { name: 'Pitons', glyph: '(', gear: true, blurb: 'no slides, no wind push' },
  lantern: { name: 'Lantern', glyph: '(', gear: true, blurb: 'see far in the dark' },
  cloak: { name: 'Wolfskin Cloak', glyph: '(', gear: true, blurb: 'the cold cannot bite' },
  tool: { name: 'Quest Tool', glyph: ')', gear: true, blurb: 'the clue names it' },
  ration: { name: 'Trail Ration', glyph: '!', blurb: 'eat: heal 8' },
  stone: { name: 'Throwing Stone', glyph: '!', blurb: 'throw: 2 dmg + stun' },
  flask: { name: 'Fire Flask', glyph: '!', blurb: 'throw: sets ground ablaze' },
  herb: { name: 'Bitter Herb', glyph: '!', blurb: 'chew: cure poison, heal 3' },
};

const idx = (x, y) => y * W + x;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const tileAt = (region, x, y) => (inBounds(x, y) ? region.tiles[idx(x, y)] : '#');
export const setTile = (region, x, y, ch) => { if (inBounds(x, y)) region.tiles[idx(x, y)] = ch; };
export const isWalkable = (region, x, y) => inBounds(x, y) && !BLOCKING.has(tileAt(region, x, y));

/** Scatter `count` tiles of `ch` over ground-like tiles. */
function scatter(rng, region, ch, count, over = ['.', ',', "'", ':', '-']) {
  for (let n = 0; n < count; n += 1) {
    const x = rng.int(1, W - 2);
    const y = rng.int(1, H - 2);
    if (over.includes(tileAt(region, x, y))) setTile(region, x, y, ch);
  }
}

/** A blobby patch of terrain around (cx, cy). */
function blob(rng, region, ch, cx, cy, radius, over = ['.', ',', "'", ':', '-']) {
  for (let y = cy - radius; y <= cy + radius; y += 1) {
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= radius && rng.chance(1 - d / (radius + 1.5)) && over.includes(tileAt(region, x, y))) {
        setTile(region, x, y, ch);
      }
    }
  }
}

/** Carve a walkable corridor from a to b (jittered L), clearing what blocks it. */
function carvePath(rng, region, a, b, floor = '.') {
  let { x, y } = a;
  let guard = 0;
  while ((x !== b.x || y !== b.y) && guard < 400) {
    guard += 1;
    if (BLOCKING.has(tileAt(region, x, y))) setTile(region, x, y, floor);
    const dx = Math.sign(b.x - x);
    const dy = Math.sign(b.y - y);
    if (dx !== 0 && (dy === 0 || rng.chance(0.65))) x += dx;
    else if (dy !== 0) y += dy;
    else x += dx;
    if (rng.chance(0.18)) { // wander a little, so the trail feels walked, not ruled
      const wx = x + rng.pick([-1, 0, 1]);
      const wy = y + rng.pick([-1, 0, 1]);
      if (inBounds(wx, wy) && BLOCKING.has(tileAt(region, wx, wy))) setTile(region, wx, wy, floor);
    }
  }
  if (BLOCKING.has(tileAt(region, b.x, b.y))) setTile(region, b.x, b.y, floor);
}

/** Tiles reachable from `from` through walkable ground (boulders count as walls here). */
export function reachable(region, from) {
  const seen = new Set([idx(from.x, from.y)]);
  const queue = [from];
  while (queue.length > 0) {
    const { x, y } = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (inBounds(nx, ny) && !seen.has(idx(nx, ny)) && isWalkable(region, nx, ny)) {
        seen.add(idx(nx, ny));
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return seen;
}

/** A random reachable, unoccupied tile, optionally far from the gates. */
function freeSpot(rng, region, reach, taken, minGateDist = 0) {
  const options = [];
  for (const key of reach) {
    const x = key % W;
    const y = Math.floor(key / W);
    const ch = tileAt(region, x, y);
    if (ch === '>' || ch === '<' || ch === '~' || ch === '+') continue;
    if (taken.has(key)) continue;
    const gateDist = Math.min(
      Math.abs(x - region.entry.x) + Math.abs(y - region.entry.y),
      Math.abs(x - region.exit.x) + Math.abs(y - region.exit.y),
    );
    if (gateDist >= minGateDist) options.push({ x, y });
  }
  return options.length > 0 ? rng.pick(options) : null;
}

/** Theme recipes: base ground, scatter table, and a signature feature per region. */
function paintRegion(rng, region) {
  const i = region.index;
  const base = ['.', '.', '.', ',', '-', '"', '"', 'T'][i] ?? '.';
  const ground = [',', "'", ':', ':', "'", "'", "'", "'"][i] ?? '.';
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      setTile(region, x, y, rng.chance(0.72) ? ground : base === '"' ? '.' : base);
    }
  }
  if (i === 0) { // Trailhead Pines: thick pines, grass, a worn trail
    scatter(rng, region, 'T', 150);
    scatter(rng, region, '"', 90);
    scatter(rng, region, '-', 40);
    blob(rng, region, '"', rng.int(8, 16), rng.int(5, 9), 3);
    blob(rng, region, '"', rng.int(28, 36), rng.int(12, 17), 3);
  } else if (i === 1) { // River Ford: a river across the middle, one shallow ford, one plank bridge
    scatter(rng, region, 'T', 70);
    scatter(rng, region, '"', 60);
    scatter(rng, region, ';', 40);
    const riverX = rng.int(19, 24);
    region.riverX = riverX;
    for (let y = 0; y < H; y += 1) {
      for (let dx = -1; dx <= 1; dx += 1) setTile(region, riverX + dx, y, '~');
    }
    region.fordY = rng.int(6, 15);
    for (let dx = -1; dx <= 1; dx += 1) setTile(region, riverX + dx, region.fordY, ',');
    region.bridgeY = region.fordY > 10 ? rng.int(3, 6) : rng.int(15, 18);
    for (let dx = -1; dx <= 1; dx += 1) setTile(region, riverX + dx, region.bridgeY, '=');
  } else if (i === 2) { // Scree Slope: loose stone everywhere, boulders, sparse pines
    scatter(rng, region, '^', 260);
    scatter(rng, region, '#', 60);
    scatter(rng, region, 'T', 26);
    scatter(rng, region, '"', 30);
    for (let n = 0; n < 7; n += 1) scatter(rng, region, 'O', 1, ['^', '.', ',']);
  } else if (i === 3) { // Watchtower Ruins: broken walls with doors, grass in the courtyards
    scatter(rng, region, '"', 110);
    scatter(rng, region, 'T', 40);
    scatter(rng, region, '#', 30);
    for (let r = 0; r < 3; r += 1) {
      const rx = rng.int(4, W - 16);
      const ry = rng.int(3, H - 9);
      const rw = rng.int(8, 13);
      const rh = rng.int(5, 7);
      for (let x = rx; x < rx + rw; x += 1) { setTile(region, x, ry, '#'); setTile(region, x, ry + rh - 1, '#'); }
      for (let y = ry; y < ry + rh; y += 1) { setTile(region, rx, y, '#'); setTile(region, rx + rw - 1, y, '#'); }
      setTile(region, rx + rng.int(1, rw - 2), ry + rh - 1, '+'); // a door gap
      setTile(region, rx, ry + rng.int(1, rh - 2), '+');
      scatter(rng, region, '#', 4); // rubble
    }
  } else if (i === 4) { // Ice Gully: a frozen lake to slide on, snow, cliff teeth
    scatter(rng, region, '#', 80);
    scatter(rng, region, 'T', 30);
    blob(rng, region, '*', rng.int(16, 28), rng.int(8, 14), 6, ["'", '.', ',']);
    blob(rng, region, '*', rng.int(8, 14), rng.int(5, 9), 4, ["'", '.', ',']);
    scatter(rng, region, '*', 60, ["'", '.', ',']);
  } else if (i === 5) { // Crystal Dark: cave floor, crystal clusters, rock ribs
    scatter(rng, region, '#', 150);
    scatter(rng, region, '%', 70);
    blob(rng, region, '%', rng.int(10, 18), rng.int(6, 10), 3, [':']);
    blob(rng, region, '%', rng.int(26, 34), rng.int(11, 16), 3, [':']);
    scatter(rng, region, '~', 24, [':']); // black pools
  } else if (i === 6) { // Storm Ridge: narrow snow spine, cliffs, wind-scoured stone
    scatter(rng, region, '#', 170);
    scatter(rng, region, '^', 90, ["'", '.', ',']);
    scatter(rng, region, '*', 50, ["'", '.', ',']);
    for (let n = 0; n < 5; n += 1) scatter(rng, region, 'O', 1, ["'", '^']);
  } else if (i === 7) { // Beast's Hollow: bones of pines, grass, a lair clearing
    scatter(rng, region, 'T', 90);
    scatter(rng, region, '"', 80);
    scatter(rng, region, '#', 50);
    blob(rng, region, '.', rng.int(20, 26), rng.int(9, 13), 4, ["'", '"', 'T']);
  } else { // Summit Shrine: snow, standing stones, the altar platform
    scatter(rng, region, '#', 60);
    scatter(rng, region, '*', 70, ["'", '.', ',']);
    scatter(rng, region, 'T', 14);
    const ax = W - 9;
    const ay = Math.floor(H / 2);
    region.altar = { x: ax, y: ay };
    for (let y = ay - 3; y <= ay + 3; y += 1) {
      for (let x = ax - 4; x <= ax + 3; x += 1) setTile(region, x, y, rng.chance(0.5) ? "'" : '.');
    }
    for (const [dx, dy] of [[-4, -3], [3, -3], [-4, 3], [3, 3], [0, -3], [0, 3]]) {
      setTile(region, ax + dx, ay + dy, '#'); // standing stones
    }
    setTile(region, ax, ay, '+');
  }
  // Cliff border all round; gates are cut into it afterwards.
  for (let x = 0; x < W; x += 1) { setTile(region, x, 0, '#'); setTile(region, x, H - 1, '#'); }
  for (let y = 0; y < H; y += 1) { setTile(region, 0, y, '#'); setTile(region, W - 1, y, '#'); }
}

/** Where a gate sits on the edge facing [dx, dy], and the tile just inside it. */
function gateSpot(rng, dir) {
  if (dir[0] === 1) return { x: W - 1, y: rng.int(5, H - 6) };
  if (dir[0] === -1) return { x: 0, y: rng.int(5, H - 6) };
  if (dir[1] === 1) return { x: rng.int(8, W - 9), y: H - 1 };
  return { x: rng.int(8, W - 9), y: 0 };
}

/** Monster rosters per region: [kind, count] pairs, danger rising with altitude. */
const ROSTERS = [
  [['wolf', 2]],
  [['wolf', 2], ['archer', 1], ['crow', 1]],
  [['wolf', 3], ['crow', 1], ['archer', 1]],
  [['brute', 1], ['archer', 2], ['wolf', 2]],
  [['wolf', 3], ['spitter', 1], ['archer', 1]],
  [['spitter', 2], ['brute', 1], ['wolf', 2]],
  [['archer', 2], ['wolf', 3], ['brute', 1]],
  [['brute', 1], ['spitter', 1], ['wolf', 3], ['guardian', 1]],
  [['guardian', 2], ['archer', 1]],
];

/**
 * Build the whole pass for a seed: nine regions, the seed's quest, gear and clue placed
 * where the clue says they are. Returns everything game.js needs to start a run.
 */
export function generatePass(rng) {
  const questKind = rng.pick(['relic', 'curse', 'beast']);
  const quest = { kind: questKind, ...QUESTS[questKind] };
  const toolRegion = rng.pick([5, 6]); // Crystal Dark or Storm Ridge (0-based)
  const regions = REGIONS.map((def, index) => ({
    ...def,
    index,
    tiles: new Array(W * H).fill('.'),
    items: [],
    monsters: [],
    visited: false,
    entry: null,
    exit: null,
    riverX: -1,
    fordY: -1,
    bridgeY: -1,
    altar: null,
  }));

  for (const region of regions) {
    paintRegion(rng, region);
    const i = region.index;
    // Entry gate faces back down the pass; exit gate faces up. Region 1 is entered from
    // the trailhead (west edge), region 9 has no exit: the shrine is the top.
    const entryDir = i === 0 ? [-1, 0] : NEXT_DIR[i - 1].map((v) => -v);
    region.entry = gateSpot(rng, entryDir);
    region.exit = i === 8 ? { ...region.altar } : gateSpot(rng, NEXT_DIR[i]);
    setTile(region, region.entry.x, region.entry.y, '<');
    if (i < 8) setTile(region, region.exit.x, region.exit.y, '>');
    const inside = (g) => ({
      x: Math.min(W - 2, Math.max(1, g.x + (g.x === 0 ? 1 : g.x === W - 1 ? -1 : 0))),
      y: Math.min(H - 2, Math.max(1, g.y + (g.y === 0 ? 1 : g.y === H - 1 ? -1 : 0))),
    });
    carvePath(rng, region, inside(region.entry), inside(region.exit), i === 5 ? ':' : '.');
    if (i === 1) { // the trail crosses the river at the ford, whatever the scatter did
      carvePath(rng, region, inside(region.entry), { x: region.riverX - 2, y: region.fordY });
      carvePath(rng, region, { x: region.riverX + 2, y: region.fordY }, inside(region.exit));
    }
    if (i === 8) carvePath(rng, region, inside(region.entry), region.altar, "'");
    // Guarantee the way through: if the exit is still cut off, rule a straight trail.
    let reach = reachable(region, inside(region.entry));
    if (!reach.has(idx(inside(region.exit).x, inside(region.exit).y))) {
      let { x, y } = inside(region.entry);
      const target = inside(region.exit);
      while (x !== target.x) { x += Math.sign(target.x - x); if (BLOCKING.has(tileAt(region, x, y))) setTile(region, x, y, '.'); }
      while (y !== target.y) { y += Math.sign(target.y - y); if (BLOCKING.has(tileAt(region, x, y))) setTile(region, x, y, '.'); }
      reach = reachable(region, inside(region.entry));
    }
    region.reach = reach;
  }

  const taken = regions.map(() => new Set());
  const place = (regionIndex, kind, minGateDist = 4) => {
    const region = regions[regionIndex];
    const spot = freeSpot(rng, region, region.reach, taken[regionIndex], minGateDist);
    if (spot) {
      region.items.push({ ...spot, kind });
      taken[regionIndex].add(idx(spot.x, spot.y));
    }
    return spot;
  };

  // Gear that gates the danger, each before the danger it answers.
  place(1, 'rope'); // River Ford cache
  place(2, 'pitons'); // Scree Slope
  place(3, 'lantern'); // Watchtower Ruins
  const toolSpot = place(toolRegion, 'tool', 6);
  // Consumables sprinkled up the pass.
  for (let i = 0; i < 9; i += 1) {
    place(i, rng.pick(['ration', 'stone', 'flask', 'herb']));
    if (i >= 2) place(i, rng.pick(['ration', 'stone', 'stone', 'flask']));
    if (i >= 5) place(i, rng.pick(['ration', 'herb', 'flask']));
  }
  // The hermit waits on the Scree Slope; his mark is carved in the Ruins.
  const hermitSpot = freeSpot(rng, regions[2], regions[2].reach, taken[2], 5);
  if (hermitSpot) taken[2].add(idx(hermitSpot.x, hermitSpot.y));
  const markSpot = freeSpot(rng, regions[3], regions[3].reach, taken[3], 5);
  if (markSpot) {
    setTile(regions[3], markSpot.x, markSpot.y, '?');
    taken[3].add(idx(markSpot.x, markSpot.y));
  }
  // The objective waits at the summit shrine (the Beast lairs one region below it).
  const summit = regions[8];
  let objectiveSpot = null;
  if (questKind !== 'beast') {
    objectiveSpot = { x: summit.altar.x, y: summit.altar.y };
    summit.items.push({ ...objectiveSpot, kind: 'objective' });
  }
  // Trailhead shrine: where the run begins, and where it must end.
  const trailhead = { x: regions[0].entry.x + 2, y: regions[0].entry.y };
  setTile(regions[0], trailhead.x, trailhead.y, '+');
  setTile(regions[0], trailhead.x, trailhead.y - 1, '.');
  setTile(regions[0], trailhead.x, trailhead.y + 1, '.');

  // Monsters, spawned away from the gates so no region opens with an ambush on the doorstep.
  for (const region of regions) {
    for (const [kind, count] of ROSTERS[region.index]) {
      for (let n = 0; n < count; n += 1) {
        const spot = freeSpot(rng, region, region.reach, taken[region.index], 7);
        if (spot) {
          region.monsters.push({ kind, ...spot });
          taken[region.index].add(idx(spot.x, spot.y));
        }
      }
    }
  }
  if (questKind === 'beast') {
    const hollow = regions[7];
    const spot = freeSpot(rng, hollow, hollow.reach, taken[7], 10)
      ?? { x: Math.floor(W / 2), y: Math.floor(H / 2) };
    hollow.monsters.push({ kind: 'beast', ...spot });
  }

  const toolRegionName = REGIONS[toolRegion].name;
  const clue = questKind === 'relic'
    ? `The Sun Relic sleeps in shrine ice (9). Free it with the Ember Pick, lost in the ${toolRegionName} (${toolRegion + 1}). Mind the river coming back: it rises angry.`
    : questKind === 'curse'
      ? `The idol at the Summit Shrine (9) hums with the curse. Smash it with the Iron Hammer, lost in the ${toolRegionName} (${toolRegion + 1}), and burn its heart at the Trailhead.`
      : `The Beast lairs in the Hollow (8); its hide turns ordinary blades. The Silver Spear lies in the ${toolRegionName} (${toolRegion + 1}). Bait its charge into stone.`;

  return {
    regions,
    quest,
    clue,
    toolRegion,
    toolSpot,
    hermit: hermitSpot ? { region: 2, ...hermitSpot } : null,
    trailhead,
    objectiveSpot,
  };
}
