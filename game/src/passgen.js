// Pass generation: one seed builds the whole mountain. Nine regions sit on a 3x3 grid joined by a
// random spanning tree plus two loop edges (so the way back can route round a blocked pass); the
// trailhead is on the bottom row, biomes climb a danger ladder with depth, the quest's three
// rumours point at the three deepest regions (one true), and each hazard's gear is placed in a
// shallower region so the pass is always solvable. regiongen.js and populate.js then fill each map.

import { createRng, fork, pick, randInt, shuffle } from './rng.js';
import { BIOMES, BIOME_LADDER, HAZARD_GEAR, QUESTS } from './data/biomes.js';
import { carveRegion } from './regiongen.js';
import { populateRegion } from './populate.js';

export const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
export const OPPOSITE = { N: 'S', S: 'N', E: 'W', W: 'E' };

export function generatePass(seed) {
  const rng = createRng(seed);
  const regions = [];
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) regions.push({ id: gy * 3 + gx, gx, gy, links: {} });
  const at = (gx, gy) => (gx < 0 || gy < 0 || gx > 2 || gy > 2 ? null : regions[gy * 3 + gx]);

  // Spanning tree by randomized Prim, then two loop edges.
  const start = at(randInt(rng, 0, 2), 2);
  const inTree = new Set([start.id]);
  const edges = [];
  const frontier = () => {
    const f = [];
    for (const id of inTree) {
      const r = regions[id];
      for (const [d, [dx, dy]] of Object.entries(DIRS)) {
        const n = at(r.gx + dx, r.gy + dy);
        if (n && !inTree.has(n.id)) f.push([r, d, n]);
      }
    }
    return f;
  };
  const link = (a, d, b, loop) => {
    a.links[d] = { to: b.id, loop };
    b.links[OPPOSITE[d]] = { to: a.id, loop };
    edges.push({ a: a.id, b: b.id, loop });
  };
  while (inTree.size < 9) {
    const [a, d, b] = pick(rng, frontier());
    link(a, d, b, false);
    inTree.add(b.id);
  }
  const spare = [];
  for (const r of regions) for (const d of ['E', 'S']) {
    const n = at(r.gx + DIRS[d][0], r.gy + DIRS[d][1]);
    if (n && !r.links[d]) spare.push([r, d, n]);
  }
  for (const [a, d, b] of shuffle(rng, spare).slice(0, 2)) link(a, d, b, true);

  // Depth by breadth-first search from the trailhead.
  const depth = bfsDepth(regions, start.id);
  regions.forEach((r) => (r.depth = depth[r.id]));

  // Biomes up the ladder: sorted by depth with light seeded swaps between neighbours.
  const ladder = BIOME_LADDER.slice();
  for (let k = 0; k < 3; k++) {
    const i = randInt(rng, 0, ladder.length - 2);
    [ladder[i], ladder[i + 1]] = [ladder[i + 1], ladder[i]];
  }
  const order = shuffle(rng, regions.filter((r) => r !== start)).sort((a, b) => a.depth - b.depth);
  start.biome = 'trailhead';
  order.forEach((r, i) => (r.biome = ladder[i]));
  const usedNames = new Set();
  for (const r of regions) {
    const b = BIOMES[r.biome];
    let name = pick(rng, b.names);
    while (usedNames.has(name)) name = pick(rng, b.names);
    usedNames.add(name);
    r.name = name;
    r.hazards = b.hazards.slice();
    r.loot = [];
    r.number = 0;
  }
  // Region numbers 1..9 in climbing order, so the HUD reads "Region 4 of 9" as height.
  [start, ...order].forEach((r, i) => (r.number = i + 1));

  // The quest: three rumours at the three deepest regions, exactly one true.
  const questKind = pick(rng, ['relic', 'curse', 'beast']);
  const candidates = order.slice(-3);
  const target = pick(rng, candidates);
  target.objective = questKind;
  const rumours = shuffle(rng, candidates).map((r) => ({ region: r.id, status: 'unknown' }));
  const quest = { kind: questKind, ...QUESTS[questKind], target: target.id, rumours, done: false, clueFound: false, returned: false };

  // The waystone bearing the true clue sits in a middle region off the rumour list.
  const middle = order.filter((r) => !candidates.includes(r));
  const stone = middle[Math.min(middle.length - 1, randInt(rng, 1, Math.max(1, middle.length - 2)))];
  stone.waystone = true;

  // A cliff band gates the edge into one rumoured region; the rope lies somewhere reachable without it.
  const gated = pick(rng, candidates);
  const parentDir = Object.entries(gated.links).sort((a, b) => depth[a[1].to] - depth[b[1].to])[0][0];
  gated.links[parentDir].cliff = true;
  regions[gated.links[parentDir].to].links[OPPOSITE[parentDir]].cliff = true;
  const reachable = reachWithout(regions, start.id, gated.id, parentDir);

  // Gear for each hazard: in a shallower, reachable region that does not itself have the hazard.
  const firstDepth = (hz) => Math.min(...regions.filter((r) => r.hazards.includes(hz)).map((r) => r.depth), 99);
  const placeGear = (gearId, beforeDepth) => {
    let pool = regions.filter((r) => reachable.has(r.id) && r.depth < beforeDepth && !r.hazards.length);
    if (!pool.length) pool = [start];
    pick(rng, pool).loot.push(gearId);
  };
  for (const hz of ['ice', 'dark', 'cold']) if (firstDepth(hz) < 99) placeGear(HAZARD_GEAR[hz], firstDepth(hz));
  placeGear('rope', Math.max(2, gated.depth));
  // Arms: a spear early, the buckler and axe a little higher.
  placeGear('spear', 2);
  placeGear('buckler', 3);
  placeGear('axe', 4);

  const pass = { seed, regions, edges, start: start.id, quest, gatedRegion: gated.id };
  for (const r of regions) {
    carveRegion(r, pass, fork(rng, r.id));
    populateRegion(r, pass, fork(rng, 100 + r.id));
  }
  return pass;
}

