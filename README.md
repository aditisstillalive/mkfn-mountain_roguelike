# When the Mountain Calls — an ASCII roguelike

[![bounty](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/aditisstillalive/mkfn-mountain_roguelike/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/aditisstillalive/mkfn-mountain_roguelike/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

An original browser roguelike drawn in ASCII, entered in the make.fun bounty
"When the Mountain Calls". Plain ES modules, no build step, no network.

![encounter](screenshots/1-encounter.png)

## The game

- **A seeded pass of nine regions.** Each seed lays out a 3x3 grid of 60x30 regions joined by a
  spanning tree plus two loop edges, from the trailhead camp up a danger ladder of biomes
  (pinewood, scree, gorge, frozen falls, old mine, glacier, ridge, summit).
- **One quest per seed:** recover the Sunstone relic, break the Hollow Bell's curse, or drive
  out the Grey Matriarch. Three rumours name the site; one is true, and a waystone in the pass
  bears the true clue.
- **Gear gates danger:** crampons (black ice slides you), lantern (the mine is dark), fur cloak
  (cold drains warmth), climbing rope (cliff bands), plus spear, ice axe and buckler.
- **Every ordinary fight is a choice.** Creatures show their next move as threat tiles (bite,
  lunge, charge, rock, arrow, slam). Combat is exact, with no dice, so the TACTICS panel replays
  every legal option one turn ahead on a copy of the run and shows the true result: hp after,
  foes hurt or shoved into the chasm, arrows that hit the wrong body, exposure next turn.
- **The way back changes.** When the quest is done, avalanches, thaw or freeze, rockfall and
  hunters change every region on the route down; changed tiles are marked.
- **Death ends the run** with an outcome report: cause, route, tallies, seed.

## Play

`node serve.ts`, then open http://localhost:8080 (or `?seed=123`).
Arrows / numpad / vi keys move and attack, `S`+direction (or Shift+arrow) shoves, `Shift+J`+direction
jabs with the spear at reach 2, `1`–`5` take a tactics option, `B`/`x` brace, `F` flare, `T` firepot, `E` eat, `M` atlas, `A` autopilot turn,
`?` help. Click a tactics row to take it.

## Source

| file | job |
| --- | --- |
| `game/src/data/*.js` | terrain, bestiary, gear and biome/quest tables |
| `rng.js` | seeded Mulberry32 streams |
| `passgen.js` | the nine-region pass, quest, rumours, gear placement |
| `regiongen.js` | carving one region's map from its biome recipe |
| `populate.js` | creatures and loot |
| `fov.js` | sight and lines of fire |
| `ai.js` | creature intents |
| `rules.js` | the turn engine |
| `forecast.js` | the tactics forecast |
| `aftermath.js` | how the pass changes on the way back |
| `render.js`, `hud.js`, `screens.js` | map, panels, title/atlas/outcome |
| `autopilot.js` | a simple player (`A` key) for demo play, soak tests and screenshots |

`tools/soak.mjs` plays seeds with the autopilot, `tools/reach.mjs` checks every region is
crossable before and after the way back changes it.

**Screenshots are real play, not staged.** Each one is a seed plus a number of `A` presses,
listed in `tools/shots.json`; `tools/capture.mjs` replays exactly those key presses in the
browser and saves the frame, and `tools/find-shots.mjs` is how the moments were chosen
(an ordinary fight with differing options, the atlas, the way down, the end of a run).
To see one yourself: open `?seed=95`, press Enter, then press `A` 59 times (the cover).

## Credits

All art is ASCII text drawn by the game's own code in the browser's monospace font. No asset
packs are used. Code and design are original. MIT licensed.
