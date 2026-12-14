# Ember Banner

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Woewen/turn-based-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Woewen/turn-based-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

An original turn-based tactics game for the make.fun "Make the best
turn-based tactics game" bounty. **The terrain burns**: fire spreads
across the grid every round, so the best weapon on the field is a
well-placed shove. Lead four heroes — a knight who pushes enemies
into the flames, an archer with ember arrows, a pyromancer who sets
the ground alight, and a cleric who keeps them standing — through
six campaign battles for a burning valley.

Units act in initiative turn order, heroes and foes interleaved.
Forest gives cover but burns beautifully; rivers stop fire cold;
hills extend ranged reach. Heroes earn XP, level up between
battles, and spend gold at the quartermaster on permanent upgrades.

## How to play

| Key / mouse | Action |
| --- | --- |
| Click blue tile | Move the acting hero |
| Click red-outlined enemy | Attack (counterattacks apply) |
| ✦ Ability button / A | Shield Shove, Ember Volley, Fireball, Mend |
| W / Wait | End this hero's turn |
| P / Esc | Pause |
| M | Mute |

Objectives vary: rout the enemy force, or survive beside the banner
while the fire closes in. Story / Normal / Hard difficulties,
progress saved in localStorage, fully offline, no assets — canvas
art and synthesized WebAudio only.

## Run locally

```sh
node serve.ts        # play at http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build dossier
```

MIT licensed. Original code, art, names and sounds.
