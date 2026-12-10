// The turn engine: one adventurer action, then every awake creature in the region carries out
// the intent it showed, then cold, fire and stamina tick, then each creature plans its next
// intent in the open. Combat is exact (damage = attack - defence, at least 1; no dice), so the
// tactics forecast can replay any option on a clone of the run and report true numbers.

import { T, TERRAIN } from './data/terrain.js';
import { BESTIARY } from './data/bestiary.js';
import { GEAR, BASE_ATK } from './data/gear.js';
import { idx, inMap, stepIn } from './regiongen.js';
import { planIntent, flowField, chooseStep, monsterAt, cheb } from './ai.js';
import { computeFov } from './fov.js';
import { OPPOSITE } from './passgen.js';
import { makeMonster } from './populate.js';
import { applyAftermath } from './aftermath.js';
import { rand } from './rng.js';

export const curRegion = (state) => state.pass.regions[state.player.region];
export const playerAtk = (p) => Math.max(BASE_ATK, p.gear.axe ? GEAR.axe.atk : 0, p.gear.spear ? GEAR.spear.atk : 0);
export const playerDef = (p) => (p.gear.buckler ? GEAR.buckler.def : 0);
export const shoveCost = (p) => (p.gear.buckler ? 1 : 2);
const nameOf = (m) => BESTIARY[m.kind].name;
const short = (m) => BESTIARY[m.kind].name.split(' ').pop();

/** Writes the message log; in a forecast it keeps only the short `note`, for the tactics panel. */
export function log(state, text, tone = '', note = '') {
  if (state.sim) { if (note) state.notes.push(note); return; }
  state.log.push({ turn: state.turn, text, tone });
  if (state.log.length > 80) state.log.shift();
}

/** Damage the adventurer takes from a hit of `dmg` after the buckler. */
export const takenFrom = (p, dmg) => Math.max(1, dmg - playerDef(p));

export function hurtPlayer(state, dmg, cause, chill = 0, raw = false) {
  const p = state.player;
  const real = raw ? dmg : takenFrom(p, dmg);
  p.hp -= real;
  state.stats.dmgTaken += real;
  if (chill) p.warmth = Math.max(0, p.warmth - (p.gear.cloak ? Math.ceil(chill / 2) : chill));
  state.hits.push({ x: p.x, y: p.y, n: real, you: true });
  if (p.hp <= 0 && state.phase === 'play') {
    state.phase = 'dead';
    state.stats.cause = cause;
  }
  return real;
}

export function hurtMonster(state, m, dmg, how) {
  const b = BESTIARY[m.kind];
  const real = how === 'fall' ? m.hp : Math.max(1, dmg - b.def);
  const before = m.hp;
  m.hp -= real;
  m.awake = true;
  m.hidden = false;
  if (how !== 'fall') state.stats.dmgDealt += Math.min(real, before);
  state.hits.push({ x: m.x, y: m.y, n: real, you: false });
  if (how === 'fall') state.stats.falls++;
  if (b.boss === 'beast' && (m.hp <= b.driveAt || how === 'fall')) return driveOut(state, m, how === 'fall' ? 'claws out of the chasm and' : 'bleeding,');
  if (m.hp <= 0) {
    state.stats.kills[m.kind] = (state.stats.kills[m.kind] || 0) + 1;
    if (b.boss === 'curse') completeQuest(state, 'The Hollow Bell cracks and falls silent. The curse is broken.');
    else if (b.boss === 'relic') log(state, 'The Cairn Warden crumbles to scree. The altar is open.', 'good');
  }
  return real;
}

function driveOut(state, m, how) {
  m.hp = 0;
  state.stats.kills[m.kind] = (state.stats.kills[m.kind] || 0) + 1;
  completeQuest(state, `The Grey Matriarch ${how} flees over the ridge. The beast is driven out.`);
}

function completeQuest(state, text) {
  const q = state.pass.quest;
  if (q.done) return;
  q.done = true;
  state.stats.questTurn = state.turn;
  if (state.sim) { state.simQuest = true; return; }
  log(state, text, 'good');
  applyAftermath(state);
}

// ---------------------------------------------------------------- adventurer actions

