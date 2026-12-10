// Soak test: plays many seeds with the autopilot through the real engine (no browser) and
// reports how each run ended, so generation or rule bugs show up as errors or stuck runs.
// usage: node tools/soak.mjs [firstSeed] [count] [maxTurns]
import { createRun } from '../game/src/state.js';
import { forecast } from '../game/src/forecast.js';
import { autopilotStep } from '../game/src/autopilot.js';

const [first = 1, count = 20, maxTurns = 3000] = process.argv.slice(2).map(Number);
const tally = { won: 0, dead: 0, stuck: 0, error: 0 };
for (let seed = first; seed < first + count; seed++) {
  try {
    const s = createRun(seed);
    let steps = 0;
    while (s.phase === 'play' && s.turn < maxTurns && steps < maxTurns * 2) {
      autopilotStep(s, forecast(s));
      steps++;
    }
    const outcome = s.phase === 'play' ? 'stuck' : s.phase;
    tally[outcome === 'won' ? 'won' : outcome === 'dead' ? 'dead' : 'stuck']++;
    const r = s.pass.regions[s.player.region];
    console.log(`seed ${seed}: ${outcome.padEnd(5)} turn ${String(s.turn).padStart(4)} quest ${s.pass.quest.kind.padEnd(5)} done=${s.pass.quest.done} regions ${s.stats.regions}/9 at R${r.number} ${r.name} hp ${s.player.hp} ${s.stats.cause}`);
  } catch (e) {
    tally.error++;
    console.log(`seed ${seed}: ERROR ${e.stack.split('\n').slice(0, 3).join(' | ')}`);
  }
}
console.log(tally);
