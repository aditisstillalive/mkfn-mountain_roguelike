// Full screens over the map: the title (a seeded ASCII mountain), the atlas of all nine regions
// (each drawn as an ASCII thumbnail with its links, gates, hazards, rumours and changes), the
// help card, and the run's end, which reports the outcome, the cause, the route and the tallies.

import { LAYOUT, text, glyph } from './render.js';
import { TERRAIN, W } from './data/terrain.js';
import { BESTIARY } from './data/bestiary.js';
import { GEAR } from './data/gear.js';
import { CREDITS } from './hud.js';
import { createRng, rand } from './rng.js';

/** A seeded ridge line drawn with / \ ^ and snow, for the title and the end screen. */
export function drawMountain(ctx, seed, x0, y0, cols, rows, size = 14) {
  const rng = createRng(seed + 99);
  const heights = [];
  let h = rows * 0.25;
  const peak = Math.floor(cols * (0.35 + rand(rng) * 0.3));
  for (let c = 0; c < cols; c++) {
    const target = rows * (0.95 - 0.85 * Math.max(0, 1 - Math.abs(c - peak) / (cols * 0.5)));
    h += (target - h) * 0.25 + (rand(rng) - 0.5) * 2.2;
    heights.push(Math.max(1, Math.min(rows - 1, h)));
  }
  const cw = size * 0.62, ch = size * 1.05;
  for (let c = 0; c < cols; c++) {
    const top = Math.round(heights[c]);
    for (let r = top; r < rows; r++) {
      const slope = c > 0 ? heights[c] - heights[c - 1] : 0;
      let g = r === top ? (slope < -0.4 ? '/' : slope > 0.4 ? '\\' : '^') : rand(rng) < 0.12 ? '.' : ' ';
      let col = r - top < 2 && top < rows * 0.5 ? '#f0f4ff' : r === top ? '#9aa6c0' : '#4a5060';
      if (r > rows * 0.8 && rand(rng) < 0.3) { g = '♣'; col = '#2f7a44'; }
      if (g !== ' ') glyph(ctx, g, x0 + c * cw, y0 + r * ch, col, size, 'bold');
    }
  }
}

export function drawTitle(ctx, seed, questTitle) {
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.height);
  drawMountain(ctx, seed, 40, 160, 190, 28, 11);
  text(ctx, 'WHEN THE MOUNTAIN CALLS', 640, 70, '#ffd36b', 46, 'bold', 'center');
  text(ctx, 'an ASCII roguelike of one climb, nine regions and the walk back down', 640, 116, '#c9d2e6', 18, 'normal', 'center');
  text(ctx, `seed ${seed}  ·  ${questTitle}`, 640, 520, '#ffe27a', 20, 'bold', 'center');
  text(ctx, 'ENTER  begin       N  new seed       ?  how to play', 640, 560, '#ffffff', 18, 'bold', 'center');
  text(ctx, 'Every foe shows its next move. Every option is forecast with exact numbers. Choose well.', 640, 600, '#9aa6c0', 15, 'normal', 'center');
  text(ctx, CREDITS, 640, 780, '#6a7488', 12, 'normal', 'center');
}

export function drawHelp(ctx) {
  ctx.fillStyle = '#070a12';
  ctx.fillRect(40, 60, 1200, 680);
  ctx.strokeStyle = '#ffd36b';
  ctx.strokeRect(40.5, 60.5, 1199, 679);
  const lines = [
    ['HOW THE MOUNTAIN WORKS', '#ffd36b'],
    ['Move: arrows, numpad or h j k l y u b n. Bump a foe to attack. Wait: . or space (+1 stamina).', ''],
    ['Shove: S then a direction (or Shift+arrow). Costs 2 stamina (1 with buckler). Pushes 1 tile and staggers;', ''],
    ['  into a chasm the foe falls, into rock it takes 2, on ice it slides on.', ''],
    ['1-5: take an option from the TACTICS panel. Each was played one turn ahead on a copy of the run.', ''],
    ['Spear: Shift+J then a direction jabs a foe 2 tiles off; Shift+B or X braces (4 to a foe stepping in).', ''],
    ['F flare (lantern + oil) · T firepot · E eat · M atlas · A autopilot (one turn) · R restart', ''],
    ['READING FOES', '#ffd36b'],
    ['Red tiles = where a foe strikes next turn. BITE follows you while you stay adjacent.', ''],
    ['LUNGE, CHARGE, ROCK, AIM and SLAM are committed to their tiles: step out of them, or step so that', ''],
    ['  the rush carries the foe into the chasm. Arrows hit the first body on the line, foe or not.', ''],
    ['', ''],
    ['THE PASS', '#ffd36b'],
    ['Nine regions climb from camp (<). Ice slides you without Crampons; the Old Mine is dark without', ''],
    ['  the Lantern; cold bleeds warmth without the Fur Cloak; cliff bands ^ need the Climbing Rope.', ''],
    ['Three rumours name the quest site; only one is true. The waystone ? tells you which.', ''],
    ['When the quest is done the mountain answers: avalanches, thaw, rockfall and hunters change', ''],
    ['  the way back (magenta tiles). Walk into camp alive to win. Death ends the run.', ''],
  ];
  lines.forEach(([s, c], k) => text(ctx, s, 70, 96 + k * 33, c || '#dfe6f5', c ? 18 : 16, c ? 'bold' : 'normal'));
}