/** Carries out one action; returns true if it took time (then the world moves). */
export function act(state, action) {
  if (state.phase !== 'play') return false;
  state.hits = [];
  const p = state.player;
  let cost = 0;
  switch (action.type) {
    case 'move': cost = doMove(state, action.dx, action.dy); break;
    case 'shove': cost = doShove(state, action.dx, action.dy); break;
    case 'jab': cost = doJab(state, action.dx, action.dy); break;
    case 'wait': cost = 1; p.sta = Math.min(p.maxSta, p.sta + 1); break;
    case 'brace':
      if (!p.gear.spear) { log(state, 'You need the Ash Spear to brace.'); return false; }
      p.braced = true; cost = 1; log(state, 'You set the spear and brace.');
      break;
    case 'flare': cost = doFlare(state); break;
    case 'throw': cost = doThrow(state, action.x, action.y); break;
    case 'eat':
      if (p.sup.ration < 1) { log(state, 'No rations left.'); return false; }
      p.sup.ration--; p.hp = Math.min(p.maxHp, p.hp + 6); cost = 1; log(state, 'You eat a ration: +6 hp.', 'good');
      break;
  }
  if (!cost) return false;
  for (let k = 0; k < cost && state.phase === 'play'; k++) endTurn(state);
  p.braced = false;
  // Logged last, after the blow that caused it.
  if (state.phase === 'dead') log(state, `You die: ${state.stats.cause}. The run is over.`, 'bad');
  return true;
}

function doMove(state, dx, dy) {
  const p = state.player;
  const region = curRegion(state);
  const nx = p.x + dx, ny = p.y + dy;
  if (!inMap(nx, ny)) return 0;
  const m = monsterAt(region, nx, ny);
  if (m) return attack(state, m, 'hit');
  const t = region.tiles[idx(nx, ny)];
  const info = TERRAIN[t];
  if (t === T.EXIT) return leaveRegion(state, nx, ny);
  if (t === T.CHASM) { log(state, 'The chasm drops away at your feet. You step back.'); return 0; }
  if (t === T.CLIFF) {
    if (!p.gear.rope) { log(state, 'A sheer cliff band. You need a Climbing Rope.', 'warn'); return 0; }
    p.x = nx; p.y = ny; log(state, 'You rope up the cliff band (2 turns).');
    return 2;
  }
  if (t === T.RUBBLE) {
    region.tiles[idx(nx, ny)] = T.FLOOR;
    const c = p.gear.axe ? 1 : 3;
    log(state, `You dig through the rubble (${c} turn${c > 1 ? 's' : ''}).`);
    return c;
  }
  if (t === T.BOULDER) return pushBoulder(state, region, nx, ny, dx, dy);
  if (t === T.WAYSTONE) return readWaystone(state);
  if (t === T.HEARTH) { p.warmth = p.maxWarmth; log(state, 'You warm your hands at the fire. Warmth full.', 'good'); return 1; }
  if (!info.walk) return 0;
  p.x = nx; p.y = ny;
  let cost = info.drag ? 2 : 1;
  if (info.chill) p.warmth = Math.max(0, p.warmth - (p.gear.cloak ? 1 : info.chill));
  if (info.ice && !p.gear.crampons) cost += slidePlayer(state, region, dx, dy);
  pickUp(state, region);
  if (t === T.CAMP && state.pass.quest.done && state.phase === 'play') {
    state.phase = 'won';
    log(state, 'You walk into camp as the mountain falls quiet. The call is answered.', 'good');
  }
  return cost;
}

/** Ash Spear [J]+direction: strike a foe two tiles off in a line, over an open tile, without stepping. */
function doJab(state, dx, dy) {
  const p = state.player;
  const region = curRegion(state);
  if (!p.gear.spear) { log(state, 'You need the Ash Spear to jab.'); return 0; }
  const nx = p.x + dx, ny = p.y + dy;
  const far = inMap(nx + dx, ny + dy) ? monsterAt(region, nx + dx, ny + dy) : null;
  if (!far || far.hidden || monsterAt(region, nx, ny) || !TERRAIN[region.tiles[idx(nx, ny)]].walk) { log(state, 'Nothing in spear reach that way.'); return 0; }
  return attack(state, far, 'jab');
}

