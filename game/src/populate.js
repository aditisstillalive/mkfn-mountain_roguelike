// Population: puts creatures, gear and supplies into a carved region. Creatures come from the
// biome's fauna weights (wolves in pairs), more of them the higher the region; nothing spawns
// near an exit, so every region opens with a readable approach. The quest region gets its foe.

import { BESTIARY } from './data/bestiary.js';
import { BIOMES } from './data/biomes.js';
import { T, W, H, TERRAIN } from './data/terrain.js';
import { idx } from './regiongen.js';
import { randInt, weighted, chance } from './rng.js';

let nextUid = 1;

export function makeMonster(kind, x, y) {
  const b = BESTIARY[kind];
  return { uid: nextUid++, kind, x, y, hp: b.hp, maxHp: b.hp, intent: null, stun: 0, fear: 0, awake: false, hidden: !!b.hidden, tick: 0, flares: 0 };
}

/** A free standing tile at least `away` from every exit and the centre when asked. */
export function freeTile(region, rng, away, test = () => true) {
  for (let tries = 0; tries < 600; tries++) {
    const x = randInt(rng, 2, W - 3), y = randInt(rng, 2, H - 3);
    const i = idx(x, y);
    const t = region.tiles[i];
    if (!TERRAIN[t].walk || t === T.EXIT || t === T.ALTAR || t === T.CAMP || !region.reach[i]) continue;
    if (region.monsters.some((m) => m.x === x && m.y === y) || region.items.some((it) => it.x === x && it.y === y)) continue;
    if (Object.values(region.exits).some((e) => Math.max(Math.abs(e.x - x), Math.abs(e.y - y)) < away)) continue;
    if (test(x, y)) return { x, y };
  }
  return null;
}

export function populateRegion(region, pass, rng) {
  const biome = BIOMES[region.biome];
  region.monsters = [];
  region.items = [];
  const startArea = region.biome === 'trailhead' ? (x, y) => Math.abs(x - 30) + Math.abs(y - 15) > 14 : () => true;
  const n = biome.count + Math.floor(region.depth / 2);
  for (let k = 0; k < n; k++) {
    const kind = weighted(rng, biome.fauna);
    const spot = freeTile(region, rng, 8, startArea);
    if (!spot) continue;
    region.monsters.push(makeMonster(kind, spot.x, spot.y));
    if (BESTIARY[kind].pack && chance(rng, 0.6)) {
      const near = freeTile(region, rng, 6, (x, y) => Math.abs(x - spot.x) <= 2 && Math.abs(y - spot.y) <= 2);
      if (near) region.monsters.push(makeMonster(kind, near.x, near.y));
    }
  }

  // The quest foe at its altar.
  if (region.objective) {
    const foe = { relic: 'warden', curse: 'bell', beast: 'matriarch' }[region.objective];
    const a = region.altar;
    const fx = foe === 'bell' ? a.x : a.x + 2;
    region.monsters.push(makeMonster(foe, fx, a.y - (foe === 'bell' ? 0 : 1)));
    if (foe === 'bell') region.tiles[idx(a.x, a.y)] = T.FLOOR;
    if (foe === 'matriarch') for (const [dx, dy] of [[-2, 2], [2, 2]]) region.monsters.push(makeMonster('wolf', a.x + dx, a.y + dy));
    if (region.objective === 'relic') region.items.push({ kind: 'relic', x: a.x, y: a.y });
  }

  // Gear assigned by passgen, then supplies.
  for (const id of region.loot) {
    const spot = freeTile(region, rng, 4);
    if (spot) region.items.push({ kind: 'gear', id, ...spot });
  }
  const supplies = ['ration'];
  if (chance(rng, 0.6)) supplies.push('firepot');
  if (region.biome === 'mine' || chance(rng, 0.35)) supplies.push('oil');
  for (const id of supplies) {
    const spot = freeTile(region, rng, 3);
    if (spot) region.items.push({ kind: 'supply', id, ...spot });
  }
}
