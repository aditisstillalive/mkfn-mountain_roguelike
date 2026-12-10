// HUD: everything around the map. A top bar (seed, region n/9, turn, quest), the right panel
// (vitals, the quest with its three rumours and the true clue, gear with what each piece does
// now, the 3x3 pass with its links, gates and changes, and the TACTICS forecast), the message
// log, and the credits line. Panels are drawn as text boxes so they read when shrunk.

import { LAYOUT, FONT, text, glyph } from './render.js';
import { GEAR } from './data/gear.js';
import { HAZARD_GEAR } from './data/biomes.js';
import { curRegion, playerAtk, playerDef, shoveCost } from './rules.js';
import { threatsOn } from './forecast.js';

export const CREDITS = 'Credits: art is ASCII text drawn by the game itself (DejaVu Sans Mono / system mono). No asset packs used. Original game & code.';
const TONE = { bad: '#ff7a7a', good: '#8cff9c', warn: '#ffc46b', clue: '#ffe27a', gear: '#9fe4ff', region: '#c9b8ff', change: '#ff8ae0' };

function box(ctx, x, y, w, h, title, accent = '#6a7aa0') {
  ctx.fillStyle = '#0c1018';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.font = `bold 12px ${FONT}`;
  const tw = ctx.measureText(title).width + 10;
  ctx.fillStyle = '#0c1018';
  ctx.fillRect(x + 8, y - 6, tw, 12);
  text(ctx, title, x + 13, y, accent, 12, 'bold');
}

function bar(ctx, x, y, w, v, max, color, label) {
  ctx.fillStyle = '#1b2230';
  ctx.fillRect(x, y, w, 12);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, (w * v) / max), 12);
  text(ctx, `${label} ${v}/${max}`, x + 4, y + 6.5, '#fff', 11, 'bold');
}

export function drawTopBar(ctx, state) {
  const r = curRegion(state);
  const q = state.pass.quest;
  ctx.fillStyle = '#101624';
  ctx.fillRect(0, 0, LAYOUT.width, 34);
  text(ctx, 'WHEN THE MOUNTAIN CALLS', 10, 17, '#ffd36b', 16, 'bold');
  const parts = [`SEED ${state.seed}`, `REGION ${r.number}/9 ${r.name.toUpperCase()}`, `TURN ${state.turn}`, `QUEST: ${q.short}`];
  text(ctx, parts.join('  ·  '), 262, 17, '#dfe6f5', 14, 'bold');
  if (q.done && state.phase === 'play') {
    ctx.fillStyle = '#5a1450';
    ctx.fillRect(1100, 5, 172, 24);
    text(ctx, 'RETURN JOURNEY', 1186, 17, '#ffb0f0', 13, 'bold', 'center');
  }
}