export function bfsDepth(regions, from) {
  const depth = new Array(regions.length).fill(99);
  depth[from] = 0;
  const q = [from];
  while (q.length) {
    const id = q.shift();
    for (const l of Object.values(regions[id].links)) {
      if (depth[l.to] > depth[id] + 1) {
        depth[l.to] = depth[id] + 1;
        q.push(l.to);
      }
    }
  }
  return depth;
}

/** Shortest region route between two regions (list of ids, both ends included); with
 *  noCliffs it keeps off rope-gated edges. An unreachable `to` gives a route of just [to]. */
export function regionRoute(regions, from, to, noCliffs = false) {
  const prev = new Map([[from, -1]]);
  const q = [from];
  while (q.length) {
    const id = q.shift();
    if (id === to) break;
    for (const [d, l] of Object.entries(regions[id].links)) {
      if (noCliffs && regions[id].exits[d] && regions[id].exits[d].cliff) continue;
      if (!prev.has(l.to)) { prev.set(l.to, id); q.push(l.to); }
    }
  }
  if (!prev.has(to)) return [to];
  const route = [];
  for (let id = to; id !== -1 && id !== undefined; id = prev.get(id)) route.unshift(id);
  return route;
}

function reachWithout(regions, from, gatedId, dir) {
  const blockedFrom = regions[gatedId].links[dir].to;
  const seen = new Set([from]);
  const q = [from];
  while (q.length) {
    const id = q.shift();
    for (const [d, l] of Object.entries(regions[id].links)) {
      if ((id === gatedId && d === dir) || (id === blockedFrom && l.to === gatedId && l.cliff)) continue;
      if (!seen.has(l.to)) { seen.add(l.to); q.push(l.to); }
    }
  }
  return seen;
}
