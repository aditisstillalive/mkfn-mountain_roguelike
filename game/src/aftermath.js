// The way back: the moment the quest is done, the mountain answers. Every region on the route
// from the quest site down to camp changes, seeded: avalanches bury an exit in rubble, ice thaws
// to meltwater (or meltwater freezes to black ice), rockfall scatters boulders and new cracks,
// campfires gutter out, and quest-bound hunters take up the trail. Changed tiles are flagged so
// the map and the atlas show exactly what is different on the walk down.

import { T, W, H, TERRAIN } from './data/terrain.js';
import { idx, inMap, stepIn, reachMap } from './regiongen.js';
import { regionRoute } from './passgen.js';
import { makeMonster, freeTile } from './populate.js';
import { createRng, randInt, chance, shuffle } from './rng.js';

const HUNTERS = { relic: ['poacher', 'wolf', 'wolf'], curse: ['wraith', 'wraith', 'wight'], beast: ['brood', 'brood', 'brood'] };

export function applyAftermath(state) {
  const pass = state.pass;
  const rng = createRng(pass.seed * 7 + 13);
  const route = regionRoute(pass.regions, pass.quest.target, pass.start);
  pass.changes = [];
  route.forEach((id, k) => {
    const r = pass.regions[id];
    const towardCamp = k + 1 < route.length ? Object.entries(r.exits).find(([, e]) => e.to === route[k + 1])?.[0] : null;
    const kinds = [];
    let tiles = 0;
    const menu = shuffle(rng, ['avalanche', 'rockfall', r.hazards.includes('ice') || r.biome === 'icefalls' ? 'thaw' : 'freeze']);
    const terrainKinds = id === pass.start ? ['hearths out'] : menu.slice(0, k === 0 ? 1 : 2);
    for (const kind of terrainKinds) {
      const n = change(r, kind, towardCamp, rng);
      if (n > 0) { kinds.push(`${kind} (${n})`); tiles += n; }
    }
    if (id !== pass.start) {
      const pack = HUNTERS[pass.quest.kind].slice(0, k === 0 ? 2 : 3);
      let placed = 0;
      for (const kind of pack) {
        const spot = freeTile(r, rng, 4, (x, y) => !(r === state.pass.regions[state.player.region] && Math.abs(x - state.player.x) + Math.abs(y - state.player.y) < 8));
        if (!spot) continue;
        const m = makeMonster(kind, spot.x, spot.y);
        m.awake = true; m.hunter = true;
        r.monsters.push(m);
        placed++;
      }
      if (placed) kinds.push(`${placed} hunters`);
    }
    r.aftermath = kinds;
    r.reach = reachMap(r.tiles, r.center.x, r.center.y);
    pass.changes.push({ region: id, kinds, tiles });
  });
  state.stats.changedTiles = pass.changes.reduce((s, c) => s + c.tiles, 0);
  state.log.push({ turn: state.turn, text: `THE MOUNTAIN ANSWERS: ${route.length} regions on the way down have changed (${state.stats.changedTiles} tiles). Watch the pass.`, tone: 'change' });
}

function mark(r, i, t) {
  if (r.tiles[i] === t) return 0;
  r.tiles[i] = t;
  r.changed[i] = 1;
  return 1;
}

function change(r, kind, towardCamp, rng) {
  let n = 0;
  const spine = new Set(r.spine);
  if (kind === 'avalanche' && towardCamp) {
    const e = r.exits[towardCamp];
    for (let depth = 2; depth <= 4; depth++) for (let k = -3; k <= 3; k++) {
      const p = stepIn(e, towardCamp, depth);
      const x = towardCamp === 'N' || towardCamp === 'S' ? p.x + k : p.x;
      const y = towardCamp === 'N' || towardCamp === 'S' ? p.y : p.y + k;
      if (inMap(x, y) && x > 0 && y > 0 && x < W - 1 && y < H - 1 && TERRAIN[r.tiles[idx(x, y)]].walk) n += mark(r, idx(x, y), T.RUBBLE);
    }
    for (let s = 0; s < 40; s++) {
      const p = stepIn(e, towardCamp, randInt(rng, 5, 12));
      const x = p.x + randInt(rng, -5, 5), y = p.y + randInt(rng, -3, 3);
      if (inMap(x, y) && r.tiles[idx(x, y)] !== T.EXIT && TERRAIN[r.tiles[idx(x, y)]].walk) n += mark(r, idx(x, y), T.SNOW);
    }
  } else if (kind === 'rockfall') {
    for (let s = 0; s < 70; s++) {
      const i = r.spine[randInt(rng, 0, r.spine.length - 1)];
      if (i === undefined) break;
      const x = (i % W) + randInt(rng, -3, 3), y = ((i / W) | 0) + randInt(rng, -2, 2);
      if (!inMap(x, y) || x < 2 || y < 2 || x > W - 3 || y > H - 3) continue;
      const j = idx(x, y);
      const t = r.tiles[j];
      if (!TERRAIN[t].walk || t === T.EXIT || t === T.ALTAR || t === T.CAMP || t === T.BRIDGE) continue;
      if (spine.has(j)) { if (chance(rng, 0.35)) n += mark(r, j, chance(rng, 0.5) ? T.BOULDER : T.RUBBLE); }
      else n += mark(r, j, chance(rng, 0.45) ? T.CHASM : T.BOULDER);
    }
  } else if (kind === 'thaw') {
    for (let i = 0; i < W * H; i++) if (r.tiles[i] === T.ICE && chance(rng, 0.8)) n += mark(r, i, T.WATER);
  } else if (kind === 'freeze') {
    for (let i = 0; i < W * H; i++) {
      if (r.tiles[i] === T.WATER || (r.tiles[i] === T.SNOW && chance(rng, 0.5))) n += mark(r, i, T.ICE);
    }
    if (n < 12) for (let s = 0; s < 3; s++) {
      const i = r.spine[randInt(rng, 0, r.spine.length - 1)];
      for (let k = 0; k < 9 && i !== undefined; k++) {
        const j = i + randInt(rng, -2, 2) + randInt(rng, -1, 1) * W;
        if (j > 0 && j < W * H && TERRAIN[r.tiles[j]].walk && r.tiles[j] !== T.EXIT && r.tiles[j] !== T.BRIDGE) n += mark(r, j, T.ICE);
      }
    }
  } else if (kind === 'hearths out') {
    for (let i = 0; i < W * H; i++) if (r.tiles[i] === T.HEARTH) n += mark(r, i, T.ASH);
  }
  return n;
}
