import { wall, box } from './shell.js';

export default {
  id: 'cruise',
  name: 'S.S. Snooty',
  blurb: 'The floor will not stop moving. Neither will the furniture.',
  sign: ["S.S. SNOOTY · CAPTAIN'S DINNER", 'NO STOWAWAYS'],
  rooms: [
    { name: 'Promenade Deck', minX: -12, maxX: 12, minZ: 2, maxZ: 8, floor: 0xb98a55, style: 'planks', outdoor: true },
    { name: 'Dining Saloon', minX: -12, maxX: 4, minZ: -10, maxZ: 2, floor: 0x8d3b4a },
    { name: 'Lounge Bar', minX: 4, maxX: 12, minZ: -10, maxZ: 2, floor: 0x2f5d6b },
    { name: 'Cabins', minX: -12, maxX: -4, minZ: -18, maxZ: -10, floor: 0x6b4a32, style: 'planks' },
    { name: 'Bridge', minX: -4, maxX: 4, minZ: -18, maxZ: -10, floor: 0x3d5a8a, style: 'check' },
    { name: 'Galley', minX: 4, maxX: 12, minZ: -18, maxZ: -10, floor: 0xd9d2c0, style: 'check' },
  ],
  theme: {
    sky: 0x0b2540, wall: 0xf2f0ea, wainscot: 0x24466b, trim: 0xc9973c, ceiling: 0x9fb4c4,
    lamps: [[-4, 2.6, -4, 0xffd9a0, 13], [8, 2.6, -4, 0xbfe8ff, 9], [-8, 2.6, -14, 0xffc890, 8], [0, 2.7, -14, 0xdfeaff, 8], [8, 2.7, -14, 0xf0f6ff, 9], [0, 3, 5, 0xffe2a0, 11]],
    chandeliers: [[-4, -4], [8, -4]],
  },
  build(s) {
    wall(s, 'x', 2, -12, 12, [[-8.6, -6.2], [-1.3, 1.3], [6.8, 9.2]]);
    wall(s, 'z', 4, -10, 2, [[-5.6, -2.4]]);
    wall(s, 'x', -10, -12, 12, [[-9.2, -6.8], [-1.3, 1.3], [6.8, 9.2]]);
    wall(s, 'z', -4, -18, -10, [[-15.4, -13]]);
    wall(s, 'z', 4, -18, -10, [[-15.4, -13]]);
    s.push(box(-7, -3, -5.2, -3.8, 0.85, 'buffet'));
    s.push(box(10.2, 11.2, -8, -2, 0.95, 'bar'));
    s.push(box(5.0, 6.6, -9.8, -9.0, 0.9, 'piano'));
    s.push(box(-11.88, -10.2, -17.88, -15.8, 0.55, 'bed'));
    s.push(box(-7.0, -5.4, -17.88, -15.8, 0.55, 'bed'));
    s.push(box(-11.88, -11.2, -13, -11.4, 0.85, 'sidetable'));
    s.push(box(-0.35, 0.35, -15.35, -14.65, 1.0, 'pedestal'));
    s.push(box(-0.25, 0.25, -17.1, -16.6, 0.9, 'wheelpost'));
    s.push(box(4.6, 11.88, -17.88, -17.1, 0.9, 'counter'));
    s.push(box(10.4, 11.88, -12.6, -11, 0.7, 'crate'));
  },
  spots: [
    ['captainhat', 0, -15, 1.0],
    ['lobster', -5.6, -4.5, 0.85], ['shrimp', -4.8, -4.3, 0.85], ['shrimp', -4.2, -4.8, 0.85], ['candlestick', -6.5, -4.5, 0.85], ['spoon', -3.4, -4.2, 0.85], ['plate', -3.9, -4.5, 0.85],
    ['champagne', 10.6, -3, 0.95], ['champagne', 10.6, -5, 0.95], ['trophy', 10.7, -7.3, 0.95], ['wallet', 10.6, -6.1, 0.95],
    ['wallet', -11.0, -16.8, 0.55], ['necklace', -11.55, -12.2, 0.85], ['watch', -6.2, -16.8, 0.55], ['goldduck', -11.5, -11.7, 0.85],
    ['cake', 6.0, -17.45, 0.9], ['lobster', 7.4, -17.45, 0.9], ['cheese', 9.0, -17.45, 0.9], ['bottle', 10.4, -17.45, 0.9], ['bottle', 11.1, -11.8, 0.7],
    ['ball', -2, 5, 0], ['ball', 4, 4, 0], ['trashcan', -7.3, 15, 0], ['trashcan', 8.6, 14.8, 0],
  ],
  tables: [[-9.2, -0.8, ['punch', 'cupcake']], [-9.2, -7.4, ['champagne', 'watch']], [0.8, -0.8, ['punch', 'shrimp']], [0.8, -7.4, ['champagne', 'spoon']], [6.6, -1.2, ['punch', 'punch']]],
  chairs: [[-6.4, -2.9], [-5, -2.9], [-3.6, -2.9], [-6.4, -6.1], [-3.6, -6.1], [-10.4, 6.2], [-9, 6.2], [9.4, 6.2], [10.8, 6.2]],
  always: ['captainhat'],
  hangouts: [
    [-9, 4], [-3, 5], [4, 4], [9, 4.5], [-9.5, -3], [-8, -5], [-1.5, -2], [-1.5, -7], [2, -5], [-5, -8.5],
    [6.5, -3], [8.5, -6], [6, -7], [-8, -12], [-6, -14], [0, -12], [2, -15], [6, -13], [9, -15],
  ],
  cast: {
    host: { name: 'Captain Blubber', at: [-2.2, 4], area: [-3, -1.5, 3.2, 5] },
    guards: [{ name: 'First Mate Mo', at: [0, -12], rounds: [[0, -12], [2, -15], [-1.5, -5], [8, -5], [0, 5], [-7, -12]] }],
    waiter: { name: 'Stewart', at: [6, -13], rounds: [[6, -13], [8, -5], [-1.5, -2], [-9.5, -4], [3, 5]] },
  },
  talk: ['Are you feeling seasick?', 'Which deck are you on?', 'Have you seen the captain’s hat?', 'Lovely swell tonight.'],
  dance: null,
  stations: [
    { type: 'piano', x: 5.8, y: 0.92, z: -8.9 },
    { type: 'wheel', x: 0, y: 1.2, z: -16.55 },
  ],
  rock: { amp: 0.05, period: 8, waveEvery: [24, 36], waveAmp: 0.2 },
  tasks: ['captain', 'wave', 'piano'],
};