export function drawAtlas(ctx, state) {
  const { mapX, mapY } = LAYOUT;
  ctx.fillStyle = '#070a12';
  ctx.fillRect(mapX - 4, mapY - 4, 732, 608);
  const regions = state.pass.regions;
  const q = state.pass.quest;
  const tw = 20, th = 10, cw = 10, ch = 15;
  const boxW = tw * cw, boxH = th * ch + 30;
  const gapX = 32, gapY = 12;
  const ox = mapX + 18, oy = mapY + 14;
  const pos = (r) => [ox + r.gx * (boxW + gapX), oy + r.gy * (boxH + gapY)];
  for (const e of state.pass.edges) {
    const a = regions[e.a], b = regions[e.b];
    const [ax, ay] = pos(a), [bx, by] = pos(b);
    const cliff = Object.values(a.links).some((l) => l.to === b.id && l.cliff);
    ctx.strokeStyle = cliff ? '#e0a050' : e.loop ? '#6a74a0' : '#aab4d8';
    ctx.lineWidth = 3;
    ctx.setLineDash(e.loop ? [5, 4] : []);
    ctx.beginPath();
    ctx.moveTo(ax + boxW / 2, ay + boxH / 2);
    ctx.lineTo(bx + boxW / 2, by + boxH / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (cliff) {
      ctx.fillStyle = '#3a2a18';
      ctx.fillRect((ax + bx) / 2 + boxW / 2 - 30, (ay + by) / 2 + boxH / 2 - 8, 60, 16);
      text(ctx, '^ ROPE', (ax + bx) / 2 + boxW / 2, (ay + by) / 2 + boxH / 2, '#ffb060', 11, 'bold', 'center');
    }
  }
  for (const r of regions) {
    const [rx, ry] = pos(r);
    const here = r.id === state.player.region;
    ctx.fillStyle = '#0b0e16';
    ctx.fillRect(rx, ry, boxW, boxH);
    // Thumbnail: every 3x3 block of seen tiles shown by its most telling tile.
    for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
      let best = -1, seen = false, changed = false;
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
        const i = (ty * 3 + dy) * W + tx * 3 + dx;
        if (!r.seen[i]) continue;
        seen = true;
        if (r.changed[i]) changed = true;
        const t = r.tiles[i];
        if (rank(t) > rank(best)) best = t;
      }
      if (!seen) continue;
      const t = TERRAIN[best];
      const px = rx + tx * cw, py = ry + 30 + ty * ch;
      ctx.fillStyle = changed ? '#5a1a4a' : t.bg;
      ctx.fillRect(px, py, cw, ch);
      glyph(ctx, t.ch, px + cw / 2, py + ch / 2 + 1, t.fg, 12);
    }
    if (!r.visited) {
      // Fog: a drift of faint marks where the map is still unknown.
      for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
        if ((tx * 7 + ty * 13 + r.id * 5) % 5 > 1) continue;
        glyph(ctx, (tx + ty) % 3 ? '~' : '.', rx + tx * cw + cw / 2, ry + 30 + ty * ch + ch / 2, '#262c3c', 12);
      }
      text(ctx, 'unexplored', rx + boxW / 2, ry + 30 + (th * ch) / 2, '#6a7290', 13, 'bold', 'center');
    }
    if (here) {
      const px = rx + Math.floor(state.player.x / 3) * cw, py = ry + 30 + Math.floor(state.player.y / 3) * ch;
      ctx.fillStyle = '#203048';
      ctx.fillRect(px, py, cw, ch);
      glyph(ctx, '@', px + cw / 2, py + ch / 2 + 1, '#fff', 13);
    }
    const changed = r.aftermath && r.aftermath.length;
    ctx.strokeStyle = here ? '#ffffff' : changed ? '#ff70d0' : r.id === q.target && q.clueFound ? '#ffd36b' : '#4a5878';
    ctx.lineWidth = here ? 2 : 1;
    ctx.strokeRect(rx + 0.5, ry + 0.5, boxW - 1, boxH - 1);
    ctx.fillStyle = '#141a28';
    ctx.fillRect(rx + 1, ry + 1, boxW - 2, 28);
    text(ctx, `${r.number} ${r.name}`, rx + 6, ry + 9, '#ffffff', 12, 'bold');
    const rumour = q.rumours.find((x) => x.region === r.id);
    const tags = [
      r.hazards.length ? r.hazards.join('+').toUpperCase() : r.biome === 'trailhead' ? 'CAMP' : 'CLEAR',
      rumour ? (rumour.status === 'true' ? 'QUEST ✓' : rumour.status === 'false' ? 'rumour ✗' : 'rumour ?') : '',
      r.waystone ? 'WAYSTONE' : '',
      changed ? `CHANGED ${r.aftermath.length}` : '',
      `${r.monsters.filter((m) => m.hp > 0).length} foes`,
    ].filter(Boolean).join(' · ');
    text(ctx, tags, rx + 6, ry + 22, changed ? '#ff8ae0' : rumour && rumour.status === 'true' ? '#ffd36b' : '#9aa6c0', 10);
  }
  text(ctx, 'ATLAS · M to close · solid = path, dashed = loop, ^ = rope gate, magenta = changed on the way back', mapX + 4, oy + 3 * boxH + 2 * gapY + 10, '#9aa6c0', 11);
}

