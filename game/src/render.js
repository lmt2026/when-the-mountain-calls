// render.js — drawing the pass in ASCII. The map is glyphs on a canvas, animated per
// character: water shimmers, grass sways, crystals sparkle, snow falls on the high
// regions and in the storm. Telegraphs are drawn on the ground itself (the archer's
// aim line, the brute's marked slam, the Beast's charge lane) so a screenshot shows
// the tactical choice, not just the scenery. The panel names the seed, the region,
// the quest, the true clue and the gear, readable at a glance.

import { W, H, REGIONS, ITEMS, tileAt } from './world.js';
import { MONSTERS, lineTiles, threatText } from './actors.js';
import { outcomeLines } from './game.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const MAP_X = 14;
const MAP_Y = 62;
const CELL_W = 17;
const CELL_H = 27;
const PANEL_X = 778;
const PANEL_W = 488;
const FONT = '"Cascadia Mono","JetBrains Mono",Consolas,"DejaVu Sans Mono",monospace';

const TILE_COLORS = {
  '.': '#4b5568', ',': '#7d8aa0', '-': '#97865e', '"': '#4d9e57', T: '#2f8f57',
  '~': '#2f9fd8', ';': '#5c7a5a', '^': '#a08b6d', '*': '#bfe3f5', "'": '#c3cedd',
  ':': '#6e6259', '%': '#c084fc', '#': '#79839a', O: '#b0a696', '=': '#c19a5b',
  '+': '#e8c15a', '>': '#ffd75e', '<': '#ffd75e', '?': '#7dd3fc', x: '#a3e635', f: '#fb923c',
};
const MONSTER_COLORS = {
  wolf: '#d8c3a5', archer: '#f87171', brute: '#ef4444', spitter: '#a3e635',
  crow: '#e5e7eb', guardian: '#fca5a5', beast: '#ff3b30',
};

