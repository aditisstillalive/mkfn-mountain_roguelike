// Run state: builds a new run from a seed (the pass, the adventurer at the trailhead camp, the
// starting kit) and clones the parts one action can touch, for the tactics forecast.

import { generatePass } from './passgen.js';
import { createRng } from './rng.js';
import { computeFov } from './fov.js';
import { planIntent } from './ai.js';
import { log } from './rules.js';

export function createRun(seed) {
  const pass = generatePass(seed);
  const start = pass.regions[pass.start];
  const state = {
    seed,
    pass,
    rng: createRng(seed ^ 0x5eed),
    turn: 0,
    phase: 'play',
    player: {
      region: start.id, x: 30, y: 16, hp: 20, maxHp: 20, sta: 6, maxSta: 6, warmth: 10, maxWarmth: 10,
      gear: {}, sup: { ration: 3, firepot: 1, oil: 0 }, braced: false, carrying: false,
    },
    log: [],
    hits: [],
    stats: { kills: {}, dmgTaken: 0, dmgDealt: 0, shoves: 0, falls: 0, dodges: 0, regions: 1, route: [start.id], cause: '', changedTiles: 0, questTurn: 0 },
  };
  start.visited = true;
  const q = pass.quest;
  log(state, `Seed ${seed}. The mountain calls: ${q.title}.`, 'region');
  log(state, `Three rumours at camp. Only one is true; a waystone in the pass bears the true clue.`, 'clue');
  log(state, `Arrows/numpad/vi keys move · S+dir shove · B brace · F flare · T firepot · E eat · M atlas · ? help`);
  computeFov(state);
  for (const m of start.monsters) planIntent(state, m);
  return state;
}

/** A copy of everything one action and one world turn can change, sharing the rest. */
export function cloneForSim(state) {
  const cur = state.player.region;
  const r = state.pass.regions[cur];
  const region = {
    ...r,
    tiles: r.tiles.slice(),
    monsters: r.monsters.map((m) => ({ ...m, intent: m.intent && { ...m.intent } })),
    items: r.items.map((i) => ({ ...i })),
    fires: (r.fires || []).map((f) => ({ ...f })),
  };
  const regions = state.pass.regions.slice();
  regions[cur] = region;
  const p = state.player;
  return {
    ...state,
    sim: true,
    simLeft: false,
    simQuest: false,
    rng: { ...state.rng },
    player: { ...p, gear: { ...p.gear }, sup: { ...p.sup } },
    pass: { ...state.pass, regions, quest: { ...state.pass.quest, rumours: state.pass.quest.rumours.map((x) => ({ ...x })) } },
    log: [],
    notes: [],
    hits: [],
    stats: { ...state.stats, kills: { ...state.stats.kills }, route: state.stats.route.slice() },
  };
}
