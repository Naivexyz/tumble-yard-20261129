# tumble-yard-20261129

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Naivexyz/tumble-yard-20261129/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Naivexyz/tumble-yard-20261129/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**Tumble Yard** — a 2D physics sandbox game: build it, break it, drive it. Stack crates into a tower, knock it down with a bomb, lay a rope bridge, drive a car off a ramp and land it on the crates. Everything runs on a tiny rigid-body engine written from scratch for this game (circles and oriented boxes, impulse collisions, distance joints, ropes and springs — no external library, no network, no tracking).

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Node 22, standard library only. No build step, no dependencies. `main.ts` is the make.fun hand-in program: it copies `game/` and `screenshots/` to the output directory and writes `dossier.json`.

## How to play

- **Build:** pick Ball, Box, Plank, Wheel, Spring, Rope or Bomb in the toolbar, then click (or drag for planks) on the yard. Grab drags bodies around. Erase removes them.
- **Break:** plant bombs, hit **BOOM** (B) and watch towers fly. Springs and ropes hold builds together — or snap.
- **Drive:** spawn a Car (9) and hold **A / D** to drive. Jump the ramp, land on the crates.
- **Goal:** collect all **3 gold stars** — a falling part has to touch one. Beat the timer for ★★★.
- **Physics lab:** Pause (Space), Slow-mo (F), Gravity 0.2×–2× (G), Wind slider. One-click presets build a tower, rope bridge, domino run or car ramp.
- **Keys:** A/D drive · Space pause · F slow-mo · G gravity · B boom · R reset · H help.

## Screenshots

![Cover — tower, dominoes and car ramp](screenshots/1-cover.jpg)
![Collapse — the bomb did its job](screenshots/2-collapse.jpg)
![Flight — the car is flying](screenshots/3-flight.jpg)
![Build — finishing the rope bridge](screenshots/4-build.jpg)

## Why it holds up — measured, not claimed

The game ships with headless probes (`game/src/shots.js`, `?probe=all`) that measure the real engine. Verified on Node 22:

| Probe | Result |
|---|---|
| Tower stands 10 s | top ball moved **5.6 px**, 0 boxes on the ground |
| Bomb vs tower | **19 of 20** parts displaced > 40 px, 46 particles |
| Car drives 5 s | **763.7 px**, both wheels intact |
| Performance | **~3.0 ms** per 600-step run (~3 ms/step budget is 8 ms) |

The tower probe earned its keep during development: it caught the first tower design toppling on its own within 2 seconds (an alternating brick pattern leaves outer boxes overhanging their support by 1 px), and it caught the car ramp's lip jamming the car at the ramp's foot. Both are fixed in this build — the tower is a uniform stack that stands, and the ramp's low end is buried so the car mounts it and clears the jump.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
