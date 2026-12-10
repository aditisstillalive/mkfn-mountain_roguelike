// Region carving: turns one region's biome recipe into a 60x30 tile map. Cellular-automaton
// caves give the shape, then rifts (chasms), meltwater streams, ice and snow fields, pine stands
// and boulders are laid by the recipe, and finally a "spine" of paths from the centre to every
// exit is re-cut so the region is always crossable (chasms on the spine become rope bridges).
// A gated exit gets a cliff band that only the rope climbs.

import { T, W, H, TERRAIN } from './data/terrain.js';
import { BIOMES } from './data/biomes.js';
import { rand, randInt, chance, pick } from './rng.js';

export const idx = (x, y) => y * W + x;
export const inMap = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const interior = (x, y) => x >= 1 && y >= 1 && x < W - 1 && y < H - 1;

export function carveRegion(region, pass, rng) {
  const biome = BIOMES[region.biome];
  const floor = T[biome.floor];
  const tiles = new Uint8Array(W * H).fill(T.WALL);
  region.tiles = tiles;
  region.changed = new Uint8Array(W * H);
  region.seen = new Uint8Array(W * H);
  region.center = { x: 30, y: 15 };

  // 1. Caves.
  let open = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) open[idx(x, y)] = chance(rng, biome.feat.open) ? 1 : 0;
  for (let it = 0; it < 4; it++) {
    const next = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      let walls = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!open[idx(x + dx, y + dy)]) walls++;
      next[idx(x, y)] = walls >= 5 ? 0 : 1;
    }
    open = next;
  }
  for (let i = 0; i < W * H; i++) if (open[i]) tiles[i] = floor;
  disc(tiles, 30, 15, 3, floor);

  // 2. Exits on the border, one per link.
  region.exits = {};
  for (const [d, link] of Object.entries(region.links)) {
    const along = d === 'N' || d === 'S' ? randInt(rng, 14, 45) : randInt(rng, 7, 22);
    const x = d === 'E' ? W - 1 : d === 'W' ? 0 : along;
    const y = d === 'S' ? H - 1 : d === 'N' ? 0 : along;
    region.exits[d] = { x, y, to: link.to, cliff: !!link.cliff, loop: link.loop };
  }

  // 3. Features from the recipe.
  const f = biome.feat;
  for (let k = 0; k < f.chasm; k++) rift(tiles, rng, T.CHASM, randInt(rng, 2, 3), floor);
  for (let k = 0; k < f.water; k++) rift(tiles, rng, T.WATER, randInt(rng, 1, 2), floor);
  blobs(tiles, rng, T.ICE, f.ice, floor);
  blobs(tiles, rng, T.SNOW, f.snow, floor);
  scatterClusters(tiles, rng, T.PINE, f.pine, floor);
  for (let k = 0; k < f.boulder; k++) {
    const [x, y] = [randInt(rng, 2, W - 3), randInt(rng, 2, H - 3)];
    if (tiles[idx(x, y)] === floor) tiles[idx(x, y)] = T.BOULDER;
  }
  if (f.timber) for (let i = 0; i < W * H; i++) if (tiles[i] === T.WALL && chance(rng, 0.08) && touches(tiles, i, floor)) tiles[i] = T.TIMBER;

  // 4. The spine: centre to every exit, cut through anything; chasm becomes bridge.
  region.spine = [];
  for (const [d, e] of Object.entries(region.exits)) {
    const inner = stepIn(e, d, 2);
    cutPath(region, rng, 30, 15, inner.x, inner.y, floor);
    for (let k = -1; k <= 1; k++) {
      const ex = d === 'N' || d === 'S' ? e.x + k : e.x;
      const ey = d === 'N' || d === 'S' ? e.y : e.y + k;
      tiles[idx(ex, ey)] = T.EXIT;
      const a = stepIn({ x: ex, y: ey }, d, 1);
      if (!TERRAIN[tiles[idx(a.x, a.y)]].walk) tiles[idx(a.x, a.y)] = floor;
    }
    if (e.cliff) cliffBand(tiles, e, d);
  }

  // 5. Landmarks, only where the spine's walkers can get to them.
  const reach = reachMap(tiles, 30, 15);
  if (region.biome === 'trailhead') {
    disc(tiles, 30, 15, 2, T.GRASS);
    tiles[idx(30, 15)] = T.CAMP;
    tiles[idx(32, 14)] = T.HEARTH;
  } else if (!region.objective) {
    const spot = findOpen(tiles, rng, 5, (x, y) => reach[idx(x, y)] && Math.abs(x - 30) + Math.abs(y - 15) > 6);
    if (spot) tiles[idx(spot.x, spot.y)] = T.HEARTH;
  }
  if (region.waystone) {
    const spot = findOpen(tiles, rng, 3, (x, y) => reach[idx(x, y)] && Math.abs(x - 30) + Math.abs(y - 15) > 4);
    if (spot) { tiles[idx(spot.x, spot.y)] = T.WAYSTONE; region.waystoneAt = spot; }
  }
  if (region.objective) {
    disc(tiles, 30, 15, 3, floor);
    tiles[idx(30, 15)] = T.ALTAR;
    region.altar = { x: 30, y: 15 };
  }
  region.reach = reachMap(tiles, 30, 15);
}