function wrap(text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(' ')) {
    if (line.length + word.length + 1 > width && line.length > 0) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/** Animated glyph for a tile: the per-character life of the map. */
function animatedGlyph(ch, x, y, t) {
  const phase = Math.floor(t / 550);
  if (ch === '~') return (x + y + phase) % 2 === 0 ? '~' : '-';
  if (ch === '"') return (x + Math.floor(t / 900)) % 3 === 0 ? "'" : '"';
  if (ch === '%') return (x * 7 + y * 13 + phase) % 11 === 0 ? '*' : '%';
  if (ch === 'f') return Math.floor(t / 160 + x + y) % 2 === 0 ? 'f' : '^';
  if (ch === '*') return (x * 3 + y + phase) % 9 === 0 ? '+' : '*';
  return ch;
}

function drawMap(ctx, game, t) {
  const region = game.region;
  const radius = game.sightRadius();
  const p = game.player;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Telegraph ground first, so glyphs sit on top of the danger.
  for (const m of region.monsters) {
    if (m.hp <= 0) continue;
    if (m.kind === 'brute' && m.slamAt) {
      ctx.fillStyle = `rgba(239,68,68,${0.24 + 0.1 * Math.sin(t / 140)})`;
      for (let y = m.slamAt.y - 1; y <= m.slamAt.y + 1; y += 1) {
        for (let x = m.slamAt.x - 1; x <= m.slamAt.x + 1; x += 1) {
          ctx.fillRect(MAP_X + x * CELL_W, MAP_Y + y * CELL_H, CELL_W, CELL_H);
        }
      }
    }
    if (m.kind === 'archer' && m.aiming) {
      ctx.fillStyle = `rgba(248,113,113,${0.65 + 0.35 * Math.sin(t / 120)})`;
      ctx.font = `bold 16px ${FONT}`;
      for (const tile of lineTiles(m, p).slice(1, -1)) {
        ctx.fillText('+', MAP_X + tile.x * CELL_W + CELL_W / 2, MAP_Y + tile.y * CELL_H + CELL_H / 2);
      }
    }
    if (m.kind === 'beast' && m.chargeDir) {
      ctx.fillStyle = `rgba(255,59,48,${0.16 + 0.08 * Math.sin(t / 120)})`;
      let x = m.x;
      let y = m.y;
      for (let step = 0; step < 7; step += 1) {
        x += m.chargeDir[0];
        y += m.chargeDir[1];
        ctx.fillRect(MAP_X + x * CELL_W, MAP_Y + y * CELL_H, CELL_W, CELL_H);
      }
    }
  }

  ctx.font = `bold 23px ${FONT}`;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const ch = tileAt(region, x, y);
      const d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
      const dim = d > radius;
      ctx.globalAlpha = dim ? 0.13 : 1;
      ctx.fillStyle = TILE_COLORS[ch] ?? '#9aa4b5';
      if (ch === 'f') ctx.fillStyle = Math.floor(t / 160 + x) % 2 ? '#fb923c' : '#facc15';
      ctx.fillText(animatedGlyph(ch, x, y, t), MAP_X + x * CELL_W + CELL_W / 2, MAP_Y + y * CELL_H + CELL_H / 2 + 1);
    }
  }
  ctx.globalAlpha = 1;

  // Items on the ground.
  for (const item of region.items) {
    const d = Math.max(Math.abs(item.x - p.x), Math.abs(item.y - p.y));
    if (d > radius) continue;
    const isObjective = item.kind === 'objective';
    const glyph = isObjective ? game.quest.glyph : ITEMS[item.kind].glyph;
    ctx.fillStyle = isObjective ? '#ffd75e' : item.kind === 'tool' || ITEMS[item.kind]?.gear ? '#f0abfc' : '#fde68a';
    ctx.font = `bold ${isObjective ? 25 : 22}px ${FONT}`;
    const bob = isObjective ? Math.sin(t / 280) * 2 : 0;
    if (isObjective) {
      ctx.shadowColor = '#ffd75e';
      ctx.shadowBlur = 12 + 6 * Math.sin(t / 280);
    }
    ctx.fillText(glyph, MAP_X + item.x * CELL_W + CELL_W / 2, MAP_Y + item.y * CELL_H + CELL_H / 2 + bob);
    ctx.shadowBlur = 0;
  }

  // The hermit, waiting with his clue and his cloak.
  if (game.hermit && game.regionIndex === game.hermit.region) {
    ctx.fillStyle = '#7dd3fc';
    ctx.font = `bold 23px ${FONT}`;
    ctx.fillText('h', MAP_X + game.hermit.x * CELL_W + CELL_W / 2, MAP_Y + game.hermit.y * CELL_H + CELL_H / 2);
  }

  // Monsters, with a bob of life and a mark over anything about to strike.
  for (const m of region.monsters) {
    if (m.hp <= 0) continue;
    const d = Math.max(Math.abs(m.x - p.x), Math.abs(m.y - p.y));
    if (d > radius) continue;
    const bob = m.kind === 'crow' ? Math.sin(t / 200 + m.x) * 3 : Math.sin(t / 420 + m.x * 2 + m.y) * 1.2;
    ctx.fillStyle = MONSTER_COLORS[m.kind] ?? '#f87171';
    ctx.font = `bold ${m.kind === 'beast' ? 27 : 23}px ${FONT}`;
    if (m.kind === 'beast') {
      ctx.shadowColor = '#ff3b30';
      ctx.shadowBlur = 10;
    }
    ctx.globalAlpha = m.kind === 'guardian' && !m.awake ? 0.55 : 1;
    ctx.fillText(m.glyph, MAP_X + m.x * CELL_W + CELL_W / 2, MAP_Y + m.y * CELL_H + CELL_H / 2 + bob);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    if (threatText(m) && m.stun === 0) {
      ctx.fillStyle = '#ff3b30';
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillText('!', MAP_X + m.x * CELL_W + CELL_W / 2, MAP_Y + m.y * CELL_H - 4 + Math.sin(t / 150) * 2);
    }
    if (m.stun > 0) {
      ctx.fillStyle = '#fde68a';
      ctx.font = `bold 14px ${FONT}`;
      ctx.fillText('*', MAP_X + m.x * CELL_W + CELL_W / 2, MAP_Y + m.y * CELL_H - 3);
    }
    // A slim health tick under wounded monsters, so focus fire reads at a glance.
    if (m.hp < m.maxHp) {
      const w = CELL_W - 4;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(MAP_X + m.x * CELL_W + 2, MAP_Y + (m.y + 1) * CELL_H - 4, w, 3);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(MAP_X + m.x * CELL_W + 2, MAP_Y + (m.y + 1) * CELL_H - 4, w * (m.hp / m.maxHp), 3);
    }
  }

  // The adventurer.
  const px = MAP_X + p.x * CELL_W;
  const py = MAP_Y + p.y * CELL_H;
  ctx.fillStyle = 'rgba(255,215,94,0.16)';
  ctx.fillRect(px, py, CELL_W, CELL_H);
  ctx.fillStyle = '#ffd75e';
  ctx.font = `bold 25px ${FONT}`;
  ctx.shadowColor = '#ffd75e';
  ctx.shadowBlur = 9 + 4 * Math.sin(t / 360);
  ctx.fillText('@', px + CELL_W / 2, py + CELL_H / 2 + Math.sin(t / 500) * 1);
  ctx.shadowBlur = 0;
  if (game.playerHidden()) {
    ctx.fillStyle = '#4ade80';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('hidden', px + CELL_W / 2, py - 6);
  }

  // Snowfall on the high regions, and everywhere outdoors once the storm rises.
  if ((region.cold || game.storm) && region.outdoor) {
    ctx.fillStyle = 'rgba(226,238,250,0.85)';
    ctx.font = `14px ${FONT}`;
    const count = game.storm ? 130 : 70;
    for (let i = 0; i < count; i += 1) {
      const seedX = (i * 137.5) % (W * CELL_W);
      const speed = 26 + (i % 5) * 9;
      const y = ((i * 89.3 + t / 1000 * speed) % (H * CELL_H));
      const x = seedX + Math.sin(t / 700 + i) * 9;
      ctx.fillText(i % 3 === 0 ? '*' : '.', MAP_X + x, MAP_Y + y);
    }
  }
}

