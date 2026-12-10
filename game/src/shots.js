// Screenshot scenes (?shot=NAME&seed=N). Each builds a real run from the seed with the game's
// own code and moves it to a telling moment: `cover` an ordinary wolf-and-poacher fight on a
// chasm edge with the tactics forecast live, `atlas` the explored pass, `return` the walk back
// after the quest with the changed tiles, `end` the outcome screen of an autopilot run.

import { createRun } from './state.js';
import { T, W, H, TERRAIN } from './data/terrain.js';
import { idx, inMap, stepIn } from './regiongen.js';
import { makeMonster } from './populate.js';
import { planIntent, cheb, monsterAt } from './ai.js';
import { clearLine, computeFov } from './fov.js';
import { act, enterRegion, log } from './rules.js';
import { regionRoute } from './passgen.js';
import { forecast } from './forecast.js';
import { autopilotStep } from './autopilot.js';

const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

export function stageShot(name, seed) {
  if (name === 'title') return { state: null, screen: 'title' };
  if (name === 'cover') return { state: cover(seed) };
  if (name === 'atlas') return { state: atlas(seed), overlay: 'atlas' };
  if (name === 'return') return { state: homeward(seed) };
  if (name === 'end') return { state: ending(seed) };
  return { state: createRun(seed) };
}

/** A new run whose log keeps only its opening line, so a staged scene's log reads as the moment. */
function fresh(seed) {
  const state = createRun(seed);
  state.log.length = 1;
  return state;
}

/** Walk the run's route to `regionId`: mark it travelled, its seen tiles known, its loot in the pack. */
function travel(state, regionId, take = true) {
  const pass = state.pass;
  for (const id of regionRoute(pass.regions, pass.start, regionId)) {
    const r = pass.regions[id];
    if (!r.visited) { r.visited = true; state.stats.regions++; }
    if (!state.stats.route.includes(id)) state.stats.route.push(id);
    for (let i = 0; i < W * H; i++) if (r.reach[i]) r.seen[i] = 1;
    if (!take) continue;
    for (const it of r.items.filter((x) => x.kind !== 'relic')) {
      if (it.kind === 'gear') state.player.gear[it.id] = true;
      else state.player.sup[it.id] += 1;
    }
    r.items = r.items.filter((x) => x.kind === 'relic');
    const q = pass.quest.rumours.find((x) => x.region === id);
    if (q) q.status = id === pass.quest.target ? 'true' : 'false';
  }
}

function place(state, regionId, x, y) {
  state.player.region = regionId;
  state.player.x = x;
  state.player.y = y;
}

function cover(seed) {
  const state = fresh(seed);
  const pass = state.pass;
  const pool = pass.regions.filter((r) => !r.objective && r.id !== pass.start && !r.hazards.includes('dark'))
    .sort((a, b) => (['scree', 'gorge', 'ridge'].includes(b.biome) ? 1 : 0) - (['scree', 'gorge', 'ridge'].includes(a.biome) ? 1 : 0));
  for (const r of pool) {
    const spot = findFight(r);
    if (!spot) continue;
    travel(state, r.id);
    const p = state.player;
    place(state, r.id, spot.P[0], spot.P[1]);
    Object.assign(p, { hp: 13, warmth: 7, sta: 5 });
    p.gear = { ...p.gear, spear: true, buckler: true, crampons: true };
    p.sup = { ration: 1, firepot: 1, oil: 0 };
    r.monsters = r.monsters.filter((m) => cheb(m.x, m.y, p.x, p.y) > 12);
    for (const [kind, [x, y]] of [['wolf', spot.A], ['wolf', spot.B], ['poacher', spot.Q]]) {
      const m = makeMonster(kind, x, y);
      m.awake = true;
      r.monsters.push(m);
    }
    state.turn = 186;
    state.stats.kills = { wolf: 2, imp: 1 };
    log(state, `Region ${r.number}/9 · ${r.name}. A pack works the chasm edge.`, 'region');
    log(state, 'A ridge wolf circles to your flank; the other closes to bite.', 'bad');
    log(state, 'A poacher draws on you from the rocks: the yellow line is the arrow.', 'warn');
    computeFov(state);
    for (const m of r.monsters) planIntent(state, m);
    return state;
  }
  return state;
}

