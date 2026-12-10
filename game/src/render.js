// Map renderer: draws a 40x22 window of the current 60x30 region as a large ASCII grid, the
// camera following the adventurer. Seen tiles stay dim, visible ones are lit; tiles the
// mountain changed on the way back carry a magenta wash; every creature's intent is painted as
// threat tiles with a tag (LUNGE 4, AIM 4...), and the tactics options are pinned to the map as
// numbered markers where each one would leave you.

import { TERRAIN, W, H } from './data/terrain.js';
import { BESTIARY } from './data/bestiary.js';
import { GEAR, SUPPLIES } from './data/gear.js';
import { idx } from './regiongen.js';
import { curRegion, takenFrom, throwTarget } from './rules.js';

export const FONT = '"DejaVu Sans Mono", Menlo, Consolas, "Liberation Mono", monospace';
// The map window shows 48x26 of a region's 60x30 tiles, so most of a cave is in frame at once.
export const LAYOUT = { width: 1280, height: 800, cw: 15, ch: 23, cols: 48, rows: 26, mapX: 8, mapY: 40, panelX: 740, logY: 646 };
const GS = 20; // map glyph size in px, sized to the cell

const dimCache = new Map();
export function dim(hex, f = 0.38) {
  const key = hex + f;
  if (!dimCache.has(key)) {
    let h = hex.slice(1);
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    const c = (v) => Math.min(255, v * f) | 0;
    dimCache.set(key, `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`);
  }
  return dimCache.get(key);
}

export function glyph(ctx, ch, x, y, fg, size = 17, weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ch, x, y);
}