function panelLine(ctx, text, x, y, color = '#dbe4f0', size = 15, bold = false) {
  ctx.fillStyle = color;
  ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
  return y + size + 6;
}

function drawPanel(ctx, game) {
  const x = PANEL_X + 14;
  let y = MAP_Y + 22;
  ctx.strokeStyle = '#2c3a52';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(PANEL_X, MAP_Y, PANEL_W, H * CELL_H);
  ctx.fillStyle = 'rgba(13,18,30,0.72)';
  ctx.fillRect(PANEL_X, MAP_Y, PANEL_W, H * CELL_H);

  y = panelLine(ctx, `REGION ${game.regionIndex + 1}/9 - ${game.region.name.toUpperCase()}`, x, y, '#ffd75e', 17, true);
  // Minimap: the nine regions, the snake of the pass, where you stand.
  const cell = 21;
  const mapX = PANEL_X + PANEL_W - 14 - cell * 3;
  const mapY = MAP_Y + 12;
  for (const def of REGIONS) {
    const i = REGIONS.indexOf(def);
    const cx = mapX + def.col * cell;
    const cy = mapY + def.row * cell;
    ctx.strokeStyle = i === game.regionIndex ? '#ffd75e' : '#33445f';
    ctx.strokeRect(cx, cy, cell - 3, cell - 3);
    ctx.fillStyle = i === game.regionIndex ? '#ffd75e' : game.regions[i].visited ? '#9fb4d0' : '#47597a';
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(game.regions[i].visited || i === game.regionIndex ? String(i + 1) : '?', cx + (cell - 3) / 2, cy + 14);
  }
  ctx.textAlign = 'left';

  const p = game.player;
  const hpBlocks = Math.round((p.hp / p.maxHp) * 16);
  y = panelLine(ctx, `HP [${'#'.repeat(hpBlocks)}${'-'.repeat(16 - hpBlocks)}] ${p.hp}/${p.maxHp}${p.poison > 0 ? '  POISONED' : ''}`,
    x, y, p.hp <= 7 ? '#f87171' : '#4ade80', 15, true);
  y = panelLine(ctx, `Seed ${game.seed}   Turn ${game.turn}   Slain ${game.kills}`, x, y, '#8fa3bf', 13);
  y += 4;
  y = panelLine(ctx, `QUEST: ${game.quest.title}`, x, y, '#7dd3fc', 16, true);
  const questStatus = game.phase === 'return'
    ? 'Settled. Return to the Trailhead shrine (region 1).'
    : game.quest.kind === 'beast'
      ? "The Beast lairs in the Hollow (8). Drive it out."
      : `The ${game.quest.objective} waits at the Summit Shrine (9).`;
  for (const line of wrap(questStatus, 52)) y = panelLine(ctx, line, x, y, '#cfe6f7', 14);
  y += 2;
  y = panelLine(ctx, 'TRUE CLUE:', x, y, '#f0abfc', 14, true);
  const clueText = game.clueKnown ? `"${game.clue}"` : 'Not yet found. The hermit on the Scree Slope (3) knows.';
  for (const line of wrap(clueText, 52)) y = panelLine(ctx, line, x, y, '#e9d5ff', 14);
  y += 4;
  y = panelLine(ctx, `PACK ${p.pack.length}/5  (gear works while carried)`, x, y, '#ffd75e', 14, true);
  if (p.pack.length === 0) y = panelLine(ctx, '  empty', x, y, '#8fa3bf', 14);
  p.pack.forEach((kind, i) => {
    const gear = ITEMS[kind]?.gear;
    y = panelLine(ctx, `  [${i + 1}] ${game.itemName(kind)}${gear ? ' *' : ''} - ${kind === 'tool' ? 'for the quest itself' : ITEMS[kind].blurb}`,
      x, y, gear ? '#f0abfc' : '#dbe4f0', 13.5);
  });
  if (p.carryingObjective) {
    y = panelLine(ctx, `  Carrying: the ${game.quest.objective}`, x, y, '#ffd75e', 13.5, true);
  }
  const threats = game.threats();
  if (threats.length > 0) {
    y += 4;
    y = panelLine(ctx, 'THREATS:', x, y, '#f87171', 14, true);
    for (const threat of threats.slice(0, 3)) {
      for (const line of wrap(`! ${threat}`, 52)) y = panelLine(ctx, line, x, y, '#fca5a5', 13.5);
    }
  }
  y += 4;
  y = panelLine(ctx, 'LOG:', x, y, '#8fa3bf', 13, true);
  const logColors = { info: '#c7d2e4', hint: '#93a7c4', good: '#4ade80', bad: '#f87171', quest: '#7dd3fc' };
  for (const entry of game.log.slice(-5)) {
    for (const line of wrap(entry.text, 52).slice(0, 2)) {
      y = panelLine(ctx, line, x, y, logColors[entry.kind] ?? '#c7d2e4', 13);
    }
  }
  // Legend for what is actually on screen.
  const present = [...new Set(game.region.monsters.filter((m) => m.hp > 0).map((m) => m.kind))];
  ctx.fillStyle = '#8fa3bf';
  ctx.font = `12.5px ${FONT}`;
  ctx.textAlign = 'left';
  const legend = ['@ you', ...present.map((k) => `${MONSTERS[k].glyph} ${MONSTERS[k].name.toLowerCase()}`),
    '> up', '< down', '" grass hides', '~ deep water'].join('   ');
  const legendLines = wrap(legend, 60).slice(0, 2);
  legendLines.forEach((line, i) => {
    ctx.fillText(line, x, MAP_Y + H * CELL_H - 12 - (legendLines.length - 1 - i) * 17);
  });
}

