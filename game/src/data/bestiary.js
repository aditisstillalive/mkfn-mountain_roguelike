// Bestiary: every creature of the pass as data. `brain` names the intent planner in ai.js, the
// stats feed the deterministic combat in rules.js (damage is exact, there are no dice), and
// `fears` lists what drives the creature back. Bosses are the three quest foes.

export const BESTIARY = {
  wolf: { name: 'ridge wolf', ch: 'w', fg: '#c9c2b0', hp: 5, atk: 3, def: 0, brain: 'lunger', lunge: 4, fears: ['fire', 'flare'], pack: 1 },
  ram: { name: 'scree ram', ch: 'r', fg: '#e8d29a', hp: 7, atk: 2, def: 1, brain: 'charger', charge: 5, knock: 2 },
  imp: { name: 'rock imp', ch: 'i', fg: '#ff8a5c', hp: 3, atk: 1, def: 0, brain: 'thrower', range: 5, thrown: 3 },
  bat: { name: 'cave bat', ch: 'b', fg: '#b07ad0', hp: 2, atk: 1, def: 0, brain: 'flitter', fears: ['flare'] },
  crawler: { name: 'shale crawler', ch: 'c', fg: '#9aa7b8', hp: 8, atk: 3, def: 2, brain: 'plodder', slow: 1 },
  wight: { name: 'frost wight', ch: 'W', fg: '#bfe8ff', hp: 7, atk: 2, def: 0, brain: 'plodder', slow: 1, chill: 3, fears: ['fire'] },
  poacher: { name: 'poacher', ch: 'p', fg: '#e0b0ff', hp: 6, atk: 2, def: 0, brain: 'archer', range: 7, arrow: 4 },
  lurker: { name: 'snow lurker', ch: 'L', fg: '#f4f4ff', hp: 6, atk: 4, def: 0, brain: 'ambusher', hidden: 1 },
  ghoul: { name: 'mine ghoul', ch: 'G', fg: '#a8d070', hp: 9, atk: 3, def: 1, brain: 'lunger', lunge: 4, fears: ['flare'] },
  wraith: { name: 'hollow wraith', ch: 'R', fg: '#c080ff', hp: 5, atk: 2, def: 0, brain: 'drifter', chill: 2, phase: 1, fears: ['flare'] },
  brood: { name: 'matriarch brood', ch: 'y', fg: '#d0a070', hp: 4, atk: 2, def: 0, brain: 'lunger', lunge: 3, fears: ['fire'] },
  warden: { name: 'Cairn Warden', ch: 'K', fg: '#ffd060', hp: 16, atk: 3, def: 1, brain: 'slammer', slam: 5, boss: 'relic' },
  bell: { name: 'Hollow Bell', ch: 'B', fg: '#ff70d0', hp: 12, atk: 0, def: 0, brain: 'bell', still: 1, boss: 'curse' },
  matriarch: { name: 'Grey Matriarch', ch: 'M', fg: '#ff6060', hp: 20, atk: 4, def: 1, brain: 'lunger', lunge: 6, fears: ['flare'], boss: 'beast', driveAt: 8 },
};