/** Tiles a walker could ever stand on from (sx, sy): walkable, or blocked only by things the adventurer can clear. */
export function reachMap(tiles, sx, sy) {
  const seen = new Uint8Array(W * H);
  const q = [idx(sx, sy)];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop();
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inMap(nx, ny)) continue;
      const j = idx(nx, ny);
      const t = TERRAIN[tiles[j]];
      if (seen[j] || !(t.walk || t.climb || t.dig || t.push)) continue;
      seen[j] = 1;
      q.push(j);
    }
  }
  return seen;
}

export function stepIn(e, d, n) {
  const v = { N: [0, 1], S: [0, -1], E: [-1, 0], W: [1, 0] }[d];
  return { x: e.x + v[0] * n, y: e.y + v[1] * n };
}

/** A wandering two-wide path; it remembers its tiles as the region's spine. */
export function cutPath(region, rng, x0, y0, x1, y1, floor) {
  const tiles = region.tiles;
  let x = x0, y = y0, guard = 0;
  while ((x !== x1 || y !== y1) && guard++ < 400) {
    if (chance(rng, 0.72)) {
      if (Math.abs(x1 - x) > Math.abs(y1 - y) || (x !== x1 && chance(rng, 0.3))) x += Math.sign(x1 - x);
      else y += Math.sign(y1 - y);
    } else {
      const [dx, dy] = pick(rng, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
      if (interior(x + dx, y + dy) && x + dx > 1 && x + dx < W - 2 && y + dy > 1 && y + dy < H - 2) { x += dx; y += dy; }
    }
    for (const [bx, by] of [[x, y], [x + 1, y], [x, y + 1]]) {
      if (!interior(bx, by)) continue;
      const i = idx(bx, by);
      const t = tiles[i];
      if (t === T.CHASM) tiles[i] = T.BRIDGE;
      else if (!TERRAIN[t].walk && t !== T.EXIT) tiles[i] = floor;
      region.spine.push(i);
    }
  }
}

function cliffBand(tiles, e, d) {
  // Rows 1-2 inside the exit, wide enough that no diagonal step reaches the exit tiles around it.
  for (let depth = 1; depth <= 2; depth++) for (let k = -4; k <= 4; k++) {
    const p = stepIn(e, d, depth);
    const x = d === 'N' || d === 'S' ? p.x + k : p.x;
    const y = d === 'N' || d === 'S' ? p.y : p.y + k;
    if (interior(x, y)) tiles[idx(x, y)] = T.CLIFF;
  }
}

function disc(tiles, cx, cy, r, t) {
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (interior(x, y) && (x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1) tiles[idx(x, y)] = t;
  }
}

function rift(tiles, rng, t, width, floor) {
  const horizontal = chance(rng, 0.5);
  let x = horizontal ? 1 : randInt(rng, 8, W - 9);
  let y = horizontal ? randInt(rng, 5, H - 6) : 1;
  const len = horizontal ? randInt(rng, 30, 56) : randInt(rng, 18, 28);
  for (let s = 0; s < len; s++) {
    if (horizontal) { x++; if (chance(rng, 0.45)) y += chance(rng, 0.5) ? 1 : -1; }
    else { y++; if (chance(rng, 0.45)) x += chance(rng, 0.5) ? 1 : -1; }
    for (let k = 0; k < width; k++) {
      const bx = horizontal ? x : x + k, by = horizontal ? y + k : y;
      if (interior(bx, by) && bx > 3 && bx < W - 4 && by > 3 && by < H - 4) {
        const i = idx(bx, by);
        if (t === T.CHASM || tiles[i] === floor || tiles[i] === T.SNOW) tiles[i] = t;
      }
    }
  }
}

function blobs(tiles, rng, t, density, floor) {
  const n = Math.round(density * 22);
  for (let k = 0; k < n; k++) {
    const cx = randInt(rng, 3, W - 4), cy = randInt(rng, 3, H - 4), r = randInt(rng, 2, 4);
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r - 1; x <= cx + r + 1; x++) {
      if (!interior(x, y)) continue;
      const i = idx(x, y);
      if (tiles[i] === floor && ((x - cx) / 1.4) ** 2 + (y - cy) ** 2 <= r * r * (0.7 + rand(rng) * 0.5)) tiles[i] = t;
    }
  }
}

function scatterClusters(tiles, rng, t, density, floor) {
  const n = Math.round(density * 60);
  for (let k = 0; k < n; k++) {
    let x = randInt(rng, 2, W - 3), y = randInt(rng, 2, H - 3);
    for (let s = 0; s < 6; s++) {
      if (interior(x, y) && tiles[idx(x, y)] === floor) tiles[idx(x, y)] = t;
      x += randInt(rng, -1, 1);
      y += randInt(rng, -1, 1);
    }
  }
}

function touches(tiles, i, t) {
  const x = i % W, y = (i / W) | 0;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inMap(x + dx, y + dy) && tiles[idx(x + dx, y + dy)] === t);
}

/** An open walkable tile with `clear` walkable neighbours around it, passing `ok`. */
export function findOpen(tiles, rng, clear, ok) {
  for (let tries = 0; tries < 400; tries++) {
    const x = randInt(rng, 3, W - 4), y = randInt(rng, 3, H - 4);
    if (!ok(x, y) || !TERRAIN[tiles[idx(x, y)]].walk || tiles[idx(x, y)] === T.EXIT) continue;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (TERRAIN[tiles[idx(x + dx, y + dy)]].walk) n++;
    if (n - 1 >= clear) return { x, y };
  }
  return null;
}