function slidePlayer(state, region, dx, dy) {
  const p = state.player;
  let n = 0;
  while (n < 4 && TERRAIN[region.tiles[idx(p.x, p.y)]].ice) {
    const nx = p.x + dx, ny = p.y + dy;
    if (!inMap(nx, ny)) break;
    const t = region.tiles[idx(nx, ny)];
    if (t === T.CHASM) { playerFall(state); break; }
    if (!TERRAIN[t].walk || t === T.EXIT || monsterAt(region, nx, ny)) break;
    p.x = nx; p.y = ny; n++;
  }
  if (n) log(state, `No crampons: you slide ${n} on the black ice.`, 'warn', `slide ${n} on ice`);
  return 0;
}

function playerFall(state) {
  log(state, 'You go over the edge and claw back up the chasm wall.', 'bad');
  hurtPlayer(state, 6, 'fell into a chasm', 0, true);
}

function attack(state, m, how) {
  const p = state.player;
  if (m.hidden) { m.hidden = false; m.awake = true; }
  const before = m.hp;
  const dealt = hurtMonster(state, m, playerAtk(p), how);
  if (m.hp > 0) log(state, `You ${how === 'jab' ? 'jab' : 'hit'} the ${nameOf(m)}: ${before}→${m.hp}.`);
  else if (BESTIARY[m.kind].boss !== 'beast') log(state, `You kill the ${nameOf(m)} (${dealt}).`, 'good');
  return 1;
}

function pushBoulder(state, region, nx, ny, dx, dy) {
  const p = state.player;
  const bx = nx + dx, by = ny + dy;
  if (!inMap(bx, by)) return 0;
  const tb = region.tiles[idx(bx, by)];
  const m = monsterAt(region, bx, by);
  if (m) {
    hurtMonster(state, m, 5, 'boulder');
    log(state, `The boulder crushes into the ${nameOf(m)} (5).`, 'good');
    return 1;
  }
  if (tb === T.CHASM) {
    region.tiles[idx(nx, ny)] = T.FLOOR;
    p.x = nx; p.y = ny;
    log(state, 'The boulder tips into the chasm.');
    return 1;
  }
  if (!TERRAIN[tb].walk || tb === T.EXIT || tb === T.ALTAR || tb === T.CAMP) {
    // Wedged fast: scramble over it instead, slowly, so a rockfall never seals the way.
    region.tiles[idx(nx, ny)] = T.RUBBLE;
    log(state, 'The boulder is wedged; you break it down to rubble (2 turns).');
    return 2;
  }
  region.tiles[idx(bx, by)] = T.BOULDER;
  region.tiles[idx(nx, ny)] = T.FLOOR;
  p.x = nx; p.y = ny;
  return 1;
}

function doShove(state, dx, dy) {
  const p = state.player;
  const region = curRegion(state);
  const m = monsterAt(region, p.x + dx, p.y + dy);
  if (!m) { log(state, 'Nothing there to shove.'); return 0; }
  const b = BESTIARY[m.kind];
  if (b.boss === 'relic' || b.still) { log(state, `The ${b.name} is far too heavy to shove.`); return 0; }
  const c = shoveCost(p);
  if (p.sta < c) { log(state, `Too winded to shove (stamina ${p.sta}/${c}).`, 'warn'); return 0; }
  p.sta -= c;
  state.stats.shoves++;
  pushMonster(state, region, m, dx, dy);
  if (m.hp > 0) m.stun = Math.max(m.stun, 1);
  return 1;
}

