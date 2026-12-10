// Screenshot capture by replayed input. For each scene in tools/shots.json it serves game/,
// opens /?seed=N in headless Chromium, presses Enter to start, presses [A] (one autopilot turn
// of the real game) `auto` times, then any extra keys, and saves a 1280x800 PNG. Nothing is
// staged: the picture is the game's own state after exactly those key presses, so anyone can
// reproduce it by pressing the same keys. The run fails on any page error, console error,
// failed load or request to another host.
// usage: node tools/capture.mjs <outDir>   (PLAYWRIGHT=<module path> and CHROME=<binary> to override)
import http from 'node:http';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', 'game');
const out = process.argv[2] || join(here, '..', 'screenshots');
const scenes = JSON.parse(await readFile(join(here, 'shots.json'), 'utf8'));

const pwPath = process.env.PLAYWRIGHT || join(homedir(), '.makefun/tools/node_modules/playwright/index.mjs');
const { chromium } = await import(existsSync(pwPath) ? pwPath : 'playwright');
async function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = join(homedir(), '.cache/ms-playwright');
  if (!existsSync(cache)) return undefined;
  const shell = (await readdir(cache)).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop();
  const bin = shell && join(cache, shell, 'chrome-headless-shell-linux64/chrome-headless-shell');
  return bin && existsSync(bin) ? bin : undefined;
}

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
const browser = await chromium.launch({ executablePath: await chromePath() });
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
