// Tactics forecast: whenever a creature is near, every legal action (eight steps or attacks,
// shoves, brace, flare, firepot, eat, wait) is played on a clone of the run through the real
// turn engine, and the panel lists the best few with their exact results: hp after, foes hurt
// or thrown into the chasm, stamina spent, and how much damage the new position is exposed to
// next turn. Keys 1-5 (or a click) take an option. The numbers are true because combat has no dice.

import { BESTIARY } from './data/bestiary.js';
import { TERRAIN, T } from './data/terrain.js';
import { act, curRegion, takenFrom, throwTarget } from './rules.js';
import { cloneForSim } from './state.js';
import { cheb, monsterAt } from './ai.js';
import { idx } from './regiongen.js';

export const DIR8 = [
  [0, -1, '↑', 'N'], [1, -1, '↗', 'NE'], [1, 0, '→', 'E'], [1, 1, '↘', 'SE'],
  [0, 1, '↓', 'S'], [-1, 1, '↙', 'SW'], [-1, 0, '←', 'W'], [-1, -1, '↖', 'NW'],
];

/** Creatures that make this a fight: awake, seen, within 7. */
export function threats(state) {
  const p = state.player;
  return curRegion(state).monsters.filter((m) => m.hp > 0 && m.awake && !m.hidden && state.vis && state.vis[idx(m.x, m.y)] && cheb(m.x, m.y, p.x, p.y) <= 7);
}

/** Each shown intent that would land on (x, y) next world turn: [{ who, kind, dmg }]. */
export function threatsOn(state, x, y) {
  const region = curRegion(state);
  const p = state.player;
  const hits = [];
  for (const m of region.monsters) {
    const it = m.intent;
    if (!it || m.hp <= 0 || m.stun > 0) continue;
    let lands = false;
    if (it.kind === 'bite' || it.kind === 'slam') lands = cheb(m.x, m.y, x, y) === 1;
    else if (it.kind === 'lunge' || it.kind === 'charge' || it.kind === 'throw') lands = it.tiles.some(([tx, ty]) => tx === x && ty === y);
    else if (it.kind === 'aim') {
      for (const [tx, ty] of it.tiles) {
        if (tx === x && ty === y) { lands = true; break; }
        if (monsterAt(region, tx, ty)) break;
      }
    }
    if (lands) hits.push({ who: BESTIARY[m.kind].name.split(' ').pop(), kind: it.kind, dmg: takenFrom(p, it.dmg) });
  }
  return hits;
}

/** Damage the adventurer at (x, y) takes next world turn if nothing changes. */
export function exposure(state, x, y) {
  return threatsOn(state, x, y).reduce((s, h) => s + h.dmg, 0);
}

function candidates(state) {
  const p = state.player;
  const region = curRegion(state);
  const list = [];
  for (const [dx, dy, arrow, name] of DIR8) {
    const m = monsterAt(region, p.x + dx, p.y + dy);
    list.push({ action: { type: 'move', dx, dy }, key: arrow, dir: name, target: m });
    if (m && !m.hidden) list.push({ action: { type: 'shove', dx, dy }, key: 'S' + arrow, dir: name, target: m });
    const far = p.gear.spear && !m ? monsterAt(region, p.x + 2 * dx, p.y + 2 * dy) : null;
    if (far && !far.hidden && TERRAIN[region.tiles[idx(p.x + dx, p.y + dy)]].walk) {
      list.push({ action: { type: 'jab', dx, dy }, key: 'J' + arrow, dir: name, target: far, label: `Spear jab ${BESTIARY[far.kind].name.split(' ').pop()} ${name}` });
    }
  }
  list.push({ action: { type: 'wait' }, key: '.', label: 'Hold ground (+1 sta)' });
  if (p.gear.spear) list.push({ action: { type: 'brace' }, key: 'B', label: 'Brace the spear' });
  if (p.gear.lantern && p.sup.oil > 0) list.push({ action: { type: 'flare' }, key: 'F', label: `Flare lantern (oil ${p.sup.oil})` });
  if (p.sup.firepot > 0 && throwTarget(state)) list.push({ action: { type: 'throw' }, key: 'T', label: `Throw firepot (${p.sup.firepot})` });
  if (p.sup.ration > 0 && p.hp < p.maxHp) list.push({ action: { type: 'eat' }, key: 'E', label: 'Eat a ration' });
  return list;
}

