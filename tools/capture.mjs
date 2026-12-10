// Screenshot capture by replayed input. For each scene in tools/shots.json it serves game/,
// opens /?seed=N in headless Chromium, presses Enter to start, presses [A] (one autopilot turn
// of the real game) `auto` times, then any extra keys, and saves a 1280x800 PNG. Nothing is
// staged: the picture is the game's own state after exactly those key presses, so anyone can
// reproduce it by pressing the same keys. The run fails on any page error, console error,
// failed load or request to another host.
// usage: node tools/capture.mjs <outDir> [chromiumBinary]
// Needs the 'playwright' package where Node resolves it from tools/ (e.g. tools/node_modules,
// not committed) and its Chromium installed (npx playwright install chromium). Nothing here is
// imported or launched from a path taken from the environment.
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', 'game');
const out = process.argv[2] || join(here, '..', 'screenshots');
const scenes = JSON.parse(await readFile(join(here, 'shots.json'), 'utf8'));


const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  try {
    let file = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!file.startsWith(root)) throw new Error('outside');
    if (file.endsWith('/')) file += 'index.html';
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;

await mkdir(out, { recursive: true });
// An optional second argument names the Chromium binary, when Playwright's own build is missing.
const browser = await chromium.launch(process.argv[3] ? { executablePath: process.argv[3] } : {});
let failed = false;
for (const sc of scenes) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('requestfailed', (r) => errors.push(`failed: ${r.url()}`));
  page.on('request', (r) => { if (!r.url().startsWith(`http://127.0.0.1:${port}/`) && !r.url().startsWith('data:')) errors.push(`external: ${r.url()}`); });
  await page.goto(`http://127.0.0.1:${port}/?seed=${sc.seed}`);
  await page.waitForFunction(() => window.__game);
  await page.keyboard.press('Enter');
  for (let i = 0; i < sc.auto; i++) await page.keyboard.press('a');
  for (const k of sc.keys) await page.keyboard.press(k);
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => {
    const s = window.__game.ui.state;
    return { turn: s.turn, phase: s.phase, hp: s.player.hp, regions: s.stats.regions, done: s.pass.quest.done };
  });
  await page.screenshot({ path: join(out, sc.name) });
  console.log(`${sc.name}: seed ${sc.seed}, Enter + ${sc.auto}x[A]${sc.keys.length ? ' + ' + sc.keys.join(' ') : ''} -> turn ${info.turn}, ${info.phase}, hp ${info.hp}, regions ${info.regions}/9, quest done ${info.done}`);
  if (errors.length) { failed = true; console.log(`  ${errors.join('\n  ')}`); }
  await page.close();
}
await browser.close();
server.close();
if (failed) process.exit(1);
