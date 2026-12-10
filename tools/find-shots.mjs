// Shot finder: plays seeds from the start with the autopilot (the same code the [A] key runs)
// and reports moments worth a screenshot, as "seed + number of autopilot turns". Nothing is
// staged: tools/capture.mjs replays exactly those key presses in the browser.
//   cover  - an ordinary fight where the forecast's options differ on hp now, exposure next
//            turn and terrain (chasm, rock, ice, arrows), with gear in play
//   atlas  - six or more regions known and the waystone read
//   return - after the quest, in a changed region, with a hunter threatening the adventurer
//   end    - the run's last turn after the quest was done (won, or died on the way down)
// usage: node tools/find-shots.mjs [firstSeed] [count] [maxSteps]
import { createRun } from '../game/src/state.js';
import { forecast, threats, threatsOn } from '../game/src/forecast.js';
import { autopilotStep } from '../game/src/autopilot.js';
import { curRegion } from '../game/src/rules.js';
import { BESTIARY } from '../game/src/data/bestiary.js';

const [first = 1, count = 60, maxSteps = 2500] = process.argv.slice(2).map(Number);
const best = { cover: null, atlas: null, return: null, end: null };
const covers = []; // the best cover moment of each seed, to compare by eye
const keep = (kind, score, seed, steps, note) => {
  if (kind === 'cover') {
    const mine = covers.find((c) => c.seed === seed);
    if (!mine) covers.push({ score, seed, steps, note });
    else if (score > mine.score) Object.assign(mine, { score, steps, note });
  }
  if (!best[kind] || score > best[kind].score) best[kind] = { score, seed, steps, note };
};
const TERRAIN_WORDS = ['chasm', 'rock', 'ice', 'arrow', 'impaled', 'hits'];

function coverScore(s, opts) {
  const p = s.player;
  const foes = threats(s);
  if (opts.length < 4 || foes.length < 2 || p.hp < 8 || s.pass.quest.done) return 0;
  // An ordinary encounter: not the quest foe, and not in its region (the Bell's wraiths).
  if (foes.some((m) => BESTIARY[m.kind].boss) || s.player.region === s.pass.quest.target) return 0;
  // Near the middle of the region, so the camera is not pinned to an edge.
  if (p.y < 11 || p.y > 19 || p.x < 18 || p.x > 42) return 0;
  // A log that reads as a fight, not the same line over and over.
  const recent = s.log.slice(-6).map((l) => l.text); // the six lines the log panel shows
  if (new Set(recent).size < recent.length) return 0;
  const hp = new Set(opts.map((o) => o.dHp)).size;
  const expo = new Set(opts.map((o) => o.expo)).size;
  const effects = new Set(opts.map((o) => o.parts.join('|'))).size;
  const terrain = opts.filter((o) => o.parts.some((t) => TERRAIN_WORDS.some((w) => t.includes(w)))).length;
  if (terrain === opts.length) return 0; // the same terrain note on every row is no choice
  const gear = opts.some((o) => ['brace', 'jab', 'throw', 'flare'].includes(o.action.type));
  const kinds = new Set(foes.map((m) => m.intent && m.intent.kind)).size;
  if (hp < 3) return 0;
  return hp * 3 + expo * 2 + effects * 3 + terrain * 4 + (gear ? 4 : 0) + kinds * 3 + Math.min(foes.length, 4) * 2 + Object.keys(p.gear).length;
}

for (let seed = first; seed < first + count; seed++) {
  const s = createRun(seed);
  for (let k = 0; k < maxSteps && s.phase === 'play'; k++) {
    const opts = forecast(s);
    const c = coverScore(s, opts);
    if (c) keep('cover', c, seed, k, opts.map((o) => `${o.label}: ${o.dHp} hp, expo ${o.expo} ${o.parts.join(',')}`).join(' | '));
    const r = curRegion(s);
    // The atlas reads best when much of the pass has been seen: score by tiles seen.
    if (k % 10 === 0 && s.stats.regions >= 6 && s.pass.quest.clueFound && !opts.length) {
      const seen = s.pass.regions.reduce((a, g) => a + g.seen.reduce((x, v) => x + (v ? 1 : 0), 0), 0);
      keep('atlas', seen / 100 + (s.pass.quest.done ? 8 : 0), seed, k, `regions ${s.stats.regions}, ${seen} tiles seen, quest done ${s.pass.quest.done}`);
    }
    if (s.pass.quest.done && (r.aftermath || []).length && opts.length) {
      const hunters = threats(s).filter((m) => m.hunter);
      // An active threat: standing still would cost hp this turn, not only RELOAD or STALK.
      const hold = threatsOn(s, s.player.x, s.player.y).reduce((a, t) => a + t.dmg, 0);
      const onMe = hunters.length && hold > 0 && s.player.hp > hold + 3 && !threats(s).some((m) => BESTIARY[m.kind].boss);
      const { x, y } = s.player;
      const centred = x >= 18 && x <= 42 && y >= 9 && y <= 21 ? 10 : 0;
      if (onMe) keep('return', hunters.length * 6 + opts.length + (r.aftermath || []).length * 4 + (p0(s) >= 8 ? 5 : 0) + hold * 2 + centred, seed, k, `${r.name}: ${(r.aftermath || []).join(', ')}; hunters ${hunters.map((m) => m.kind).join(',')}`);
    }
    autopilotStep(s, opts);
    if (s.phase !== 'play' && s.pass.quest.done) keep('end', (s.phase === 'won' ? 50 : 30) + s.stats.regions * 3 + s.stats.changedTiles / 50, seed, k + 1, `${s.phase} turn ${s.turn} ${s.stats.cause || ''}`);
  }
}
function p0(s) { return s.player.hp; }
for (const c of covers.sort((a, b) => b.score - a.score).slice(1, 6)) console.log(`cover?  seed ${c.seed} steps ${c.steps} score ${c.score.toFixed(1)}  ${c.note}`);
for (const [k, v] of Object.entries(best)) console.log(k.padEnd(7), v ? `seed ${v.seed} steps ${v.steps} score ${v.score.toFixed(1)}  ${v.note}` : 'none');