export function text(ctx, s, x, y, fg, size = 14, weight = 'normal', align = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = fg;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

/** Top-left region tile of the map window, keeping the adventurer near the middle. */
export function camera(state) {
  const p = state.player;
  return {
    x: Math.max(0, Math.min(W - LAYOUT.cols, p.x - (LAYOUT.cols >> 1))),
    y: Math.max(0, Math.min(H - LAYOUT.rows, p.y - (LAYOUT.rows >> 1))),
  };
}

// Tags print the damage the adventurer would actually take (after the buckler), as TACTICS does.
const INTENT_TAG = {
  bite: (d) => `BITE ${d}`, lunge: (d) => `LUNGE ${d}`, charge: (d) => `CHARGE ${d}`,
  throw: (d) => `ROCK ${d}`, aim: (d) => `AIM ${d}`, slam: (d) => `SLAM ${d}`, toll: (d, it) => `TOLL IN ${it.in}`,
  flee: () => 'FLEES', stunned: () => 'STAGGERED', rest: () => 'SLOW', reload: () => 'RELOAD', sleep: () => 'z',
  stalk: () => 'STALK',
};
const CALM = new Set(['flee', 'stunned', 'rest', 'reload', 'sleep']);
const THREAT_FILL = (kind) => (kind === 'aim' ? 'rgba(255,220,60,0.34)' : kind === 'bite' ? 'rgba(255,40,40,0.2)' : 'rgba(255,60,40,0.42)');
const GRAIN = { '.': ['.', '.', '.', ',', '`', '.', "'"], ',': [',', ',', '"', '.', ',', ';'] };
const hash = (x, y, z) => ((Math.imul(x * 73856093 ^ y * 19349663 ^ z * 83492791, 0x9e3779b1) >>> 0) % 997);

export function drawMap(ctx, state, options = []) {
  const { cw, ch, mapX, mapY, cols, rows } = LAYOUT;
  const region = curRegion(state);
  const vis = state.vis;
  const p = state.player;
  const cam = camera(state);
  const at = (x, y) => (x < cam.x || y < cam.y || x >= cam.x + cols || y >= cam.y + rows ? null : [mapX + (x - cam.x) * cw, mapY + (y - cam.y) * ch]);
  ctx.fillStyle = '#05070b';
  ctx.fillRect(mapX - 2, mapY - 2, cols * cw + 4, rows * ch + 4);

  for (let y = cam.y; y < cam.y + rows; y++) for (let x = cam.x; x < cam.x + cols; x++) {
    const i = idx(x, y);
    if (!region.seen[i]) continue;
    const t = TERRAIN[region.tiles[i]];
    const lit = vis[i];
    const [px, py] = at(x, y);
    // Ground texture: a stable per-tile grain so open ground reads as stone, scree or snow.
    const grain = hash(x, y, region.id);
    const ground = t.ch === '.' || t.ch === ',';
    ctx.fillStyle = dim(t.bg, (lit ? 1.45 : 0.85) + (ground ? (grain % 7) * 0.05 : 0));
    ctx.fillRect(px, py, cw, ch);
    if (region.changed[i]) {
      ctx.fillStyle = lit ? 'rgba(255,70,210,0.36)' : 'rgba(255,70,210,0.2)';
      ctx.fillRect(px, py, cw, ch);
    }
    const g = ground ? GRAIN[t.ch][grain % GRAIN[t.ch].length] : t.ch;
    if (g !== ' ') glyph(ctx, g, px + cw / 2, py + ch / 2 + 1, lit ? t.fg : dim(t.fg, 0.62), GS, ground ? 'normal' : 'bold');
  }

  for (const f of region.fires || []) {
    const s = at(f.x, f.y);
    if (!s || !vis[idx(f.x, f.y)]) continue;
    ctx.fillStyle = 'rgba(255,90,20,0.6)';
    ctx.fillRect(s[0], s[1], cw, ch);
    glyph(ctx, '*', s[0] + cw / 2, s[1] + ch / 2 + 1, '#ffd040', GS);
  }

  for (const it of region.items) {
    const s = at(it.x, it.y);
    if (!s || !region.seen[idx(it.x, it.y)]) continue;
    const def = it.kind === 'gear' ? GEAR[it.id] : it.kind === 'supply' ? SUPPLIES[it.id] : { ch: '$', fg: '#ffe040' };
    ctx.fillStyle = '#000000aa';
    ctx.fillRect(s[0], s[1], cw, ch);
    glyph(ctx, def.ch, s[0] + cw / 2, s[1] + ch / 2 + 1, vis[idx(it.x, it.y)] ? def.fg : dim(def.fg, 0.6), GS);
  }

  // Threat tiles first, then creatures over them.
  const shown = region.monsters.filter((m) => m.hp > 0 && !m.hidden && vis[idx(m.x, m.y)] && at(m.x, m.y));
  for (const m of shown) {
    const it = m.intent;
    if (!it || !it.tiles || !it.tiles.length || m.stun > 0) continue;
    for (const [tx, ty] of it.tiles) {
      const s = at(tx, ty);
      if (!s || (tx === p.x && ty === p.y)) continue; // the adventurer's own tile is tinted later, over its fill
      ctx.fillStyle = THREAT_FILL(it.kind);
      ctx.fillRect(s[0], s[1], cw, ch);
    }
  }
  for (const m of shown) {
    const b = BESTIARY[m.kind];
    const [px, py] = at(m.x, m.y);
    ctx.fillStyle = m.awake ? (b.boss ? '#6a0c28' : '#4a0e0e') : '#1a1a22';
    ctx.fillRect(px, py, cw, ch);
    glyph(ctx, b.ch, px + cw / 2, py + ch / 2, b.fg, b.boss ? GS + 3 : GS + 1);
    ctx.fillStyle = '#300';
    ctx.fillRect(px + 1, py + ch - 4, cw - 2, 3);
    ctx.fillStyle = m.hp / m.maxHp > 0.5 ? '#6f6' : '#fa3';
    ctx.fillRect(px + 1, py + ch - 4, Math.max(1, ((cw - 2) * m.hp) / m.maxHp), 3);
  }

  // Firepot: the 3x3 the throw would set alight, outlined in orange.
  const pot = options.find((o) => o.action && o.action.type === 'throw');
  const aim = pot && throwTarget(state);
  if (aim) {
    const s = at(aim.x - 1, aim.y - 1) || at(aim.x, aim.y);
    if (s) {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#ff9030';
      ctx.lineWidth = 2;
      ctx.strokeRect(s[0] + 1, s[1] + 1, cw * 3 - 2, ch * 3 - 2);
      ctx.setLineDash([]);
    }
  }

  // Numbered option markers: one outline per tile; each option that lands there gets its own
  // corner of the cell (top-right, top-left, then bottom), so badges stay inside the tile.
  const badges = [];
  const marks = new Map();
  options.forEach((o, n) => {
    const a = o.action;
    if (!a || !['move', 'shove', 'jab'].includes(a.type)) return;
    const reach = a.type === 'jab' ? 2 : 1;
    const key = `${p.x + a.dx * reach},${p.y + a.dy * reach}`;
    if (!marks.has(key)) marks.set(key, { x: p.x + a.dx * reach, y: p.y + a.dy * reach, ns: [] });
    marks.get(key).ns.push(n);
  });
  for (const m of marks.values()) {
    const s = at(m.x, m.y);
    if (!s) continue;
    const top = m.ns[0] === 0;
    ctx.strokeStyle = top ? '#60ff90' : '#9ad0ff';
    ctx.lineWidth = top ? 3 : 1.5;
    ctx.strokeRect(s[0] + 1, s[1] + 1, cw - 2, ch - 2);
    const bw = 7, bh = 9;
    const corners = [[0, 0], [cw - bw, 0], [0, ch - bh], [cw - bw, ch - bh]];
    m.ns.slice(0, 4).forEach((n, k) => {
      const bx = s[0] + corners[k][0], by = s[1] + corners[k][1];
      ctx.fillStyle = n === 0 ? '#60ff90' : '#9ad0ff';
      ctx.fillRect(bx, by, bw, bh);
      text(ctx, String(n + 1), bx + bw / 2, by + bh / 2 + 0.5, '#000', 9, 'bold', 'center');
      badges.push({ x: bx + bw / 2, y: by + bh / 2, w: bw, h: bh });
    });
  }

  // The adventurer, then any threat that lands on its tile drawn over the fill.
  const [px, py] = at(p.x, p.y);
  ctx.fillStyle = p.braced ? '#2a5a20' : '#24406a';
  ctx.fillRect(px, py, cw, ch);
  for (const m of shown) {
    const it = m.intent;
    if (!it || !it.tiles || m.stun > 0 || !it.tiles.some(([tx, ty]) => tx === p.x && ty === p.y)) continue;
    ctx.fillStyle = THREAT_FILL(it.kind);
    ctx.fillRect(px, py, cw, ch);
    if (it.kind !== 'bite') {
      ctx.strokeStyle = '#ff3030';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, cw - 2, ch - 2);
    }
  }
  glyph(ctx, '@', px + cw / 2, py + ch / 2, '#ffffff', GS + 2);
  if (p.carrying) glyph(ctx, '$', px + cw - 3, py + 5, '#ffe040', 12);

  // Intent tags last so nothing covers them; nearest creatures claim the best spots first.
  // Tags avoid each other, the option badges, the @ and every creature glyph (rects stored by
  // centre, width and height).
  const cell = ([x, y]) => ({ x: x + cw / 2, y: y + ch / 2, w: cw - 4, h: ch - 6 });
  const tags = badges.concat([cell([px, py])], shown.map((m) => at(m.x, m.y)).filter(Boolean).map(cell));
  const byDistance = shown.slice().sort((a, b) => Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) - Math.max(Math.abs(b.x - p.x), Math.abs(b.y - p.y)));
  for (const m of byDistance) {
    const it = m.intent;
    if (!it || !INTENT_TAG[it.kind] || !m.awake) continue;
    const tag = INTENT_TAG[it.kind](it.dmg ? takenFrom(p, it.dmg) : 0, it);
    const [mx, my] = at(m.x, m.y);
    ctx.font = `bold 11px ${FONT}`;
    const w = ctx.measureText(tag).width + 6;
    // Above the creature if free, else below, else nudged sideways; never over another tag.
    const spots = [[0, -6], [0, ch + 6], [-w / 2 - 4, -6], [w / 2 + 4, -6], [-w / 2 - 4, ch + 6], [w / 2 + 4, ch + 6], [0, -20], [0, ch + 20]];
    // Take the first spot that touches nothing; in a crowd, the one that covers the least.
    let tx = 0, ty = 0, least = Infinity;
    for (const [dx, dy] of spots) {
      const sx = Math.max(mapX + w / 2, Math.min(mapX + cols * cw - w / 2, mx + cw / 2 + dx));
      const sy = Math.max(mapY + 6, my + dy);
      const hits = tags.filter((r) => Math.abs(r.x - sx) < (r.w + w) / 2 + 1 && Math.abs(r.y - sy) < (r.h + 13) / 2 + 1).length;
      if (hits < least) { least = hits; tx = sx; ty = sy; }
      if (!hits) break;
    }
    tags.push({ x: tx, y: ty, w, h: 13 });
    ctx.fillStyle = CALM.has(it.kind) ? '#203040e8' : it.kind === 'aim' ? '#7a6a10ee' : '#8a1010ee';
    ctx.fillRect(tx - w / 2, ty - 6, w, 13);
    text(ctx, tag, tx, ty + 0.5, '#fff', 11, 'bold', 'center');
  }

  for (const h of state.hits || []) {
    const s = at(h.x, h.y);
    if (!s) continue;
    ctx.fillStyle = '#000c';
    ctx.fillRect(s[0] + cw / 2 - 11, s[1] + ch - 6, 22, 13);
    text(ctx, `-${h.n}`, s[0] + cw / 2, s[1] + ch + 0.5, h.you ? '#ff6060' : '#ffe080', 12, 'bold', 'center');
  }

  drawBanner(ctx, state, region);
}