export function drawPanel(ctx, state, options) {
  const x = LAYOUT.panelX, w = LAYOUT.width - x - 8;
  const p = state.player;
  const q = state.pass.quest;
  const regions = state.pass.regions;

  // Vitals.
  box(ctx, x, 44, w, 62, 'ADVENTURER @');
  bar(ctx, x + 10, 54, 160, p.hp, p.maxHp, p.hp > 8 ? '#2f9e44' : '#c0392b', 'HP');
  bar(ctx, x + 180, 54, 160, p.warmth, p.maxWarmth, p.warmth > 3 ? '#2f7fd0' : '#8040d0', 'WARMTH');
  bar(ctx, x + 350, 54, 164, p.sta, p.maxSta, '#c08a20', 'STAMINA');
  text(ctx, `ATK ${playerAtk(p)}  DEF ${playerDef(p)}  shove ${shoveCost(p)} sta  ·  rations ${p.sup.ration}  firepots ${p.sup.firepot}  oil ${p.sup.oil}`, x + 10, 80, '#c8d0e0', 12);
  text(ctx, p.braced ? 'BRACED: 4 dmg to the next foe that steps in' : p.carrying ? 'Carrying the Sunstone of Vael $' : `Damage is exact: hit = ATK - DEF (min 1). No dice.`, x + 10, 96, p.braced ? '#8cff9c' : '#8a94a8', 12);

  // Quest.
  box(ctx, x, 118, w, 104, `QUEST · ${q.title.toUpperCase()}`, '#ffd36b');
  const target = regions[q.target];
  text(ctx, q.done ? (state.phase === 'won' ? 'DONE: returned to camp.' : 'DONE: now walk back down to camp (<) alive.') : `Goal: ${q.goal}`, x + 10, 134, q.done ? '#8cff9c' : '#e6dcc0', 12);
  q.rumours.forEach((ru, k) => {
    const r = regions[ru.region];
    const mark = ru.status === 'true' ? '✓ TRUE ' : ru.status === 'false' ? '✗ false' : '? rumour';
    const col = ru.status === 'true' ? '#8cff9c' : ru.status === 'false' ? '#7a7f8a' : '#e6dcc0';
    text(ctx, `${mark}  "${q.rumour(r.name)}" (R${r.number})`, x + 10, 152 + k * 16, col, 12, ru.status === 'true' ? 'bold' : 'normal');
  });
  text(ctx, q.clueFound ? `Clue (waystone): ${target.name}, R${target.number}. ${q.fearLine}.` : `True clue: read the waystone ? in ${regions.find((r) => r.waystone).name} (R${regions.find((r) => r.waystone).number}).`, x + 10, 204, '#ffe27a', 11);

  // Gear: what is carried, and what a hazard here or next door calls for; the rest is one line.
  const here = curRegion(state);
  const near = new Set([here.id, ...Object.values(here.exits).map((e) => e.to)]);
  const hazardOf = (id) => Object.entries(HAZARD_GEAR).find(([, gid]) => gid === id)?.[0];
  const hazardRegions = (hz) => regions.filter((r) => (hz === 'cliff' ? Object.values(r.exits).some((e) => e.cliff) : r.hazards.includes(hz)));
  const rows = [];
  const later = [];
  for (const [id, g] of Object.entries(GEAR)) {
    const hz = hazardOf(id);
    const has = !!p.gear[id];
    const wanted = hz && hazardRegions(hz).filter((r) => near.has(r.id));
    if (has) rows.push([g, g.use, true]);
    else if (wanted && wanted.length) rows.push([g, `NEEDED: ${hz} in ${wanted.map((r) => 'R' + r.number).join(' ')}`, false]);
    else later.push(g.name);
  }
  const gearH = 14 + (rows.length + (later.length ? 1 : 0)) * 17;
  box(ctx, x, 234, w, gearH, `GEAR · ${Object.keys(p.gear).length}/7 carried · what it opens`, '#9fe4ff');
  rows.forEach(([g, note, has], k) => {
    const yy = 250 + k * 17;
    glyph(ctx, g.ch, x + 16, yy, has ? g.fg : '#5a4040', 14);
    text(ctx, g.name.padEnd(13), x + 28, yy, has ? '#e8f0ff' : '#c07a7a', 12, 'bold');
    text(ctx, note, x + 132, yy, has ? '#a8d8ff' : '#ff9a7a', 11, has ? 'normal' : 'bold');
  });
  if (later.length) text(ctx, `not found yet: ${later.join(', ')}`, x + 12, 250 + rows.length * 17, '#5a6272', 11);

  // The pass, 3x3, then the tactics box takes all the height that is left.
  const passY = 234 + gearH + 12;
  drawPassMini(ctx, state, x, passY, w, 120);
  const tacY = passY + 132;
  drawTactics(ctx, state, options, x, tacY, w, 776 - tacY);
}

/** Where the tactics rows sit on screen, so a click can find the option under it. */
export const TACTICS_ROWS = { y: 0, rowH: 1 };

