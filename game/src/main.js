// Boot and control: owns the canvas, the current screen (title, play, atlas, help, outcome)
// and the run; turns commands into actions through the turn engine and redraws after each.
// ?seed=N fixes the mountain; ?shot=NAME stages a screenshot scene (shots.js) and sets
// window.__shotReady when it has painted.

import { createRun } from './state.js';
import { generatePass } from './passgen.js';
import { act, curRegion } from './rules.js';
import { forecast } from './forecast.js';
import { createInput } from './input.js';
import { LAYOUT, drawMap, camera } from './render.js';
import { drawTopBar, drawPanel, drawLog, drawFooter } from './hud.js';
import { drawTitle, drawAtlas, drawHelp, drawOutcome } from './screens.js';
import { stageShot } from './shots.js';
import { autopilotStep } from './autopilot.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
let seed = Number.isInteger(seedParam) ? seedParam >>> 0 : (Math.random() * 1e6) | 0;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const view = { scale: 1, ox: 0, oy: 0 };
const ui = { screen: 'title', state: null, options: [], overlay: null, questTitle: '' };

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  view.scale = Math.min(window.innerWidth / LAYOUT.width, window.innerHeight / LAYOUT.height);
  view.ox = (window.innerWidth - LAYOUT.width * view.scale) / 2;
  view.oy = (window.innerHeight - LAYOUT.height * view.scale) / 2;
  ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.ox, dpr * view.oy);
  draw();
}

function draw() {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05070b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  if (ui.screen === 'title' || !ui.state) {
    drawTitle(ctx, seed, ui.questTitle);
    if (ui.overlay === 'help') drawHelp(ctx);
    return;
  }
  const s = ui.state;
  ctx.fillStyle = '#080b12';
  ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.height);
  drawTopBar(ctx, s);
  drawMap(ctx, s, ui.options);
  drawPanel(ctx, s, ui.options);
  drawLog(ctx, s);
  drawFooter(ctx);
  if (ui.overlay === 'atlas') drawAtlas(ctx, s);
  if (s.phase !== 'play') drawOutcome(ctx, s);
  if (ui.overlay === 'help') drawHelp(ctx);
  const last = s.log[s.log.length - 1];
  if (status && last) status.textContent = last.text;
}

function refresh() {
  ui.options = ui.state && ui.state.phase === 'play' ? forecast(ui.state) : [];
  draw();
}

function begin(newSeed) {
  seed = newSeed;
  ui.state = createRun(seed);
  ui.screen = 'play';
  ui.overlay = null;
  refresh();
}

function titleFor(s) {
  seed = s;
  ui.questTitle = generatePass(seed).quest.title;
}

function onCommand(cmd) {
  if (cmd.type === 'help') { ui.overlay = ui.overlay === 'help' ? null : 'help'; return draw(); }
  if (cmd.type === 'close') { ui.overlay = null; return draw(); }
  if (ui.screen === 'title') {
    if (cmd.type === 'start') begin(seed);
    else if (cmd.type === 'newseed') { titleFor((Math.random() * 1e6) | 0); draw(); }
    return;
  }
  const s = ui.state;
  if (cmd.type === 'restart') return begin(seed);
  if (cmd.type === 'newseed') return begin((Math.random() * 1e6) | 0);
  if (s.phase !== 'play') return;
  if (cmd.type === 'atlas') { ui.overlay = ui.overlay === 'atlas' ? null : 'atlas'; return draw(); }
  if (cmd.type === 'hint') { s.log.push({ turn: s.turn, text: cmd.text, tone: 'warn' }); return draw(); }
  if (cmd.type === 'auto') { autopilotStep(s, ui.options); return refresh(); }
  ui.overlay = null;
  if (cmd.type === 'option') {
    const o = ui.options[cmd.n];
    if (o) act(s, o.action);
    return refresh();
  }
  if (cmd.type === 'click') return onClick(cmd.x, cmd.y);
  act(s, cmd);
  refresh();
}

function onClick(x, y) {
  const s = ui.state;
  const { panelX, mapX, mapY, cw, ch } = LAYOUT;
  if (x >= panelX && y >= 524) {
    const n = Math.floor((y - 524) / 47);
    if (ui.options[n]) act(s, ui.options[n].action);
    return refresh();
  }
  const cam = camera(s);
  const tx = cam.x + Math.floor((x - mapX) / cw), ty = cam.y + Math.floor((y - mapY) / ch);
  if (x >= mapX && y >= mapY && x < mapX + LAYOUT.cols * cw && y < mapY + LAYOUT.rows * ch) {
    const dx = Math.sign(tx - s.player.x), dy = Math.sign(ty - s.player.y);
    if (dx || dy) act(s, { type: 'move', dx, dy });
  }
  refresh();
}

const input = createInput(onCommand);
input.attachCanvas(canvas, (x, y) => [(x - view.ox) / view.scale, (y - view.oy) / view.scale]);
window.addEventListener('resize', resize);

const shot = params.get('shot');
if (shot) {
  const staged = stageShot(shot, seed);
  ui.state = staged.state;
  ui.screen = staged.screen || 'play';
  ui.overlay = staged.overlay || null;
  ui.questTitle = staged.state ? staged.state.pass.quest.title : '';
  resize();
  refresh();
  requestAnimationFrame(() => { refresh(); window.__shotReady = true; });
} else {
  titleFor(seed);
  resize();
}
window.__game = { ui, act, curRegion, begin, refresh };
