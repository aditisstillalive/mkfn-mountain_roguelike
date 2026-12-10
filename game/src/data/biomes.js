// Biomes and quests as data. A biome says how passgen.js and regiongen.js dress a region
// (base floor, feature recipe, hazards, which creatures live there and how many), and a quest
// says what the seed asks for, which foe guards it and how the three rumours read.

export const BIOMES = {
  trailhead: { label: 'Trailhead', names: ['Larchgate Camp', 'Hearthstone Camp', 'Old Toll Camp'], hazards: [], floor: 'GRASS',
    feat: { pine: 0.16, snow: 0, ice: 0, water: 1, chasm: 0, boulder: 4, open: 0.58 }, fauna: [['wolf', 3], ['imp', 1]], count: 2 },
  pinewood: { label: 'Pinewood', names: ['Hask Pinewood', 'Needle Hollow', 'Whisper Firs'], hazards: [], floor: 'GRASS',
    feat: { pine: 0.26, snow: 0.04, ice: 0, water: 1, chasm: 0, boulder: 3, open: 0.6 }, fauna: [['wolf', 5], ['poacher', 2], ['imp', 1]], count: 4 },
  scree: { label: 'Scree Field', names: ['Knife Scree', 'Rattle Slope', 'Grey Talus'], hazards: [], floor: 'FLOOR',
    feat: { pine: 0.02, snow: 0.04, ice: 0, water: 0, chasm: 1, boulder: 14, open: 0.56 }, fauna: [['imp', 4], ['ram', 4], ['wolf', 2]], count: 5 },
  gorge: { label: 'Gorge', names: ['Widow Gorge', 'Split Ravine', 'Echo Cut'], hazards: [], floor: 'FLOOR',
    feat: { pine: 0.03, snow: 0.02, ice: 0, water: 0, chasm: 2, boulder: 6, open: 0.6 }, fauna: [['ram', 4], ['poacher', 3], ['imp', 2]], count: 5 },
  icefalls: { label: 'Frozen Falls', names: ['Glass Falls', 'Rime Steps', 'Stillwater Falls'], hazards: ['ice'], floor: 'FLOOR',
    feat: { pine: 0.01, snow: 0.06, ice: 0.26, water: 2, chasm: 1, boulder: 4, open: 0.58 }, fauna: [['crawler', 3], ['wolf', 3], ['ram', 1]], count: 5 },
  mine: { label: 'Old Mine', names: ['Dwerrow Workings', 'Copperdeep', 'Lantern-Eater Mine'], hazards: ['dark'], floor: 'MINEFLOOR',
    feat: { pine: 0, snow: 0, ice: 0, water: 1, chasm: 1, boulder: 5, open: 0.5, timber: 1 }, fauna: [['bat', 4], ['ghoul', 3], ['crawler', 2]], count: 6 },
  glacier: { label: 'Glacier', names: ['Bluetongue Glacier', 'The White Tongue', 'Sorrow Ice'], hazards: ['cold'], floor: 'FLOOR',
    feat: { pine: 0, snow: 0.3, ice: 0.12, water: 0, chasm: 1, boulder: 3, open: 0.62 }, fauna: [['wight', 3], ['lurker', 3], ['wolf', 2]], count: 6 },
  ridge: { label: 'High Ridge', names: ['Raven Ridge', 'Kettle Arete', 'Saw Ridge'], hazards: ['cold'], floor: 'FLOOR',
    feat: { pine: 0, snow: 0.22, ice: 0.05, water: 0, chasm: 2, boulder: 6, open: 0.56 }, fauna: [['poacher', 3], ['ram', 3], ['wight', 2]], count: 6 },
  summit: { label: 'Summit', names: ['The Crown', 'Calling Peak', 'Bellhorn Summit'], hazards: ['cold', 'ice'], floor: 'FLOOR',
    feat: { pine: 0, snow: 0.26, ice: 0.18, water: 0, chasm: 1, boulder: 4, open: 0.6 }, fauna: [['wight', 3], ['lurker', 2], ['wolf', 3]], count: 7 },
};

/** Order of danger: deeper regions in the pass draw later biomes. */
export const BIOME_LADDER = ['pinewood', 'scree', 'gorge', 'icefalls', 'mine', 'glacier', 'ridge', 'summit'];

export const HAZARD_GEAR = { ice: 'crampons', dark: 'lantern', cold: 'cloak', cliff: 'rope' };

export const QUESTS = {
  relic: { kind: 'relic', title: 'Recover the Sunstone of Vael', short: 'RECOVER THE RELIC', foe: 'warden',
    goal: 'take the Sunstone from its altar and carry it down to camp',
    rumour: (r) => `the Sunstone rests on an altar in ${r}`, fearLine: 'the Warden slams every 2nd turn: step out of the ring' },
  curse: { kind: 'curse', title: 'Break the Curse of the Hollow Bell', short: 'BREAK THE CURSE', foe: 'bell',
    goal: 'shatter the Hollow Bell, then walk back down alive',
    rumour: (r) => `the Hollow Bell tolls in ${r}`, fearLine: 'the Bell tolls every 4 turns and wakes a wraith' },
  beast: { kind: 'beast', title: 'Drive out the Grey Matriarch', short: 'DRIVE OUT THE BEAST', foe: 'matriarch',
    goal: 'wound her below 8 hp or flare her twice, then return to camp',
    rumour: (r) => `the Grey Matriarch dens in ${r}`, fearLine: 'she flees the mountain at 8 hp or after two flares' },
};