function drawBanner(ctx, game, t) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#7d8aa0';
  ctx.font = `13px ${FONT}`;
  ctx.fillText('   /\\        /\\', 16, 20);
  ctx.fillText('  /  \\  /\\  /  \\', 16, 36);
  ctx.fillText(' / /\\ \\/  \\/ /\\ \\', 16, 52);
  ctx.fillStyle = '#ffd75e';
  ctx.font = `bold 27px ${FONT}`;
  ctx.fillText('WHEN THE MOUNTAIN CALLS', 190, 38);
  ctx.fillStyle = '#8fa3bf';
  ctx.font = `13.5px ${FONT}`;
  ctx.fillText('an ASCII roguelike of nine regions - settle the quest, then come back down', 192, 56);
  ctx.textAlign = 'right';
  if (game.phase === 'return') {
    ctx.fillStyle = `rgba(248,113,113,${0.75 + 0.25 * Math.sin(t / 300)})`;
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillText('THE PASS HAS CHANGED', VIEW_W - 16, 32);
  } else {
    ctx.fillStyle = '#8fa3bf';
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillText(game.phase === 'climb' ? 'THE CLIMB' : game.phase.toUpperCase(), VIEW_W - 16, 32);
  }
  ctx.fillStyle = '#8fa3bf';
  ctx.font = `13px ${FONT}`;
  ctx.fillText(`seed ${game.seed}`, VIEW_W - 16, 52);
  ctx.textAlign = 'left';
  if (game.banner) {
    ctx.fillStyle = 'rgba(60,12,16,0.88)';
    ctx.fillRect(MAP_X, MAP_Y, W * CELL_W, 30);
    ctx.strokeStyle = '#f87171';
    ctx.strokeRect(MAP_X, MAP_Y, W * CELL_W, 30);
    ctx.fillStyle = '#fecaca';
    ctx.font = `bold 14.5px ${FONT}`;
    ctx.fillText(game.banner.slice(0, 88), MAP_X + 10, MAP_Y + 20);
  }
}

