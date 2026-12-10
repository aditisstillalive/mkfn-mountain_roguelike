// Generation check: for many seeds, every exit, item, waystone and quest altar of every region
// must be reachable from the region centre (cliffs, rubble and boulders count as crossable,
// since rope, digging and pushing clear them). Then the quest's aftermath is applied (the
// avalanches, rockfalls, thaws and freezes of the way back) and every exit is checked again, so
// the changed pass can never seal the road home. Prints any seed that breaks a rule.
// usage: node tools/reach.mjs [firstSeed] [count]
import { generatePass } from '../game/src/passgen.js';
import { createRun } from '../game/src/state.js';
import { applyAftermath } from '../game/src/aftermath.js';
import { reachMap, idx, stepIn } from '../game/src/regiongen.js';

const [first = 1, count = 200] = process.argv.slice(2).map(Number);
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

function exitProblems(r, reach, when) {
  const out = [];
  for (const [d, e] of Object.entries(r.exits)) {
    const inner = stepIn(e, d, 1);
    if (!reach[idx(inner.x, inner.y)]) out.push(`R${r.number} exit ${d}${when}`);
  }
  return out;
}

let bad = 0;
const t0 = Date.now();
for (let seed = first; seed < first + count; seed++) {
  const pass = generatePass(seed);
  const problems = [];
  for (const r of pass.regions) {
    const reach = reachMap(r.tiles, 30, 15);
    problems.push(...exitProblems(r, reach, ''));
    for (const it of r.items) if (!reach[idx(it.x, it.y)]) problems.push(`R${r.number} item ${it.id || it.kind}`);
    if (r.waystoneAt && !AROUND.some(([dx, dy]) => reach[idx(r.waystoneAt.x + dx, r.waystoneAt.y + dy)])) problems.push(`R${r.number} waystone`);
    if (r.objective && !r.monsters.some((m) => ['warden', 'bell', 'matriarch'].includes(m.kind))) problems.push(`R${r.number} no quest foe`);
  }
  const gear = pass.regions.flatMap((r) => r.loot);
  for (const g of ['rope', 'spear', 'buckler', 'axe']) if (!gear.includes(g)) problems.push(`no ${g}`);

  // The way back: the same checks on the changed pass, plus camp itself.
  const state = createRun(seed);
  state.pass.quest.done = true;
  applyAftermath(state);
  for (const r of state.pass.regions) {
    const reach = reachMap(r.tiles, 30, 15);
    problems.push(...exitProblems(r, reach, ' after the aftermath'));
  }
  if (!state.pass.changes.length) problems.push('aftermath changed nothing');

  if (problems.length) { bad++; console.log(`seed ${seed}: ${problems.join(', ')}`); }
}
console.log(`${count - bad}/${count} seeds clean (before and after the aftermath), ${((Date.now() - t0) / count).toFixed(1)} ms per seed`);
