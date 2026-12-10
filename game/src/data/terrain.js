// Terrain table: every tile kind the pass is built from, its ASCII glyph and colours, and the
// rule flags the turn engine reads (walk, sight, ice slide, chasm fall, deep-snow drag, cold,
// cover from arrows). Tiles are stored as indices into TERRAIN.

export const T = {
  VOID: 0, FLOOR: 1, GRASS: 2, SNOW: 3, ICE: 4, WATER: 5, WALL: 6, CLIFF: 7, PINE: 8,
  CHASM: 9, BRIDGE: 10, RUBBLE: 11, BOULDER: 12, FIRE: 13, EXIT: 14, WAYSTONE: 15,
  ALTAR: 16, MINEFLOOR: 17, CAMP: 18, ASH: 19, TIMBER: 20, HEARTH: 21,
};

export const W = 60;
export const H = 30;

/**
 * walk: can be stood on. opaque: blocks sight. ice: slides whoever enters without crampons.
 * fall: entering kills a monster and wounds the adventurer. drag: entering costs an extra turn.
 * chill: warmth lost on entering. cover: arrows stop here. warm: warmth gained standing beside.
 */
export const TERRAIN = [
  { name: 'nothing', ch: ' ', fg: '#000', bg: '#05070b' },
  { name: 'stony ground', ch: '.', fg: '#6f7682', bg: '#161a22', walk: 1 },
  { name: 'alpine scrub', ch: ',', fg: '#6f9a4e', bg: '#141d16', walk: 1 },
  { name: 'deep snow', ch: '"', fg: '#dfe9f5', bg: '#2b3442', walk: 1, drag: 1 },
  { name: 'black ice', ch: '-', fg: '#9fe4ff', bg: '#1d3a4c', walk: 1, ice: 1 },
  { name: 'meltwater', ch: '~', fg: '#5fa8ff', bg: '#0f2448', walk: 1, drag: 1, chill: 2 },
  { name: 'rock', ch: '#', fg: '#8b8173', bg: '#2a2520', opaque: 1 },
  { name: 'cliff band', ch: '^', fg: '#e0a050', bg: '#3a2a18', opaque: 1, climb: 1 },
  { name: 'pine', ch: '♣', fg: '#3fae5a', bg: '#10251a', opaque: 1, cover: 1 },
  { name: 'chasm', ch: ':', fg: '#6f86c8', bg: '#000000', fall: 1 },
  { name: 'rope bridge', ch: '=', fg: '#d8b070', bg: '#1a1408', walk: 1 },
  { name: 'avalanche rubble', ch: ';', fg: '#cfc6b8', bg: '#3b3630', opaque: 1, dig: 1 },
  { name: 'boulder', ch: 'O', fg: '#b9ada0', bg: '#1c1a18', cover: 1, push: 1 },
  { name: 'fire', ch: '*', fg: '#ffb030', bg: '#4a1a08', walk: 1, burn: 1 },
  { name: 'way on', ch: '>', fg: '#ffe680', bg: '#3a3010', walk: 1 },
  { name: 'waystone', ch: '?', fg: '#ffd36b', bg: '#2a2410', cover: 1 },
  { name: 'altar', ch: '_', fg: '#ff9ce6', bg: '#2a1030', walk: 1 },
  { name: 'mine floor', ch: '.', fg: '#8a6a4a', bg: '#18120c', walk: 1 },
  { name: 'trail camp', ch: '<', fg: '#ffffff', bg: '#24402a', walk: 1 },
  { name: 'ash', ch: '.', fg: '#5a5048', bg: '#141210', walk: 1 },
  { name: 'mine timber', ch: '+', fg: '#c08040', bg: '#2a1a0c', opaque: 1 },
  { name: 'campfire', ch: '&', fg: '#ffa040', bg: '#3a1c08', warm: 1, cover: 1 },
];

export const isWalk = (t) => !!TERRAIN[t].walk;
export const isOpaque = (t) => !!TERRAIN[t].opaque;