function rank(t) {
  if (t < 0) return -1;
  return [0, 1, 1, 3, 4, 4, 2, 6, 3, 7, 6, 8, 3, 5, 9, 9, 9, 1, 9, 2, 2, 8][t] ?? 1;
}

export function drawOutcome(ctx, state) {
  const won = state.phase === 'won';
  const s = state.stats;
  const q = state.pass.quest;
  const r = state.pass.regions[state.player.region];
  ctx.fillStyle = '#05070cf4';
  ctx.fillRect(0, 34, LAYOUT.width, LAYOUT.height - 54);
  drawMountain(ctx, state.seed, 640, 420, 100, 22, 11);
  text(ctx, won ? 'THE CALL IS ANSWERED' : 'THE MOUNTAIN KEEPS YOU', 60, 90, won ? '#8cff9c' : '#ff6a6a', 40, 'bold');
  text(ctx, won ? `You walked into camp on turn ${state.turn} with the quest done.` : `Died in ${r.name} (region ${r.number}/9) on turn ${state.turn}: ${s.cause}.`, 60, 136, '#ffffff', 18, 'bold');
  text(ctx, `Quest: ${q.title} — ${q.done ? (won ? 'COMPLETED and returned' : 'done, but you never made it down') : 'NOT completed'}`, 60, 166, q.done ? '#ffd36b' : '#ff9a7a', 16);
  // Short names, most first, so the whole tally fits on its row.
  const tally = Object.entries(s.kills).sort((a, b) => b[1] - a[1]);
  const total = tally.reduce((a, [, n]) => a + n, 0);
  const kills = total ? `${total}: ${tally.map(([k, n]) => `${n} ${BESTIARY[k].name.split(' ').pop()}`).join(', ')}` : 'none';
  const gear = Object.keys(state.player.gear).map((g) => GEAR[g].name).join(', ') || 'none';
  const rumour = q.rumours.map((x) => `R${state.pass.regions[x.region].number} ${x.status === 'true' ? '✓' : x.status === 'false' ? '✗' : '?'}`).join('  ');
  const rows = [
    ['Seed', `${state.seed}`],
    ['Outcome', won ? 'VICTORY' : 'DEATH'],
    ['Turns', `${state.turn}`],
    ['Regions explored', `${s.regions}/9`],
    ['Route', s.route.map((id) => state.pass.regions[id].number).join(' → ')],
    ['Foes slain', kills],
    ['Thrown into chasms', `${s.falls}`],
    ['Shoves · dodged strikes', `${s.shoves} · ${s.dodges}`],
    ['Damage dealt · taken', `${s.dmgDealt} · ${s.dmgTaken}`],
    ['Gear carried', gear],
    ['Rumours', `${rumour}${q.clueFound ? '  (waystone read)' : ''}`],
    ['Pass changed on return', q.done ? `${s.changedTiles} tiles in ${state.pass.changes.length} regions` : 'never: the quest was not done'],
  ];
  rows.forEach(([k, v], i) => {
    const y = 214 + i * 30;
    ctx.fillStyle = i % 2 ? '#0e1320' : '#121a2a';
    ctx.fillRect(56, y - 13, 700, 26);
    text(ctx, k, 68, y, '#9aa6c0', 15, 'bold');
    if (v.length <= 50) text(ctx, v, 300, y, '#ffffff', 15);
    else {
      // A long value (a big kill tally) takes two smaller lines instead of being cut off.
      const cut = v.lastIndexOf(', ', Math.ceil(v.length / 2) + 4);
      const [a, b] = cut > 0 ? [v.slice(0, cut + 1), v.slice(cut + 2)] : [v.slice(0, 60), v.slice(60)];
      text(ctx, a, 300, y - 6, '#ffffff', 12);
      text(ctx, b.length > 64 ? b.slice(0, 63) + '…' : b, 300, y + 7, '#ffffff', 12);
    }
  });
  text(ctx, 'R  same seed again      N  new seed', 60, 600, '#ffd36b', 18, 'bold');
  const last = state.log.slice(-4);
  last.forEach((l, k) => text(ctx, l.text.slice(0, 88), 60, 640 + k * 22, '#8a94a8', 13));
  // The credits stay on screen in the footer line below.
}
