// Autopilot: a simple player the game can run on its own ([A] takes one autopilot turn). In a
// fight it takes the forecast's best option; otherwise it picks up what it sees, reads the
// waystone, heads for the quest region (or the nearest unexplored one), and after the quest
// walks the region route back to camp. Used for demo play and for soak-testing seeds.

import { T, W, H, TERRAIN } from './data/terrain.js';
import { idx, inMap } from './regiongen.js';
import { act, curRegion } from './rules.js';
import { regionRoute } from './passgen.js';
import { HAZARD_GEAR } from './data/biomes.js';

export function autopilotStep(state, options) {
  if (state.phase !== 'play') return false;
  const p = state.player;
  const goal = chooseGoal(state);
  const step = goal && pathStep(state, goal);
  // Pacing between the same two tiles: stop dancing and push on toward the goal.
  const trail = (state.autoTrail = state.autoTrail || []);
  trail.push(p.x * 100 + p.y);
  if (trail.length > 12) trail.shift();
  const pacing = trail.length === 12 && new Set(trail).size <= 3;
  if (pacing) { trail.length = 0; state.autoCommit = 8; }
  if (options.length) {
    // In a fight: take the forecast's best-scored option (it already weighs hp kept, exposure
    // next turn, damage dealt and kills) and never one that kills the adventurer. Walk on only
    // when the next step is free, or when breaking a stalemate costs less than it leaves.
    const live = (options.all || options).filter((x) => !x.dead);
    const best = live[0] || options[0];
    const onward = step && live.find((x) => x.action.type === 'move' && x.action.dx === step[0] && x.action.dy === step[1]);
    let o = best;
    if (onward && onward.dHp >= 0 && onward.expo === 0 && !best.kills) o = onward;
    else if (onward && state.autoCommit > 0 && p.hp + onward.dHp - onward.expo >= 8) o = onward;
    if (state.autoCommit > 0) state.autoCommit--;
    return act(state, o.action);
  }
  // Low on hp with no foe in reach: eat before any forced push onward.
  if (p.hp <= 8 && p.sup.ration > 0) return act(state, { type: 'eat' });
  if (state.autoCommit > 0 && step) { state.autoCommit--; return act(state, { type: 'move', dx: step[0], dy: step[1] }); }
  if (p.hp <= p.maxHp - 7 && p.sup.ration > 0) return act(state, { type: 'eat' });
  const calm = !curRegion(state).monsters.some((m) => m.awake && m.hp > 0);
  if (p.hp < 9 && calm) return act(state, { type: 'wait' });
  // Warming up out of the cold before going back in.
  if (state.autoWarm && !curRegion(state).hazards.includes('cold')) {
    if (p.warmth < p.maxWarmth - 1 && calm) return act(state, { type: 'wait' });
    state.autoWarm = false;
  }
  if (!step) return act(state, { type: 'wait' });
  return act(state, { type: 'move', dx: step[0], dy: step[1] });
}