export function forecast(state) {
  if (state.phase !== 'play' || !threats(state).length) return [];
  const p = state.player;
  const region = curRegion(state);
  const before = new Map(region.monsters.map((m) => [m.uid, m]));
  const out = [];
  for (const c of candidates(state)) {
    const sim = cloneForSim(state);
    const ok = act(sim, c.action);
    if (!ok && !sim.simLeft) continue;
    const sp = sim.player;
    const sr = curRegion(sim);
    const after = new Map(sr.monsters.map((m) => [m.uid, m]));
    const parts = [];
    let kills = 0, foeDmg = 0;
    let falls = sim.stats.falls - state.stats.falls;
    for (const [uid, m] of before) {
      const n = after.get(uid);
      const name = BESTIARY[m.kind].name.split(' ').pop();
      if (!n || n.hp <= 0) {
        kills++;
        foeDmg += m.hp;
        parts.push(falls-- > 0 ? `${name} into chasm` : `${name} dies`);
      } else if (n.hp < m.hp) { foeDmg += m.hp - n.hp; parts.push(`${name} ${m.hp}→${n.hp}`); }
      else if (n.stun > 0 && m.stun === 0) parts.push(`${name} staggered`);
      else if (n.fear > 0 && !m.fear) parts.push(`${name} flees`);
    }
    const dHp = sp.hp - p.hp;
    const expo = sim.phase === 'play' && !sim.simLeft ? exposure(sim, sp.x, sp.y) : 0;
    const slid = c.action.type === 'move' && !c.target && Math.abs(sp.x - p.x) + Math.abs(sp.y - p.y) > 2;
    let label = c.label;
    if (!label) {
      const tname = c.target ? BESTIARY[c.target.kind].name.split(' ').pop() : '';
      if (c.action.type === 'shove') label = `Shove ${tname} ${c.dir}`;
      else if (c.target) label = `Attack ${tname}`;
      else if (sp.x === p.x && sp.y === p.y && !sim.simLeft) label = `Work ${c.dir}`;
      else {
        const t = TERRAIN[sr.tiles[idx(sp.x, sp.y)]];
        const near = threats(state).reduce((a, m) => Math.min(a, cheb(m.x, m.y, sp.x, sp.y)), 99);
        const was = threats(state).reduce((a, m) => Math.min(a, cheb(m.x, m.y, p.x, p.y)), 99);
        label = `${near > was ? 'Retreat' : 'Step'} ${c.dir}${t.drag ? ' (snow)' : t.cover ? ' (cover)' : t.ice ? ' (ice)' : sr.tiles[idx(sp.x, sp.y)] === T.BRIDGE ? ' (bridge)' : ''}`;
      }
    }
    for (const n of sim.notes) if (!parts.includes(n)) parts.unshift(n);
    if (slid && !sim.notes.some((n) => n.startsWith('slide'))) parts.push('slides on ice');
    if (sim.simLeft) parts.push('leave region');
    if (sim.simQuest) parts.push('QUEST DONE');
    const staCost = p.sta - sp.sta;
    let score = dHp * 3 - expo * 2 + kills * 9 + foeDmg * 1.3 - Math.max(0, staCost) * 0.4;
    if (sim.phase === 'dead') score -= 1000;
    if (sim.simQuest) score += 60;
    if (sim.simLeft) score += 1 - (p.hp < 8 ? 0 : 4);
    if (c.action.type === 'eat') score += Math.min(6, p.maxHp - p.hp) * (p.hp < 9 ? 2.5 : 0.6);
    out.push({ ...c, label, parts, hpAfter: sp.hp, dHp, expo, staCost, kills, score, dead: sim.phase === 'dead' });
  }
  out.sort((a, b) => b.score - a.score);
  // One row per distinct outcome: two steps that end with the same hp, exposure, stamina and
  // effects are the same choice, so only the better-scored one is listed.
  const outcome = (o) => [o.dHp, o.expo, o.staCost, [...o.parts].sort().join('|')].join('/');
  const distinct = [];
  const seen = new Set();
  for (const o of out) {
    const k = outcome(o);
    if (seen.has(k) || distinct.some((d) => d.label === o.label)) continue;
    seen.add(k);
    distinct.push(o);
  }
  const top = distinct.slice(0, 5);
  // Keep the best gear play (brace, flare, firepot, jab) and the plain "attack" line in view, so
  // the panel shows what the gear offers and what the clever option beats. They displace the
  // lowest-scored rows; the list stays in score order.
  const pin = (o) => {
    if (!o) return;
    if (top.includes(o)) { o.pinned = true; return; }
    if (top.length < 5) top.push(o);
    else {
      const drop = top.map((t, i) => [t, i]).reverse().find(([t]) => !t.pinned);
      if (drop) top[drop[1]] = o;
    }
    o.pinned = true;
  };
  pin(distinct.find((o) => ['brace', 'flare', 'throw', 'jab'].includes(o.action.type)));
  pin(distinct.find((o) => o.label.startsWith('Attack')));
  top.sort((a, b) => b.score - a.score);
  top.all = out;
  return top;
}

export function dirName(dx, dy) {
  return DIR8.find(([x, y]) => x === dx && y === dy)?.[3] ?? '';
}

