# TUMBLEWORKS — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Freshaaaa/physics-sandbox-game-01/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Freshaaaa/physics-sandbox-game-01/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A custom 2D physics sandbox in the browser: build towers, bridges and
catapults, then knock them down. An entry for the [make.fun](https://make.fun)
competition
[best-physics-sandbox-game-20261129-0300](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
($100, top 50 split).

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network request: `game/index.html` plus one plain script,
`game/src/main.js` — a custom 2D physics engine written for this entry
(circles, boxes, beams, wheels and ropes, gravity, SAT collisions, breakable
joints, mouse grab, an explosion tool, and a dense HUD with bodies, FPS,
energy, collapse % and score).

## Tools and presets

8 build tools (keys 1–8 or the bottom toolbar): **Ball, Box, Beam, Wheel,
Rope, Bomb, Grab, Eraser**. 5 presets (buttons or keys T/B/C/D/W): **Tower,
Bridge, Catapult, Domino, Wrecking ball**. Space pauses, R resets, G toggles
gravity, M mutes.

- **Catapult (v4): it really fires.** Click any part of the catapult — base,
  arm, or its ball — with a spawn tool and the arm swings up and throws the
  ball in an arc. Before v4 the arm was locked by two unbreakable beams, so
  the preset could never launch anything.
- **Tower (v4): it holds together.** Beam joints (mortar) link the stacked
  blocks, so a couple of dropped boxes no longer flatten it (0% collapse,
  was 90%). A bomb or a wrecking ball still brings it down — 100% collapse
  earns the TOWER DOWN banner.
- Score: placed × 10 + collapse% × 5 + booms × 25 + snaps × 15.

## Screenshots

`screenshots/` holds 4 shots (1280×720, byte-identical across runs):
`1-start` (tower pristine), `2-play` (TOWER DOWN, 90% collapse),
`3-end` (bridge collapse, tower stands), `4-catapult` (ball in flight after
a real trigger pull).

## Verify

```sh
node --check game/src/main.js
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# dossier written: 430299 bytes, 4 screenshots
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json`, the summary the judge reads.