/** Shoves a creature one tile; ice slides it on; chasm kills; rock and other bodies hurt. */
export function pushMonster(state, region, m, dx, dy) {
  let steps = 1;
  for (let s = 1; s <= steps && s <= 6; s++) {
    const nx = m.x + dx, ny = m.y + dy;
    const t = inMap(nx, ny) ? region.tiles[idx(nx, ny)] : T.WALL;
    const other = monsterAt(region, nx, ny);
    if (t === T.CHASM) {
      log(state, `The ${nameOf(m)} goes over the edge into the chasm!`, 'good');
      m.x = nx; m.y = ny;
      hurtMonster(state, m, 0, 'fall');
      return;
    }
    if (other) {
      hurtMonster(state, m, 1, 'slam'); hurtMonster(state, other, 1, 'slam');
      other.stun = Math.max(other.stun, 1);
      const same = nameOf(m) === nameOf(other);
      log(state, `The ${nameOf(m)} crashes into ${same ? 'another' : 'the'} ${nameOf(other)}.`, '', `${short(m)} hits ${same ? 'another' : short(other)}`);
      return;
    }
    if (!TERRAIN[t].walk || t === T.EXIT) {
      hurtMonster(state, m, 2, 'slam');
      log(state, `The ${nameOf(m)} slams into the ${TERRAIN[t].name} (2).`, '', `${short(m)} slams rock`);
      return;
    }
    m.x = nx; m.y = ny;
    if (TERRAIN[t].ice) steps++;
    if (t === T.WATER) { m.stun = 2; return; }
  }
}

function doFlare(state) {
  const p = state.player;
  if (!p.gear.lantern) { log(state, 'You have no lantern to flare.'); return 0; }
  if (p.sup.oil < 1) { log(state, 'The lantern has no oil for a flare.', 'warn'); return 0; }
  p.sup.oil--;
  const region = curRegion(state);
  let n = 0;
  for (const m of region.monsters) {
    if (m.hp <= 0 || cheb(m.x, m.y, p.x, p.y) > 4) continue;
    const b = BESTIARY[m.kind];
    m.awake = true; m.hidden = false; n++;
    if (b.boss === 'beast') {
      m.flares++;
      m.fear = 2;
      if (m.flares >= 2) { driveOut(state, m, 'shrieks at the light and'); continue; }
    } else if (b.fears && b.fears.includes('flare')) m.fear = 4;
    else m.stun = Math.max(m.stun, 1);
    m.intent = { kind: m.fear ? 'flee' : 'stunned', tiles: [] };
  }
  log(state, `The lantern flares white: ${n} creature${n === 1 ? '' : 's'} recoil.`, 'good');
  return 1;
}

export function throwTarget(state) {
  const p = state.player;
  const region = curRegion(state);
  let best = null;
  for (const m of region.monsters) {
    if (m.hp <= 0 || m.hidden || !state.vis || !state.vis[idx(m.x, m.y)]) continue;
    const d = cheb(m.x, m.y, p.x, p.y);
    if (d <= 5 && d >= 2 && (!best || d < best.d)) best = { x: m.x, y: m.y, d };
  }
  return best;
}

function doThrow(state, tx, ty) {
  const p = state.player;
  if (p.sup.firepot < 1) { log(state, 'No firepots left.'); return 0; }
  if (tx === undefined) {
    const t = throwTarget(state);
    if (!t) { log(state, 'No target 2-5 tiles away for a firepot.'); return 0; }
    tx = t.x; ty = t.y;
  }
  p.sup.firepot--;
  const region = curRegion(state);
  region.fires = region.fires || [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = tx + dx, y = ty + dy;
    if (inMap(x, y) && TERRAIN[region.tiles[idx(x, y)]].walk && !(x === p.x && y === p.y)) region.fires.push({ x, y, ttl: 3 });
  }
  for (const m of region.monsters) {
    if (m.hp > 0 && Math.abs(m.x - tx) <= 1 && Math.abs(m.y - ty) <= 1) {
      hurtMonster(state, m, 2, 'fire');
      if ((BESTIARY[m.kind].fears || []).includes('fire') && m.hp > 0) { m.fear = 3; m.intent = { kind: 'flee', tiles: [] }; }
    }
  }
  log(state, 'The firepot bursts: the ground burns for 3 turns.', 'good');
  return 1;
}

function readWaystone(state) {
  const q = state.pass.quest;
  const target = state.pass.regions[q.target];
  if (!q.clueFound) {
    q.clueFound = true;
    for (const r of q.rumours) r.status = r.region === q.target ? 'true' : 'false';
    log(state, `The waystone reads: "${q.rumour(target.name)}". The other rumours are false.`, 'clue');
  } else log(state, 'The waystone tells you nothing new.');
  return 1;
}

