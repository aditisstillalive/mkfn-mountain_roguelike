// When the Mountain Calls — an original ASCII roguelike for desktop browsers (make.fun entry).
//
// The game (game/, plain ES modules, no build step, no network) generates a seeded mountain
// pass of nine connected regions on a 3x3 grid and puts one @ adventurer in it on keyboard
// turns. Each seed sets one quest (recover the Sunstone relic, break the Hollow Bell's curse or
// drive out the Grey Matriarch) with three rumours, one true, and a waystone bearing the true
// clue. Gear found in the pass gates the hazards (crampons for black ice, lantern for the dark
// mine, fur cloak for cold, rope for cliff bands). Every creature shows its next move as
// threat tiles, combat is exact (no dice), and a tactics forecast replays every legal option
// one turn ahead on a clone of the run so each ordinary fight is a readable choice. When the
// quest is done the mountain answers: avalanches, thaw, rockfall and hunters change the way
// back. Death ends the run with an outcome report.
//
// This program hands the entry in: it copies game/ and screenshots/ to /output (or
// $MAKEFUN_OUTPUT_DIR), checks the screenshots against the gate's rules, and writes
// /output/dossier.json with make.fun's buildDossier, unchanged.
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The gate's caps (only text_max_bytes shapes the dossier; the rest refuse what the gate would). */
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Width and height of a PNG (IHDR) or baseline/progressive JPEG (SOFn), or null. */
function imageSize(bytes: Buffer): [number, number] | null {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    const len = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

/** The gate's screenshot rules, checked before buildDossier so a bad shot is named plainly. */
function checkShots(dir: string): string[] {
  const problems: string[] = [];
  const names = readdirSync(dir).filter((n) => !n.startsWith('.')).sort();
  if (names.length < 3 || names.length > 4) problems.push(`screenshots/ holds ${names.length} images; the gate wants 3 or 4`);
  for (const name of names) {
    const bytes = readFileSync(join(dir, name));
    const size = imageSize(bytes);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push(`${name}: name must be letters, digits and . _ -`);
    if (bytes.length > 262144) problems.push(`${name}: ${bytes.length} bytes, over 256 KiB`);
    if (!size) problems.push(`${name}: not a PNG or JPEG`);
    else if (Math.max(...size) > 1280 || Math.min(...size) < 480) problems.push(`${name}: ${size[0]}x${size[1]}, long side must be <= 1280 and short side >= 480`);
  }
  return problems;
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

const problems = checkShots(join(out, 'screenshots'));
if (problems.length) {
  console.error(`main.ts: screenshots refused:\n  ${problems.join('\n  ')}`);
  process.exitCode = 1;
} else {
  try {
    const dossier = buildDossier(out, CAPS);
    writeFileSync(join(out, 'dossier.json'), dossier);
    const src = readdirSync(join(out, 'game', 'src'), { recursive: true }).length;
    console.log(`main.ts: dossier.json ${dossier.length} bytes; game/src holds ${src} entries; ${statSync(join(out, 'game', 'index.html')).size} byte index.html`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: no dossier.json written: ${err.message}${err.limit ? ` (cap: ${err.limit})` : ''}`);
    process.exitCode = 1;
  }
}