function drawPassMini(ctx, state, x, y, w, h) {
  box(ctx, x, y, w, h, 'THE PASS · 9 REGIONS', '#c9b8ff');
  const regions = state.pass.regions;
  const q = state.pass.quest;
  const cellW = 112, cellH = 30, gapX = 26, gapY = 7;
  const ox = x + 12, oy = y + 10;
  const pos = (r) => [ox + r.gx * (cellW + gapX), oy + r.gy * (cellH + gapY)];
  ctx.lineWidth = 2;
  for (const e of state.pass.edges) {
    const a = regions[e.a], b = regions[e.b];
    const [ax, ay] = pos(a), [bx, by] = pos(b);
    const cliff = Object.values(a.links).some((l) => l.to === b.id && l.cliff);
    ctx.strokeStyle = cliff ? '#e0a050' : e.loop ? '#556080' : '#8a96b8';
    ctx.setLineDash(e.loop ? [3, 3] : []);
    ctx.beginPath();
    ctx.moveTo(ax + cellW / 2, ay + cellH / 2);
    ctx.lineTo(bx + cellW / 2, by + cellH / 2);
    ctx.stroke();
    if (cliff) text(ctx, '^', (ax + bx) / 2 + cellW / 2, (ay + by) / 2 + cellH / 2, '#ffb060', 13, 'bold', 'center');
  }
  ctx.setLineDash([]);
  for (const r of regions) {
    const [rx, ry] = pos(r);
    const here = r.id === state.player.region;
    const changed = r.aftermath && r.aftermath.length;
    ctx.fillStyle = here ? '#2a3a60' : r.visited ? '#182032' : '#0f121a';
    ctx.fillRect(rx, ry, cellW, cellH);
    ctx.strokeStyle = here ? '#ffffff' : changed ? '#ff70d0' : r.id === q.target && q.clueFound ? '#ffd36b' : '#38425a';
    ctx.lineWidth = here ? 2 : 1;
    ctx.strokeRect(rx + 0.5, ry + 0.5, cellW - 1, cellH - 1);
    text(ctx, `${r.number} ${r.name.length > 12 ? r.name.slice(0, 12) : r.name}`, rx + 4, ry + 9, r.visited ? '#e6e6f0' : '#7a8298', 11, 'bold');
    const tags = [r.hazards.join('+') || (r.biome === 'trailhead' ? 'camp <' : 'clear'), r.waystone ? '?' : '', r.id === q.target && q.clueFound ? 'QUEST' : '', changed ? 'CHANGED' : ''].filter(Boolean).join(' ');
    text(ctx, tags, rx + 4, ry + 22, changed ? '#ff8ae0' : r.id === q.target && q.clueFound ? '#ffd36b' : '#8a94a8', 10);
  }
}

function drawTactics(ctx, state, options, x, y, w, h) {
  box(ctx, x, y, w, h, 'TACTICS · every option played 1 turn ahead', '#60ff90');
  if (!options.length) return drawJourney(ctx, state, x, y, w);
  const p = state.player;
  // The stakes: what standing still costs, and who deals it.
  const here = threatsOn(state, p.x, p.y);
  const hold = here.reduce((s, t) => s + t.dmg, 0);
  const why = here.map((t) => `${t.who} ${t.dmg}`).join(' + ');
  const line = `Stand still: take ${hold}${why ? ` (${why})` : ''} · option 1: take ${Math.max(0, p.hp - options[0].hpAfter)}`;
  text(ctx, line.length > 70 ? `Stand still: take ${hold} · option 1: take ${Math.max(0, p.hp - options[0].hpAfter)}` : line, x + 12, y + 17, '#ffe27a', 12, 'bold');
  const rowH = Math.min(56, Math.floor((h - 36) / 5));
  TACTICS_ROWS.y = y + 34 - 10;
  TACTICS_ROWS.rowH = rowH;
  options.forEach((o, n) => {
    const yy = y + 44 + n * rowH;
    const best = n === 0;
    ctx.fillStyle = best ? '#123020' : '#121822';
    ctx.fillRect(x + 6, yy - 10, w - 12, rowH - 5);
    text(ctx, `${n + 1}`, x + 18, yy + 2, best ? '#60ff90' : '#9ad0ff', 18, 'bold', 'center');
    text(ctx, `[${o.key}] ${o.label}`, x + 34, yy, '#ffffff', 13, 'bold');
    const hpCol = o.dead ? '#ff4040' : o.dHp < 0 ? '#ff9a7a' : '#8cff9c';
    const tag = o.dead ? 'DEATH' : best ? 'BEST' : o.expo > 0 && o.dHp < 0 ? 'RISKY' : '';
    if (tag) text(ctx, tag, x + w - 14, yy, o.dead ? '#ff4040' : best ? '#60ff90' : '#ffc46b', 12, 'bold', 'right');
    const outcome = [
      `you ${p.hp}→${o.hpAfter}`,
      ...o.parts,
      o.staCost > 0 ? `sta -${o.staCost}` : '',
      `next turn ${o.expo ? 'exposed ' + o.expo : 'safe'}`,
    ].filter(Boolean);
    // Wrap onto a second line rather than run off the panel.
    const lines = [''];
    for (const part of outcome) {
      const cur = lines[lines.length - 1];
      if (cur && (cur + ' · ' + part).length > 62 && lines.length < 2 && rowH >= 50) lines.push(part);
      else lines[lines.length - 1] = cur ? `${cur} · ${part}` : part;
    }
    lines.forEach((l, k) => text(ctx, l.length > 66 ? l.slice(0, 65) + '…' : l, x + 34, yy + 16 + k * 15, hpCol, 12));
  });
}