function pickUp(state, region) {
  const p = state.player;
  for (const it of region.items.filter((i) => i.x === p.x && i.y === p.y)) {
    region.items.splice(region.items.indexOf(it), 1);
    if (it.kind === 'gear') {
      p.gear[it.id] = true;
      log(state, `You take the ${GEAR[it.id].name}: ${GEAR[it.id].use}.`, 'gear');
    } else if (it.kind === 'supply') {
      const n = it.id === 'oil' ? 2 : 1;
      p.sup[it.id] += n;
      log(state, `You take ${n} ${it.id === 'oil' ? 'flasks of lamp oil' : it.id}.`, 'gear');
    } else if (it.kind === 'relic') {
      p.carrying = true;
      completeQuest(state, 'You lift the Sunstone of Vael. Far below, the mountain groans.');
    }
  }
}

// ---------------------------------------------------------------- regions

function leaveRegion(state, nx, ny) {
  const region = curRegion(state);
  const dir = Object.entries(region.exits).find(([, e]) => Math.abs(e.x - nx) + Math.abs(e.y - ny) <= 1)?.[0];
  if (!dir) return 0;
  if (state.sim) { state.simLeft = true; return 0; }
  enterRegion(state, region.exits[dir].to, OPPOSITE[dir]);
  return 1;
}

export function enterRegion(state, regionId, fromDir) {
  const p = state.player;
  const r = state.pass.regions[regionId];
  const e = r.exits[fromDir];
  let spot = stepIn(e, fromDir, 1);
  if (monsterAt(r, spot.x, spot.y)) spot = stepIn(e, fromDir, 2);
  p.region = regionId; p.x = spot.x; p.y = spot.y;
  state.hits = [];
  if (!state.stats.route.length || state.stats.route[state.stats.route.length - 1] !== regionId) state.stats.route.push(regionId);
  if (!r.visited) { r.visited = true; state.stats.regions++; }
  log(state, `Region ${r.number}/9 · ${r.name}${r.hazards.length ? ' · hazard: ' + r.hazards.join(', ') : ''}.`, 'region');
  const q = state.pass.quest;
  const rumour = q.rumours.find((x) => x.region === regionId);
  if (rumour && rumour.status === 'unknown') {
    rumour.status = regionId === q.target ? 'true' : 'false';
    log(state, regionId === q.target ? 'Signs everywhere: the rumour about this place is TRUE.' : 'No sign of it here. That rumour was false.', 'clue');
  }
  if (q.done && r.aftermath && !r.aftermathSeen) {
    r.aftermathSeen = true;
    log(state, `The pass has changed here: ${r.aftermath.join(', ')}.`, 'change');
  }
  for (const m of r.monsters) planIntent(state, m);
  computeFov(state);
}

// ---------------------------------------------------------------- the world's turn

export function endTurn(state) {
  state.turn++;
  const p = state.player;
  const region = curRegion(state);
  const flow = flowField(region, p.x, p.y);
  for (const m of region.monsters) {
    if (m.hp <= 0) continue;
    const d = cheb(m.x, m.y, p.x, p.y);
    if (m.hidden && d <= 2) {
      m.hidden = false; m.awake = true;
      log(state, `A ${nameOf(m)} bursts out of the snow!`, 'bad');
    } else if (!m.awake && !m.hidden && d <= 8 && state.vis && state.vis[idx(m.x, m.y)]) m.awake = true;
  }
  for (const m of region.monsters.slice()) {
    if (m.hp > 0 && state.phase === 'play') monsterTurn(state, region, m, flow);
  }
  region.monsters = region.monsters.filter((m) => m.hp > 0);

  // Fire, cold, stamina.
  if (region.fires && region.fires.length) {
    if (region.fires.some((f) => f.x === p.x && f.y === p.y)) hurtPlayer(state, 2, 'burned in your own fire', 0, true);
    for (const f of region.fires) f.ttl--;
    region.fires = region.fires.filter((f) => f.ttl > 0);
  }
  if (region.hazards.includes('cold') && state.turn % (p.gear.cloak ? 8 : 3) === 0) p.warmth = Math.max(0, p.warmth - 1);
  else if (!region.hazards.includes('cold') && region.tiles[idx(p.x, p.y)] !== T.WATER && state.turn % 3 === 0) p.warmth = Math.min(p.maxWarmth, p.warmth + 1);
  if (nearTile(region, p.x, p.y, T.HEARTH)) p.warmth = Math.min(p.maxWarmth, p.warmth + 3);
  if (p.warmth <= 0 && state.phase === 'play') hurtPlayer(state, 1, 'froze on the mountain', 0, true);
  if (state.turn % 2 === 0) p.sta = Math.min(p.maxSta, p.sta + 1);
  // Catching your breath: 1 hp every 8 quiet turns, never in the middle of a fight.
  if (state.turn % 8 === 0 && p.warmth > 0 && !region.monsters.some((m) => m.awake && m.hp > 0 && cheb(m.x, m.y, p.x, p.y) <= 8)) p.hp = Math.min(p.maxHp, p.hp + 1);

  for (const m of region.monsters) planIntent(state, m);
  if (!state.sim) computeFov(state);
}

