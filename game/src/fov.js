// Field of view: rays cast from the adventurer to every tile on a square perimeter, stopping at
// opaque terrain. Sight is 9 tiles in daylight, 1 in a dark region, 6 there with the lantern.

import { W, H, TERRAIN } from './data/terrain.js';
import { idx, inMap } from './regiongen.js';

export function sightRadius(state) {
  const r = state.pass.regions[state.player.region];
  if (!r.hazards.includes('dark')) return 9;
  return state.player.gear.lantern ? 6 : 1;
}

export function computeFov(state) {
  const p = state.player;
  const region = state.pass.regions[p.region];
  const vis = new Uint8Array(W * H);
  const R = sightRadius(state);
  vis[idx(p.x, p.y)] = 1;
  for (let k = -R; k <= R; k++) {
    for (const [tx, ty] of [[p.x + k, p.y - R], [p.x + k, p.y + R], [p.x - R, p.y + k], [p.x + R, p.y + k]]) {
      castRay(region, vis, p.x, p.y, tx, ty, R);
    }
  }
  for (let i = 0; i < vis.length; i++) if (vis[i]) region.seen[i] = 1;
  state.vis = vis;
  return vis;
}

function castRay(region, vis, x0, y0, x1, y1, R) {
  const dx = x1 - x0, dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let s = 1; s <= steps; s++) {
    const x = Math.round(x0 + (dx * s) / steps), y = Math.round(y0 + (dy * s) / steps);
    if (!inMap(x, y)) return;
    if ((x - x0) ** 2 + (y - y0) ** 2 > R * R + R) return;
    vis[idx(x, y)] = 1;
    if (TERRAIN[region.tiles[idx(x, y)]].opaque) return;
  }
}

/** True when no opaque or cover tile stands strictly between the two points. */
export function clearLine(region, x0, y0, x1, y1, stopAtCover = false) {
  const dx = x1 - x0, dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let s = 1; s < steps; s++) {
    const x = Math.round(x0 + (dx * s) / steps), y = Math.round(y0 + (dy * s) / steps);
    const t = TERRAIN[region.tiles[idx(x, y)]];
    if (t.opaque || (stopAtCover && t.cover)) return false;
  }
  return true;
}