/** With no foe in reach the tactics box becomes the journey card: the next objective and the run so far. */
function drawJourney(ctx, state, x, y, w) {
  const r = curRegion(state);
  const q = state.pass.quest;
  const s = state.stats;
  const p = state.player;
  const regions = state.pass.regions;
  const target = regions[q.target];
  const stone = regions.find((g) => g.waystone);
  const awake = r.monsters.filter((m) => m.awake && m.hp > 0).length;
  const next = q.done
    ? `walk down to camp in R1: the way back has changed`
    : q.clueFound ? `climb to ${target.name} (R${target.number}): ${q.fearLine}`
      : `read the waystone in ${stone.name} (R${stone.number}) or test a rumour`;
  const ahead = regions.filter((g) => !g.visited && g.hazards.length).map((g) => `R${g.number} ${g.hazards.join('+')}`).join(', ') || 'none';
  const lines = [
    ['NEXT', next, '#ffe27a'],
    ['HERE', `${awake} awake foe${awake === 1 ? '' : 's'} in ${r.name}; none in reach. Red tiles show their next move.`, '#c8d0e0'],
    ['RUN', `turn ${state.turn} · regions ${s.regions}/9 · slain ${Object.values(s.kills).reduce((a, b) => a + b, 0)} · chasm falls ${s.falls} · dodged ${s.dodges}`, '#c8d0e0'],
    ['GEAR', `${Object.keys(p.gear).length}/7 found · unexplored hazards: ${ahead}`, '#9fe4ff'],
    ['KEYS', 'arrows move · S+dir shove · Shift+J+dir spear jab · 1-5 take an option · A autopilot · M atlas', '#8a94a8'],
  ];
  lines.forEach(([k, v, col], i) => {
    const yy = y + 22 + i * 44;
    ctx.fillStyle = '#121822';
    ctx.fillRect(x + 6, yy - 12, w - 12, 38);
    text(ctx, k, x + 14, yy, '#60ff90', 12, 'bold');
    const words = v.split(' ');
    let line = '', row = 0;
    for (const word of words) {
      if ((line + ' ' + word).length > 62 && row === 0) { text(ctx, line, x + 64, yy, col, 12); line = word; row = 1; }
      else line = line ? `${line} ${word}` : word;
    }
    text(ctx, line, x + 64, yy + row * 16, col, 12);
  });
}

export function drawLog(ctx, state) {
  const y0 = LAYOUT.logY;
  ctx.fillStyle = '#0a0d14';
  ctx.fillRect(4, y0, LAYOUT.panelX - 12, 128);
  const lines = state.log.slice(-6);
  lines.forEach((l, k) => {
    text(ctx, `${String(l.turn).padStart(4)}  ${l.text}`.slice(0, 92), 10, y0 + 12 + k * 21, TONE[l.tone] || '#b8c0d0', 13, k === lines.length - 1 ? 'bold' : 'normal');
  });
}

export function drawFooter(ctx) {
  ctx.fillStyle = '#0d111a';
  ctx.fillRect(0, LAYOUT.height - 20, LAYOUT.width, 20);
  text(ctx, CREDITS, 8, LAYOUT.height - 10, '#7a849a', 11);
  text(ctx, 'arrows move · S+dir shove · 1-5 option · M atlas · ? help', LAYOUT.width - 8, LAYOUT.height - 10, '#9aa6c0', 11, 'bold', 'right');
}