function nearTile(region, x, y, t) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inMap(x + dx, y + dy) && region.tiles[idx(x + dx, y + dy)] === t) return true;
  return false;
}

function monsterTurn(state, region, m, flow) {
  const b = BESTIARY[m.kind];
  const p = state.player;
  if ((region.fires || []).some((f) => f.x === m.x && f.y === m.y)) {
    hurtMonster(state, m, 2, 'fire');
    if (m.hp <= 0) return;
  }
  m.tick++;
  if (!m.awake) return;
  if (m.stun > 0) { m.stun--; return; }
  if (b.slow && m.rest) { m.rest = false; return; }
  if (m.cool > 0) { m.cool--; return; }
  const wasNear = cheb(m.x, m.y, p.x, p.y) === 1;
  const it = m.intent || { kind: 'stalk' };
  switch (it.kind) {
    case 'bite':
      if (cheb(m.x, m.y, p.x, p.y) === 1) {
        const n = hurtPlayer(state, it.dmg, `bitten by a ${b.name}`, it.chill);
        log(state, `The ${b.name} bites you (${n}).`, 'bad');
      } else {
        // You stepped away: it gives chase rather than biting air, so backing off is never free.
        const s = chooseStep(state, region, m, flow, false);
        if (s) { m.x = s[0]; m.y = s[1]; }
      }
      break;
    case 'lunge': rush(state, region, m, it.dir, 2, it.dmg, 0); break;
    case 'charge': rush(state, region, m, it.dir, b.charge, it.dmg, it.knock); break;
    case 'throw': {
      const [tx, ty] = it.tiles[0];
      if (p.x === tx && p.y === ty) log(state, `A rock from the ${b.name} hits you (${hurtPlayer(state, it.dmg, `stoned by a ${b.name}`)}).`, 'bad');
      else { state.stats.dodges++; log(state, `A rock from the ${b.name} cracks where you stood.`); }
      m.cool = 1;
      break;
    }
    case 'aim': shoot(state, region, m, it); m.cool = 1; break;
    case 'slam':
      if (cheb(m.x, m.y, p.x, p.y) === 1) log(state, `The Warden's slam hits you (${hurtPlayer(state, it.dmg, 'crushed by the Cairn Warden')}).`, 'bad');
      else { state.stats.dodges++; log(state, 'The Warden slams the ground beside you.'); }
      break;
    case 'toll': if (m.tick % 4 === 0) toll(state, region, m); break;
    case 'flee': {
      const s = chooseStep(state, region, m, flow, true);
      if (s) { m.x = s[0]; m.y = s[1]; }
      break;
    }
    case 'stalk': {
      const moves = b.brain === 'flitter' ? 2 : 1;
      for (let k = 0; k < moves; k++) {
        let s = chooseStep(state, region, m, flow, false);
        if (b.brain === 'flitter' && rand(state.rng) < 0.3) s = chooseStep(state, region, m, flow, true) || s;
        if (s && !(s[0] === p.x && s[1] === p.y)) { m.x = s[0]; m.y = s[1]; }
      }
      break;
    }
  }
  if (m.fear > 0) m.fear--;
  if (b.slow) m.rest = true;
  if (p.braced && m.hp > 0 && !wasNear && cheb(m.x, m.y, p.x, p.y) === 1) {
    p.braced = false;
    hurtMonster(state, m, 4, 'brace');
    log(state, `The ${b.name} runs onto your braced spear (4).`, 'good', 'impaled on spear');
  }
}

