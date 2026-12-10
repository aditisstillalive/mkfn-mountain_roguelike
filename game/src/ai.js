// Creature intents. After every creature acts it plans its next move in the open: the intent
// (bite, lunge, charge, throw, aim, slam, toll, stalk, flee) and the exact tiles it will strike
// are drawn on the map and fed to the tactics forecast, so the adventurer always answers a
// visible threat. Bites follow you if you stay adjacent; lunges, charges, rocks, arrows and
// slams are committed to their tiles and can be dodged, or used against the creature.

import { BESTIARY } from './data/bestiary.js';
import { TERRAIN, T, W, H } from './data/terrain.js';
import { idx, inMap } from './regiongen.js';
import { clearLine } from './fov.js';

export const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
const sign = Math.sign;

export function monsterAt(region, x, y) {
  return region.monsters.find((m) => m.hp > 0 && m.x === x && m.y === y);
}

/** Tiles a creature will step onto on its own: walkable, not chasm, not burning. */
export function safeFor(region, x, y, m) {
  if (!inMap(x, y)) return false;
  const t = TERRAIN[region.tiles[idx(x, y)]];
  if (BESTIARY[m.kind].phase) return region.tiles[idx(x, y)] !== T.CHASM;
  if (!t.walk || region.tiles[idx(x, y)] === T.EXIT) return false;
  if ((region.fires || []).some((f) => f.x === x && f.y === y)) return false;
  return true;
}

/** Breadth-first distances from the adventurer over walkable ground, for stalking and fleeing. */
export function flowField(region, px, py) {
  const dist = new Int16Array(W * H).fill(999);
  const q = [idx(px, py)];
  dist[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    const x = i % W, y = (i / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (!inMap(nx, ny)) continue;
      const j = idx(nx, ny);
      if (dist[j] !== 999 || !TERRAIN[region.tiles[j]].walk) continue;
      dist[j] = dist[i] + 1;
      q.push(j);
    }
  }
  return dist;
}

const aligned = (dx, dy) => dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy);