function chooseGoal(state) {
  const p = state.player;
  const r = curRegion(state);
  const q = state.pass.quest;
  const item = r.items.filter((it) => r.seen[idx(it.x, it.y)] && (it.kind !== 'relic' || !r.monsters.some((m) => m.kind === 'warden')))
    .sort((a, b) => Math.abs(a.x - p.x) + Math.abs(a.y - p.y) - Math.abs(b.x - p.x) - Math.abs(b.y - p.y))[0];
  if (item) return item;
  // Freezing: make for a hearth in sight, or back to the region it came from, to warm up.
  if (r.hazards.includes('cold') && p.warmth <= (p.gear.cloak ? 3 : 5)) {
    const fire = findTile(r, T.HEARTH);
    if (fire) return fire;
    const back = Object.values(r.exits).find((e) => !state.pass.regions[e.to].hazards.includes('cold') && state.pass.regions[e.to].visited && (!e.cliff || p.gear.rope));
    if (back) { state.autoWarm = true; return { x: back.x, y: back.y }; }
  }
  if (r.waystoneAt && !q.clueFound) return r.waystoneAt;
  if (q.done) {
    if (r.id === state.pass.start) return { x: 30, y: 15 };
    return exitToward(state, state.pass.start);
  }
  if (r.id === q.target) {
    const foe = r.monsters.find((m) => ['warden', 'bell', 'matriarch'].includes(m.kind));
    return foe ? { x: foe.x, y: foe.y } : r.altar;
  }
  const noRope = !p.gear.rope;
  // The target behind a cliff band and no rope yet: explore for the rope first.
  let dest = q.clueFound && regionRoute(state.pass.regions, r.id, q.target, noRope).length > 1 ? q.target : null;
  // Keep the region it set out for until it gets there, so it never flip-flops between two.
  if (dest === null && state.autoDest !== undefined && !state.pass.regions[state.autoDest].visited) dest = state.autoDest;
  if (dest === null) {
    // Unexplored regions it has the gear for come first.
    const ready = (x) => x.hazards.every((h) => !HAZARD_GEAR[h] || p.gear[HAZARD_GEAR[h]]);
    const unseen = state.pass.regions.filter((x) => !x.visited);
    const open = (unseen.some(ready) ? unseen.filter(ready) : unseen).map((x) => x.id);
    const routes = open.map((id) => regionRoute(state.pass.regions, r.id, id, noRope)).filter((rt) => rt.length > 1).sort((a, b) => a.length - b.length);
    if (!routes.length) {
      // Every region it can reach is visited and the way on is still shut (no rope): search
      // the unseen corners, here first, then in the nearest region that still has some.
      const here = unseenTile(r);
      if (here) return here;
      const more = state.pass.regions.filter((x) => x.visited && x.id !== r.id && unseenTile(x))
        .map((x) => regionRoute(state.pass.regions, r.id, x.id, noRope)).filter((rt) => rt.length > 1).sort((a, b) => a.length - b.length);
      if (more.length) return exitToward(state, more[0][more[0].length - 1]);
    }
    dest = routes.length ? routes[0][routes[0].length - 1] : q.target;
    state.autoDest = dest;
  }
  return exitToward(state, dest);
}

/** A reachable walkable tile the adventurer has never seen, or null. */
function unseenTile(r) {
  for (let i = 0; i < W * H; i++) if (r.reach[i] && !r.seen[i] && TERRAIN[r.tiles[i]].walk) return { x: i % W, y: (i / W) | 0 };
  return null;
}

function findTile(r, t) {
  for (let i = 0; i < W * H; i++) if (r.tiles[i] === t && r.seen[i]) return { x: i % W, y: (i / W) | 0 };
  return null;
}

function exitToward(state, dest) {
  const r = curRegion(state);
  const noRope = !state.player.gear.rope;
  let route = regionRoute(state.pass.regions, r.id, dest, noRope);
  if (route.length < 2) route = regionRoute(state.pass.regions, r.id, dest);
  if (route.length < 2) return null;
  const e = Object.values(r.exits).find((x) => x.to === route[1] && !(x.cliff && noRope));
  if (!e) {
    const alt = Object.values(r.exits).find((x) => !x.cliff && !state.pass.regions[x.to].visited) || Object.values(r.exits).find((x) => !x.cliff);
    return alt ? { x: alt.x, y: alt.y } : null;
  }
  return { x: e.x, y: e.y };
}

/** First step of a breadth-first path to the goal, through anything the adventurer can cross;
 *  without crampons it keeps off black ice where another way exists. */
function pathStep(state, goal) {
  return (!state.player.gear.crampons && bfsStep(state, goal, true)) || bfsStep(state, goal, false);
}

function bfsStep(state, goal, avoidIce) {
  const p = state.player;
  const r = curRegion(state);
  const prev = new Int32Array(W * H).fill(-1);
  const start = idx(p.x, p.y), end = idx(goal.x, goal.y);
  prev[start] = start;
  const q = [start];
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    if (i === end) break;
    const x = i % W, y = (i / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (!inMap(nx, ny)) continue;
      const j = idx(nx, ny);
      if (prev[j] !== -1) continue;
      const t = r.tiles[j];
      const info = TERRAIN[t];
      const ok = j === end || (info.walk && t !== T.EXIT && !(avoidIce && info.ice)) || info.dig || info.push || (info.climb && p.gear.rope);
      if (!ok) continue;
      prev[j] = i;
      q.push(j);
    }
  }
  if (prev[end] === -1) return null;
  let i = end;
  while (prev[i] !== start) i = prev[i];
  return [(i % W) - p.x, ((i / W) | 0) - p.y];
}