/** Region banner over the map's top edge: where you are, its hazard, and on the way back what changed. */
function drawBanner(ctx, state, region) {
  const { mapX, cols, rows, cw, ch } = LAYOUT;
  const hz = region.hazards.length ? region.hazards.map((h) => h.toUpperCase()).join(' + ') : 'NO HAZARD';
  const head = `R${region.number}/9 ${region.name.toUpperCase()} · ${hz}`;
  const changed = state.pass.quest.done && region.aftermath && region.aftermath.length;
  const sub = changed ? `CHANGED SINCE YOUR CLIMB: ${region.aftermath.join(' · ')}` : '';
  ctx.font = `bold 13px ${FONT}`;
  const w = Math.max(ctx.measureText(head).width, sub ? ctx.measureText(sub).width : 0) + 16;
  const h = sub ? 38 : 21;
  const y = LAYOUT.mapY + rows * ch - h - 4;
  ctx.fillStyle = '#05070be0';
  ctx.fillRect(mapX + 4, y, Math.min(w, cols * cw - 8), h);
  ctx.strokeStyle = changed ? '#ff70d0' : '#4a5878';
  ctx.lineWidth = 1;
  ctx.strokeRect(mapX + 4.5, y + 0.5, Math.min(w, cols * cw - 8) - 1, h - 1);
  text(ctx, head, mapX + 12, y + 11, '#ffe9a8', 13, 'bold');
  if (sub) text(ctx, sub, mapX + 12, y + 28, '#ff9ae6', 13, 'bold');
}
