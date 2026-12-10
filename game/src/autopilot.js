// Autopilot: a simple player the game can run on its own ([A] takes one autopilot turn). In a
// fight it takes the forecast's best option; otherwise it picks up what it sees, reads the
// waystone, heads for the quest region (or the nearest unexplored one), and after the quest
// walks the region route back to camp. Used for demo play and for soak-testing seeds.

import { T, W, H, TERRAIN } from './data/terrain.js';
import { idx, inMap } from './regiongen.js';
import { act, curRegion } from './rules.js';
import { regionRoute } from './passgen.js';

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
  if (state.autoCommit > 0 && step) { state.autoCommit--; return act(state, { type: 'move', dx: step[0], dy: step[1] }); }
  if (options.length) {
    // Fight when a fight pays; otherwise keep walking unless the next step costs blood.
    const fights = options.filter((x) => x.kills || x.parts.some((t) => t.includes('→')));
    const onward = step && options.find((x) => x.action.type === 'move' && x.action.dx === step[0] && x.action.dy === step[1]);
    const o = fights.length ? fights[0] : onward && onward.dHp >= 0 ? onward : options.find((x) => !x.parts.includes('leave region')) || options[0];
    return act(state, o.action);
  }
  if (p.hp <= p.maxHp - 7 && p.sup.ration > 0) return act(state, { type: 'eat' });
  if (p.hp < 9 && !curRegion(state).monsters.some((m) => m.awake && m.hp > 0)) return act(state, { type: 'wait' });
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
  if (r.waystoneAt && !q.clueFound) return r.waystoneAt;
  if (q.done) {
    if (r.id === state.pass.start) return { x: 30, y: 15 };
    return exitToward(state, state.pass.start);
  }
  if (r.id === q.target) {
    const foe = r.monsters.find((m) => ['warden', 'bell', 'matriarch'].includes(m.kind));
    return foe ? { x: foe.x, y: foe.y } : r.altar;
  }
  let dest = q.clueFound ? q.target : null;
  if (dest === null) {
    const open = state.pass.regions.filter((x) => !x.visited).map((x) => x.id);
    const routes = open.map((id) => regionRoute(state.pass.regions, r.id, id)).filter((rt) => rt.length > 1).sort((a, b) => a.length - b.length);
    dest = routes.length ? routes[0][routes[0].length - 1] : q.target;
  }
  return exitToward(state, dest);
}

function exitToward(state, dest) {
  const r = curRegion(state);
  const route = regionRoute(state.pass.regions, r.id, dest);
  if (route.length < 2) return null;
  const e = Object.values(r.exits).find((x) => x.to === route[1]);
  if (e && e.cliff && !state.player.gear.rope) {
    const alt = Object.values(r.exits).find((x) => !x.cliff && !state.pass.regions[x.to].visited) || Object.values(r.exits).find((x) => !x.cliff);
    return alt ? { x: alt.x, y: alt.y } : null;
  }
  return e ? { x: e.x, y: e.y } : null;
}

/** First step of a breadth-first path to the goal, through anything the adventurer can cross. */
function pathStep(state, goal) {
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
      const ok = j === end || (info.walk && t !== T.EXIT) || info.dig || info.push || (info.climb && p.gear.rope);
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
