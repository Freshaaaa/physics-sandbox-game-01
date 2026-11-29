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
Bridge, Catapult, Domino, Wrecking ball**. Space pauses, R resets, U undoes
the last placed piece, G toggles gravity, M mutes.

- **Goal (v5): TOTAL DEMOLITION.** Knock down the tower AND the bridge AND
  the domino row and the banner reads TOTAL DEMOLITION (+500 points). TOWER
  DOWN alone (85% tower collapse) is only a step on the way.
- **Catapult (v4): it really fires.** Click any part of the catapult — base,
  arm, or its ball — with a spawn tool and the arm swings up and throws the
  ball in an arc. Before v4 the arm was locked by two unbreakable beams, so
  the preset could never launch anything.
- **Tower (v4): it holds together.** Beam joints (mortar) link the stacked
  blocks, so a couple of dropped boxes no longer flatten it (0% collapse,
  was 90%). A bomb or a wrecking ball still brings it down — 100% collapse
  earns the TOWER DOWN banner.
- **Grab (v5): firm.** The dragged body's velocity is set toward the
  mouse, so it tracks it instead of lagging behind — and it stops dead
  on release instead of getting flung.
- **HUD (v5):** the goal is in the title bar, the stat that counted placed
  pieces is labelled PLACED (it used to say PARTS), and the hint line sits on
  a solid bar so piled-up rubble can no longer bury it.
- Score: placed × 10 + collapse% × 5 + booms × 25 + snaps × 15 + 500 for
  TOTAL DEMOLITION.

## Screenshots

`screenshots/` holds 4 shots (1280×720, byte-identical across runs):
`1-towerdown` (TOWER DOWN, 90% collapse — the cover), `2-start` (tower
pristine), `3-end` (TOTAL DEMOLITION), `4-catapult` (ball in flight after
a real trigger pull).

## Verify

```sh
node --check game/src/main.js
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# dossier written: 430299 bytes, 4 screenshots
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json`, the summary the judge reads.