/** A floor tile P with a foe tile A beside it and a chasm beyond A, a lunge lane to B and a bow line from Q. */
function findFight(r) {
  const walk = (x, y) => inMap(x, y) && TERRAIN[r.tiles[idx(x, y)]].walk && !TERRAIN[r.tiles[idx(x, y)]].ice && r.tiles[idx(x, y)] !== T.EXIT && r.tiles[idx(x, y)] !== T.BRIDGE;
  const chasm = (x, y) => inMap(x, y) && r.tiles[idx(x, y)] === T.CHASM;
  const tiles = [];
  for (let y = 5; y < H - 5; y++) for (let x = 8; x < W - 8; x++) tiles.push([x, y]);
  tiles.sort((a, b) => Math.abs(a[0] - 30) / 2 + Math.abs(a[1] - 15) - Math.abs(b[0] - 30) / 2 - Math.abs(b[1] - 15));
  for (const [x, y] of tiles) {
    if (!walk(x, y) || !r.reach[idx(x, y)]) continue;
    for (const [ax, ay] of D8.slice(0, 4)) {
      if (!walk(x + ax, y + ay) || !chasm(x + 2 * ax, y + 2 * ay)) continue;
      for (const [bx, by] of D8) {
        if ((bx === ax && by === ay) || (bx === -ax && by === -ay)) continue;
        if (!walk(x + bx, y + by) || !walk(x + 2 * bx, y + 2 * by)) continue;
        for (let k = 0; k < 40; k++) {
          const qx = x - 5 * ax + ((k % 7) - 3), qy = y - 5 * ay + (((k / 7) | 0) - 3);
          if (!walk(qx, qy) || cheb(qx, qy, x, y) < 4 || cheb(qx, qy, x, y) > 6) continue;
          if (!clearLine(r, qx, qy, x, y, true)) continue;
          return { P: [x, y], A: [x + ax, y + ay], B: [x + 2 * bx, y + 2 * by], Q: [qx, qy] };
        }
      }
    }
  }
  return null;
}

/** The atlas after real play: the autopilot climbs until six regions are known and the clue is read. */
function atlas(seed) {
  const played = createRun(seed);
  for (let k = 0; k < 3000 && played.phase === 'play' && !(played.stats.regions >= 6 && played.pass.quest.clueFound); k++) autopilotStep(played, forecast(played));
  if (played.phase === 'play' && played.stats.regions >= 6) return played;
  // Fallback for a seed the autopilot cannot climb: walk the route by hand to the waystone.
  const state = fresh(seed);
  const pass = state.pass;
  const deep = pass.regions.slice().sort((a, b) => b.depth - a.depth);
  const skip = new Set([deep[0].id, deep[1].id]);
  for (const r of pass.regions) if (!skip.has(r.id) && !(r.id === pass.gatedRegion)) travel(state, r.id);
  const stone = pass.regions.find((r) => r.waystone);
  const w = stone.waystoneAt;
  const near = D8.map(([dx, dy]) => [w.x + dx, w.y + dy]).find(([x, y]) => TERRAIN[stone.tiles[idx(x, y)]].walk);
  place(state, stone.id, near[0], near[1]);
  state.turn = 404;
  computeFov(state);
  act(state, { type: 'move', dx: w.x - near[0], dy: w.y - near[1] });
  return state;
}