function drawBottom(ctx, game, view) {
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fa3bf';
  ctx.font = `13.5px ${FONT}`;
  const controls = view.throwMode
    ? `Throw the ${view.throwMode}: press a direction (Esc cancels)`
    : view.shoveMode
      ? 'Shove: press a direction (Esc cancels)'
      : 'Move arrows/WASD/vi-keys - bump to attack - . wait - g take - 1-5 use - t throw stone - f throw flask - Shift+dir shove - ? help';
  ctx.fillText(controls, 16, VIEW_H - 34);
  ctx.fillStyle = '#5d6f8c';
  ctx.font = `12.5px ${FONT}`;
  ctx.fillText('Art: hand-drawn ASCII glyphs in code, no external assets. An original roguelike; death is permanent.',
    16, VIEW_H - 14);
}

const MOUNTAIN_ART = [
  '                    /\\',
  '                   /  \\        /\\',
  '              /\\  / /\\ \\      /  \\',
  '             /  \\/ /  \\ \\    / /\\ \\',
  '        /\\  / /\\    /\\ \\ \\  / /  \\ \\',
  '       /  \\/ /  \\  /  \\ \\ \\/ / /\\ \\ \\',
  '  ____/ /\\    /\\ \\/ /\\ \\ \\  / /  \\ \\ \\____',
  ' /    /  \\  /  \\  /  \\ \\ \\/ /    \\ \\     \\',
  '/____/____\\/____\\/____\\_\\_\\/______\\_\\_____\\',
];

