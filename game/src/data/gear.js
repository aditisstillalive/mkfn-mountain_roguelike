// Gear table: what the adventurer can find in the pass. `gates` names the hazard a piece makes
// safe (generation places it before the first region with that hazard), and `use` is the short
// line the HUD prints so the panel always says what each item changes right now.

export const GEAR = {
  crampons: { name: 'Crampons', ch: '[', fg: '#9fe4ff', gates: 'ice', use: 'no sliding on black ice (foes still slide)' },
  lantern: { name: 'Lantern', ch: '(', fg: '#ffd36b', gates: 'dark', use: 'light 6 in the dark; [F] flare scares (oil)' },
  rope: { name: 'Climbing Rope', ch: '(', fg: '#e0a050', gates: 'cliff', use: 'climb cliff bands ^ (2 turns a tile)' },
  cloak: { name: 'Fur Cloak', ch: '[', fg: '#e8d29a', gates: 'cold', use: 'cold bites 1 per 8 turns, not per 3' },
  spear: { name: 'Ash Spear', ch: ')', fg: '#d8c8a0', atk: 3, use: '[J]+dir jab at reach 2; [B] brace: 4 to a foe stepping in' },
  axe: { name: 'Ice Axe', ch: ')', fg: '#c0d8ff', atk: 4, use: 'hits 4; digs rubble in 1 turn, not 3' },
  buckler: { name: 'Buckler', ch: '[', fg: '#c8a070', def: 1, use: 'blocks 1 per hit; shove costs 1 stamina' },
};

/** Consumables, counted rather than owned. */
export const SUPPLIES = {
  ration: { name: 'ration', ch: '%', fg: '#d0a060', use: '[E] eat: +6 hp' },
  firepot: { name: 'firepot', ch: '!', fg: '#ff7030', use: '[T] throw: 3x3 fire, 2/turn, wolves flee' },
  oil: { name: 'lamp oil', ch: '!', fg: '#ffe060', use: 'one flare of the lantern' },
};

/** Base stick when nothing better is carried. */
export const BASE_ATK = 2;