function homeward(seed) {
  const state = fresh(seed);
  const pass = state.pass;
  const q = pass.quest;
  const target = pass.regions[q.target];
  travel(state, target.id);
  const p = state.player;
  p.gear = { ...p.gear, rope: true, cloak: true, lantern: true };
  Object.assign(p, { hp: 15, warmth: 8, sup: { ration: 1, firepot: 1, oil: 2 } });
  state.turn = 538;
  // Finish the quest through the real rules.
  const a = target.altar;
  const foe = target.monsters.find((m) => ['warden', 'bell', 'matriarch'].includes(m.kind));
  target.monsters = target.monsters.filter((m) => m === foe || cheb(m.x, m.y, a.x, a.y) > 10);
  if (q.kind === 'relic') {
    foe.hp = 0;
    target.monsters = target.monsters.filter((m) => m.hp > 0);
    state.stats.kills.warden = 1;
    place(state, target.id, a.x - 1, a.y);
    computeFov(state);
    act(state, { type: 'move', dx: 1, dy: 0 });
  } else {
    foe.hp = q.kind === 'beast' ? 10 : 1;
    const side = D8.map(([dx, dy]) => [foe.x + dx, foe.y + dy]).find(([x, y]) => TERRAIN[target.tiles[idx(x, y)]].walk && !monsterAt(target, x, y));
    place(state, target.id, side[0], side[1]);
    computeFov(state);
    act(state, { type: 'move', dx: foe.x - side[0], dy: foe.y - side[1] });
  }
  // Down the way home to the first region an avalanche buried (else the next one down).
  const route = regionRoute(pass.regions, target.id, pass.start);
  const buried = (id, n) => n > 0 && n < route.length - 1 && pass.regions[id].aftermath.some((a) => a.startsWith('avalanche'));
  let k = route.findIndex((id, n) => buried(id, n) && !pass.regions[id].hazards.includes('dark'));
  if (k < 1) k = route.findIndex(buried);
  if (k < 1) k = 1;
  for (let n = 1; n < k; n++) travel(state, route[n], false);
  const next = pass.regions[route[k]];
  const fromDir = Object.entries(next.exits).find(([, e]) => e.to === route[k - 1])[0];
  enterRegion(state, next.id, fromDir);
  const towardCamp = route[k + 1] !== undefined ? Object.entries(next.exits).find(([, e]) => e.to === route[k + 1]) : null;
  if (towardCamp) {
    // Stand 6-10 tiles short of the buried exit, with the rubble in plain sight.
    const [dir, ex] = towardCamp;
    let e = stepIn(ex, dir, 3);
    for (let i = 0, far = 99; i < W * H; i++) {
      const d = Math.abs((i % W) - 30) + Math.abs(((i / W) | 0) - 15);
      if (next.changed[i] && next.tiles[i] === T.RUBBLE && d < far) { far = d; e = { x: i % W, y: (i / W) | 0 }; }
    }
    let best = null;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const d = cheb(x, y, e.x, e.y);
      const i = idx(x, y);
      if (d < 3 || d > 7 || !next.reach[i] || next.changed[i] || !TERRAIN[next.tiles[i]].walk || next.tiles[i] === T.EXIT || monsterAt(next, x, y)) continue;
      if (!clearLine(next, x, y, e.x, e.y)) continue;
      const score = Math.abs(d - 5) + Math.abs(x - 30) / 30;
      if (!best || score < best.score) best = { x, y, score };
    }
    if (best) place(state, next.id, best.x, best.y);
  }
  for (let i = 0; i < W * H; i++) if (next.reach[i] || next.changed[i]) next.seen[i] = 1;
  const hunters = next.monsters.filter((m) => m.hunter);
  hunters.slice(0, 2).forEach((m, k) => {
    const spots = [[3, 1], [-2, 3], [3, -2], [-3, -1]];
    for (const [dx, dy] of spots.slice(k * 2)) {
      const x = p.x + dx, y = p.y + dy;
      if (inMap(x, y) && TERRAIN[next.tiles[idx(x, y)]].walk && !monsterAt(next, x, y)) { m.x = x; m.y = y; break; }
    }
  });
  computeFov(state);
  for (const m of next.monsters) planIntent(state, m);
  return state;
}

/** The return scene played on by the autopilot until the run really ends, death or camp. */
function ending(seed) {
  const state = homeward(seed);
  for (let k = 0; k < 6000 && state.phase === 'play'; k++) autopilotStep(state, forecast(state));
  if (state.phase === 'play') {
    state.player.hp = 0;
    state.phase = 'dead';
    state.stats.cause = 'lost in the pass';
  }
  return state;
}
