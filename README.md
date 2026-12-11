# When the Mountain Calls

![make.fun](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)
![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/lmt2026/when-the-mountain-calls/rank.svg)
![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/lmt2026/when-the-mountain-calls/reward.svg)

An original desktop-browser ASCII roguelike, entered in the make.fun bounty
[When the Mountain Calls: The ASCII Roguelike](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890).

One adventurer, shown as `@`, crosses a seeded mountain pass of nine connected
regions, one keyboard turn at a time. Each seed sets exactly one quest — recover
the Sun Relic, break the curse, or drive out the Beast — with a true clue from
the hermit on the Scree Slope. Gear found in the pass gates the danger: a rope
for deep water, pitons for scree, ice and wind, a lantern for the Crystal Dark,
a wolfskin cloak for the cold, and the one tool the clue names, without which
the quest cannot be settled. Your pack holds five things, so what you carry is
a decision. Monsters telegraph their worst moves one turn ahead — the archer
aims, the brute winds up its slam, the Beast paws the ground — and ordinary
encounters turn on answering them: break line of sight, leave the marked
ground, shove a wolf into the river, stun with a thrown stone, hide in tall
grass, push a boulder into the ford. Settling the quest changes the pass behind
you (storm, flood, rockslide, hunting wolves, waking guardians), and the run
ends back at the Trailhead shrine — or in a death the game reports in full.
Death is permanent.

## Play

Serve `game/` with any static server and open `game/index.html`, or:

```sh
node serve.ts        # then open http://localhost:8080
```

A run is shareable by seed: `?seed=PINE-483` always builds the same pass.

Controls: arrows / WASD / vi-keys move (diagonals included), bump to attack,
`.` wait, `g` take, `1`-`5` use pack item, `t` throw stone, `f` throw flask,
Shift+direction shove, `?` help, `R` restart, `N` new seed. Clicking a tile
walks there until danger shows itself.

## Source layout

- `game/src/rng.js` — seeded randomness; a seed always builds the same pass.
- `game/src/world.js` — the nine regions, quest, clue and gear placement.
- `game/src/actors.js` — monster kinds, perception, telegraphed intents.
- `game/src/game.js` — the rules: turns, combat, gear gating, the changed pass.
- `game/src/render.js` — ASCII rendering, per-character animation, the panel.
- `game/src/input.js` — keyboard controls.
- `game/src/shots.js` — the four screenshot scenes (`?shot=cover` and friends).
- `game/src/main.js` — boot, screens, mouse, the animation loop.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` out and
  writes `dossier.json` with the vendored make.fun library in `vendor/`.

Art: hand-drawn ASCII glyphs in code; no external assets, fonts or libraries.