function drawOverlay(ctx, game, view, t) {
  ctx.fillStyle = 'rgba(7,10,17,0.86)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  let y = 92;
  ctx.fillStyle = '#7d8aa0';
  ctx.font = `17px ${FONT}`;
  for (const line of MOUNTAIN_ART) {
    ctx.fillText(line, VIEW_W / 2, y);
    y += 21;
  }
  y += 16;
  if (view.screen === 'title') {
    ctx.fillStyle = '#ffd75e';
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText('WHEN THE MOUNTAIN CALLS', VIEW_W / 2, y);
    y += 40;
    ctx.fillStyle = '#cfe6f7';
    ctx.font = `17px ${FONT}`;
    ctx.fillText(`Seed ${game.seed} sets one quest: ${game.quest.title}.`, VIEW_W / 2, y);
    y += 28;
    ctx.fillStyle = '#9fb4d0';
    ctx.font = `15px ${FONT}`;
    for (const line of [
      'Cross nine seeded regions to the Summit Shrine, settle the quest,',
      'then come back down through a pass that has changed behind you.',
      'Gear gates the danger. The hermit\'s clue is true. Death ends the run.',
    ]) {
      ctx.fillText(line, VIEW_W / 2, y);
      y += 24;
    }
    y += 14;
    ctx.fillStyle = '#ffd75e';
    ctx.font = `bold 19px ${FONT}`;
    ctx.fillText('Press ENTER to climb', VIEW_W / 2, y);
    y += 34;
    ctx.fillStyle = '#8fa3bf';
    ctx.font = `13.5px ${FONT}`;
    ctx.fillText('Move arrows/WASD/vi-keys - bump to attack - g take - 1-5 use - t/f throw - Shift+dir shove - ? help', VIEW_W / 2, y);
    y += 24;
    ctx.fillStyle = '#5d6f8c';
    ctx.font = `12.5px ${FONT}`;
    ctx.fillText('Art: hand-drawn ASCII glyphs in code, no external assets.', VIEW_W / 2, y);
  } else if (view.screen === 'help') {
    ctx.fillStyle = '#ffd75e';
    ctx.font = `bold 34px ${FONT}`;
    ctx.fillText('HOW TO CLIMB', VIEW_W / 2, y);
    y += 38;
    ctx.fillStyle = '#dbe4f0';
    ctx.font = `15.5px ${FONT}`;
    ctx.textAlign = 'left';
    const lines = [
      'Goal: climb regions 1-9, settle the seed\'s one quest at the top,',
      'then return to the Trailhead shrine (1) through the changed pass.',
      '',
      'Move: arrows / WASD / vi-keys (hjkl + yubn). Bump a monster to attack.',
      'Wait: .    Take: g    Use pack item: 1-5    Help: ?    Restart: R',
      'Throw stone: t + direction (stuns, interrupts aim and slam).',
      'Throw flask: f + direction (fire spreads through grass and pine).',
      'Shove: Shift + direction (into deep water, acid, fire, or rock).',
      'Push boulders by walking into them. Tall grass " hides you.',
      '',
      'Gear gates danger: Rope (deep water), Pitons (scree, ice, wind),',
      'Lantern (the Crystal Dark), Wolfskin Cloak (the cold), and the one',
      'tool the true clue names, without which the quest cannot be settled.',
      'Your pack holds 5: choose what to carry. Monsters telegraph their',
      'worst moves one turn ahead - answer them.',
      '',
      'Press ? or Esc to return.',
    ];
    for (const line of lines) {
      ctx.fillText(line, VIEW_W / 2 - 330, y);
      y += 24;
    }
    ctx.textAlign = 'center';
  } else { // dead or won: the run reports its outcome
    const won = view.screen === 'won';
    ctx.fillStyle = won ? '#4ade80' : '#f87171';
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText(won ? 'YOU CAME BACK DOWN' : 'THE MOUNTAIN KEEPS YOU', VIEW_W / 2, y);
    y += 44;
    ctx.fillStyle = '#dbe4f0';
    ctx.font = `17px ${FONT}`;
    for (const line of outcomeLines(game)) {
      ctx.fillText(line, VIEW_W / 2, y);
      y += 29;
    }
    y += 16;
    ctx.fillStyle = '#ffd75e';
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillText('R climb again (same seed)    N new seed', VIEW_W / 2, y);
  }
  ctx.textAlign = 'left';
}

/** Draw one frame. `view` carries the screen state and the animation clock. */
export function drawGame(ctx, game, view) {
  const t = view.time;
  ctx.fillStyle = '#0b0e14';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const shake = game.shake > 0 ? Math.sin(t / 30) * Math.min(4, game.shake) : 0;
  ctx.save();
  ctx.translate(shake, shake * 0.6);
  drawBanner(ctx, game, t);
  drawMap(ctx, game, t);
  drawPanel(ctx, game);
  drawBottom(ctx, game, view);
  ctx.restore();
  if (view.screen !== 'play') drawOverlay(ctx, game, view, t);
}