/** Lunges and charges: committed straight-line rushes. Chasms swallow, ice carries on. */
function rush(state, region, m, dir, steps, dmg, knock) {
  const p = state.player;
  const b = BESTIARY[m.kind];
  for (let s = 1; s <= steps && s <= 7; s++) {
    const nx = m.x + dir[0], ny = m.y + dir[1];
    if (nx === p.x && ny === p.y) {
      if (p.braced) {
        p.braced = false;
        hurtMonster(state, m, 4, 'brace');
        log(state, `The ${b.name} rushes onto your braced spear (4).`, 'good', 'impaled on spear');
        if (m.hp <= 0) return;
      }
      log(state, `The ${b.name} ${knock ? 'rams' : 'lunges into'} you (${hurtPlayer(state, dmg, `${knock ? 'rammed' : 'mauled'} by a ${b.name}`)}).`, 'bad');
      if (knock) knockPlayer(state, region, dir, knock);
      return;
    }
    const t = inMap(nx, ny) ? region.tiles[idx(nx, ny)] : T.WALL;
    if (t === T.CHASM) {
      m.x = nx; m.y = ny;
      log(state, `The ${b.name} overshoots into the chasm!`, 'good');
      hurtMonster(state, m, 0, 'fall');
      return;
    }
    if (!TERRAIN[t].walk || t === T.EXIT || monsterAt(region, nx, ny)) {
      if (knock) { hurtMonster(state, m, 2, 'slam'); m.stun = 1; log(state, `The ${b.name} rams the ${TERRAIN[t].name} and staggers (2).`, 'good', `${short(m)} rams rock`); }
      break;
    }
    m.x = nx; m.y = ny;
    if (TERRAIN[t].ice && s === steps) steps++;
  }
  state.stats.dodges++;
}

function knockPlayer(state, region, dir, n) {
  const p = state.player;
  for (let s = 0; s < n; s++) {
    const nx = p.x + dir[0], ny = p.y + dir[1];
    const t = inMap(nx, ny) ? region.tiles[idx(nx, ny)] : T.WALL;
    if (t === T.CHASM) { playerFall(state); return; }
    if (!TERRAIN[t].walk || t === T.EXIT || monsterAt(region, nx, ny)) { hurtPlayer(state, 1, 'dashed against rock', 0, true); return; }
    p.x = nx; p.y = ny;
  }
}

function shoot(state, region, m, it) {
  const p = state.player;
  const b = BESTIARY[m.kind];
  for (const [x, y] of it.tiles) {
    if (x === p.x && y === p.y) {
      log(state, `An arrow from the ${b.name} hits you (${hurtPlayer(state, it.dmg, `shot by a ${b.name}`)}).`, 'bad');
      return;
    }
    const o = monsterAt(region, x, y);
    if (o && o !== m) {
      hurtMonster(state, o, it.dmg, 'arrow');
      log(state, `The ${b.name}'s arrow strikes the ${nameOf(o)} instead (${it.dmg}).`, 'good', `arrow hits ${short(o)}`);
      return;
    }
    if (TERRAIN[region.tiles[idx(x, y)]].cover) break;
  }
  state.stats.dodges++;
  log(state, `An arrow whistles past.`);
}

function toll(state, region, m) {
  const p = state.player;
  for (const [dx, dy] of [[0, 2], [2, 0], [-2, 0], [0, -2], [1, 2], [-1, 2]]) {
    const x = m.x + dx, y = m.y + dy;
    if (inMap(x, y) && TERRAIN[region.tiles[idx(x, y)]].walk && !monsterAt(region, x, y) && !(x === p.x && y === p.y)) {
      const w = makeMonster('wraith', x, y);
      w.awake = true;
      region.monsters.push(w);
      break;
    }
  }
  if (cheb(m.x, m.y, p.x, p.y) <= 10) p.warmth = Math.max(0, p.warmth - 2);
  log(state, 'The Hollow Bell tolls. A wraith rises; the cold deepens.', 'bad');
}
