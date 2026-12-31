# AURORA HOUSE — Lantern Curling Championship

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/Aifiyis/aurora-house-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/Aifiyis/aurora-house-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

An original curling game under a glass roof of northern lights, built for the make.fun
bounty **Make the best curling game**. You are the RED skip; the TEAL skip answers every
stone across four ends, four stones a side per end, hammer to the side that did not score.

## The twist: aurora sweeping

Sweeping does more than hold a stone straight — the brooms paint a glowing aurora brush
trail on the ice and charge the **Aurora meter**. Spend the charge mid-slide with SPACE
for an **aurora glide**: friction halves for two seconds, rescuing a dying draw or
carrying a takeout through the house. Charge management becomes a second game inside
every end: sweep early to bank light, or save it for the hammer stone?

## How to play

- **Mouse** aims (the dotted line predicts the curl), **Q / E** sets spin direction.
- **Hold and release** the mouse to throw; the power bar is marked guard / draw / hack /
  takeout weight.
- While your stone runs: **hold mouse or S** (or scrub the mouse) to sweep — less
  friction, less curl, more aurora charge. **SPACE** spends 40 charge on a glide.
- The AI skip calls draws, guards, freezes and takeouts, sharper at higher difficulty
  (Club Night / Championship / Aurora Master on the title screen).
- Closest stone to the button scores one per stone inside the opponent's best; counting
  stones wear a pulsing ring. Blank ends keep the hammer. **M** mutes.

## Run it

Open `game/index.html` in a desktop browser — fully offline, no build step, no network
requests. Or serve the folder: `node serve.ts`, then http://localhost:8080.

Entry program: `MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/`
to the output and writes `dossier.json` with the vendored make.fun library.

## Built with

One canvas, hand-written physics (curl that grows as the stone slows, restitution
collisions, sweeping friction), painted arena and stone artwork generated for this game,
and WebAudio-synthesized slide, clack and chime sounds. MIT licensed.