export function planIntent(state, m) {
  const region = state.pass.regions[state.player.region];
  const b = BESTIARY[m.kind];
  const p = state.player;
  const dx = p.x - m.x, dy = p.y - m.y;
  const d = cheb(m.x, m.y, p.x, p.y);
  const dir = [sign(dx), sign(dy)];
  if (!m.awake) return (m.intent = { kind: m.hidden ? 'hidden' : 'sleep', tiles: [] });
  if (m.stun > 0) return (m.intent = { kind: 'stunned', tiles: [] });
  if (m.fear > 0 && b.brain !== 'bell') return (m.intent = { kind: 'flee', tiles: [] });
  if (b.slow && m.rest) return (m.intent = { kind: 'rest', tiles: [] });
  if (m.cool > 0) return (m.intent = { kind: 'reload', tiles: [] });
  const ring = () => {
    const t = [];
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (ox || oy) t.push([m.x + ox, m.y + oy]);
    return t;
  };
  const bite = () => ({ kind: 'bite', tiles: ring(), dmg: b.atk, chill: b.chill || 0 });

  switch (b.brain) {
    case 'lunger': {
      if (d === 1) return (m.intent = bite());
      const mid = [m.x + dir[0], m.y + dir[1]];
      if (d === 2 && aligned(dx, dy) && safeFor(region, mid[0], mid[1], m) && !monsterAt(region, mid[0], mid[1])) {
        return (m.intent = { kind: 'lunge', dir, tiles: [mid, [p.x, p.y]], dmg: b.lunge });
      }
      return (m.intent = { kind: 'stalk', tiles: [] });
    }
    case 'charger': {
      if (d === 1) return (m.intent = bite());
      if (aligned(dx, dy) && d >= 2 && d <= b.charge) {
        const tiles = [];
        let x = m.x, y = m.y, ok = true;
        for (let s = 1; s <= b.charge; s++) {
          x += dir[0]; y += dir[1];
          if (!inMap(x, y)) break;
          const t = TERRAIN[region.tiles[idx(x, y)]];
          if (s <= d && (!t.walk || (monsterAt(region, x, y) && s < d))) { ok = false; break; }
          if (!t.walk && region.tiles[idx(x, y)] !== T.CHASM) break;
          tiles.push([x, y]);
          if (region.tiles[idx(x, y)] === T.CHASM) break;
        }
        if (ok) return (m.intent = { kind: 'charge', dir, tiles, dmg: b.atk + 2, knock: b.knock });
      }
      return (m.intent = { kind: 'stalk', tiles: [] });
    }
    case 'thrower': {
      if (d === 1) return (m.intent = { kind: 'flee', tiles: [] });
      if (d <= b.range && clearLine(region, m.x, m.y, p.x, p.y)) return (m.intent = { kind: 'throw', tiles: [[p.x, p.y]], dmg: b.thrown });
      return (m.intent = { kind: 'stalk', tiles: [] });
    }
    case 'archer': {
      if (d === 1) return (m.intent = bite());
      if (d <= b.range && clearLine(region, m.x, m.y, p.x, p.y, true)) return (m.intent = { kind: 'aim', tiles: arrowLine(region, m, p.x, p.y, b.range), dmg: b.arrow });
      return (m.intent = { kind: 'stalk', tiles: [] });
    }
    case 'ambusher': {
      if (m.hidden) return (m.intent = { kind: 'hidden', tiles: [] });
      if (d === 1) return (m.intent = bite());
      return (m.intent = { kind: 'stalk', tiles: [] });
    }
    case 'slammer': {
      if (d <= 2 && m.tick % 2 === 0) return (m.intent = { kind: 'slam', tiles: ring(), dmg: b.slam });
      if (d === 1) return (m.intent = { kind: 'recover', tiles: [] });
      return (m.intent = { kind: 'stalk', tiles: [] });
    }
    case 'bell': {
      const left = 4 - (m.tick % 4);
      return (m.intent = { kind: 'toll', tiles: [], in: left });
    }
    default: {
      if (d === 1) return (m.intent = bite());
      return (m.intent = { kind: 'stalk', tiles: [] });
    }
  }
}

/** The line an arrow flies: from the archer through the target, out to its range. */
export function arrowLine(region, m, tx, ty, range) {
  const dx = tx - m.x, dy = ty - m.y;
  const n = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
  const tiles = [];
  for (let s = 1; s <= range; s++) {
    const x = Math.round(m.x + (dx * s) / n), y = Math.round(m.y + (dy * s) / n);
    if (!inMap(x, y)) break;
    const t = TERRAIN[region.tiles[idx(x, y)]];
    if (t.opaque) break;
    tiles.push([x, y]);
    if (t.cover) break;
  }
  return tiles;
}

/** One step for a stalking or fleeing creature, chosen on the flow field. */
export function chooseStep(state, region, m, flow, away) {
  const b = BESTIARY[m.kind];
  const here = flow[idx(m.x, m.y)];
  let best = null, bestScore = away ? here : b.phase ? Infinity : here;
  const p = state.player;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = m.x + dx, ny = m.y + dy;
    if (!safeFor(region, nx, ny, m) || monsterAt(region, nx, ny) || (nx === p.x && ny === p.y)) continue;
    let score;
    if (b.phase) score = cheb(nx, ny, p.x, p.y) * 10 + Math.abs(nx - p.x) + Math.abs(ny - p.y);
    else score = flow[idx(nx, ny)];
    if (b.fears && b.fears.includes('fire') && nearHearth(region, nx, ny)) score += away ? -50 : 50;
    if (away ? score > bestScore : score < bestScore) { bestScore = score; best = [nx, ny]; }
  }
  return best;
}

export function nearHearth(region, x, y) {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    if (inMap(x + dx, y + dy) && region.tiles[idx(x + dx, y + dy)] === T.HEARTH) return true;
  }
  return (region.fires || []).some((f) => cheb(f.x, f.y, x, y) <= 1);
}
