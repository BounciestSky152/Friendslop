import { wall, box } from './shell.js';

export default {
  id: 'museum',
  name: 'Museum of Very Old Things',
  blurb: 'Laser tripwires, a wobbly T-Rex and an idol on a pressure plate.',
  sign: ['MUSEUM OF VERY OLD THINGS', 'ANNUAL GALA · NO ANIMALS'],
  rooms: [
    { name: 'Lobby', minX: -12, maxX: 12, minZ: 2, maxZ: 8, floor: 0xcfc8ba, style: 'check' },
    { name: 'Dinosaur Hall', minX: -5, maxX: 5, minZ: -12, maxZ: 2, floor: 0x7d8a92 },
    { name: 'Egypt Wing', minX: -12, maxX: -5, minZ: -18, maxZ: 2, floor: 0xc7a35a, style: 'check' },
    { name: 'Art Wing', minX: 5, maxX: 12, minZ: -6, maxZ: 2, floor: 0x9a4f5a },
    { name: 'Gem Room', minX: 5, maxX: 12, minZ: -18, maxZ: -6, floor: 0x2f3a66 },
    { name: 'Café', minX: -5, maxX: 5, minZ: -18, maxZ: -12, floor: 0xb8834f, style: 'planks' },
  ],
  theme: {
    sky: 0x0d1a2a, wall: 0xe4e0d8, wainscot: 0x44566b, trim: 0xb9a26a, ceiling: 0x6a7686,
    lamps: [[0, 2.4, -5, 0xdfeaff, 10], [-8.5, 2.6, -8, 0xffd08a, 11], [8.5, 2.6, -13, 0x9fb8ff, 10], [0, 2.6, 5, 0xfff0d0, 12], [8.5, 2.6, -2, 0xffe0e0, 7], [0, 2.7, -15, 0xffd9a0, 8]],
    chandeliers: [[0, 5], [-8.5, -8], [8.5, -2]],
  },
  build(s) {
    wall(s, 'x', 2, -12, 12, [[-9.6, -7.4], [-2.6, 2.6], [7.4, 9.6]]);
    wall(s, 'z', -5, -18, 2, [[-16.4, -14], [-6, -3.6]]);
    wall(s, 'z', 5, -18, 2, [[-15.6, -13.2], [-3.4, -1]]);
    wall(s, 'x', -6, 5, 12, [[7.4, 9.6]]);
    wall(s, 'x', -12, -5, 5, [[-1.4, 1.4]]);
    s.push(box(-1.6, 1.6, -6.3, -3.7, 0.5, 'trex'));
    s.push(box(-4.4, -3.7, -9.6, -8.0, 0.45, 'bench'));
    s.push(box(3.7, 4.4, -9.6, -8.0, 0.45, 'bench'));
    s.push(box(-7.4, -5.6, 5.4, 6.2, 1.0, 'desk'));
    s.push(box(-10.9, -10.1, 3.6, 4.4, 1.0, 'plinth'));
    s.push(box(10.1, 10.9, 3.6, 4.4, 1.0, 'plinth'));
    s.push(box(-9.4, -8.2, -9.0, -6.8, 0.8, 'sarcophagus'));
    s.push(box(-11.88, -11.1, -14, -11, 0.75, 'display'));
    s.push(box(-11.88, -11.1, -4, -1, 0.75, 'display'));
    s.push(box(8.15, 8.85, -14.35, -13.65, 0.95, 'idolstand'));
    s.push(box(11.1, 11.88, -11, -8.5, 0.75, 'display'));
    s.push(box(6.0, 8.0, -17.88, -17.2, 0.75, 'display'));
    s.push(box(10.4, 11.2, -3.0, -2.2, 0.9, 'plinth'));
    s.push(box(7.8, 9.4, -2.4, -1.8, 0.45, 'bench'));
    s.push(box(-3.5, 3.5, -17.88, -17.1, 0.9, 'counter'));
  },
  spots: [
    ['vase', -10.5, 4, 1.0], ['vase', 10.5, 4, 1.0],
    ['mask', -11.45, -12.4, 0.75], ['coin', -11.45, -13.4, 0.75], ['jar', -11.45, -2.0, 0.75], ['jar', -11.45, -3.2, 0.75],
    ['scarab', -8.8, -7.4, 0.8], ['coin', -8.8, -8.4, 0.8],
    ['idol', 8.5, -14, 0.95], ['gem', 11.45, -10.2, 0.75], ['coin', 11.45, -9.2, 0.75], ['watch', 7.0, -17.5, 0.75],
    ['statuette', 10.8, -2.6, 0.9], ['painting', 8.6, -2.1, 0.45],
    ['cupcake', -1.5, -17.45, 0.9], ['cheese', -0.3, -17.45, 0.9], ['shrimp', 0.6, -17.45, 0.9], ['cake', 1.6, -17.45, 0.9],
    ['duck', 2.8, -17.45, 0.9], ['wallet', -6.0, 5.8, 1.0], ['duck', 6.0, -7.0, 0], ['sandbag', 11.2, -16.6, 0],
    ['punch', -11.45, -1.3, 0.75], ['trashcan', -7.3, 15, 0], ['trashcan', 8.6, 14.8, 0],
  ],
  tables: [[-3.2, -13.3, ['punch', 'champagne']], [3.2, -13.3, ['punch', 'cupcake']], [-7.6, 6.4, ['champagne', 'shrimp']], [7.6, 6.4, ['punch', 'punch']]],
  chairs: [[-3.9, -13.6], [-2.4, -13.6], [3.9, -13.6], [-10.6, -16.8], [11.2, -5.2]],
  always: ['idol'],
  hangouts: [
    [-8, 4.8], [-2, 4.8], [3, 4], [8, 5], [-3, -2], [3, -2], [-3, -10], [3, -10], [0, -9], [-8, -3], [-7, -12], [-8, -16],
    [7, -1], [9, 0.5], [7, -9], [10, -16], [-2, -15], [1.5, -14.5],
  ],
  cast: {
    host: { name: 'Dr. Fossilworth', at: [2.4, 3.8], area: [1.5, 3.5, 3.2, 4.7] },
    guards: [
      { name: 'Night Guard Nigel', at: [7, -9], rounds: [[7, -9], [10, -16], [8.5, -3], [8.5, 4], [6.5, -10]] },
      { name: 'Guard Olga', at: [-8, -12], rounds: [[-8, -12], [-8, -3], [-3, -9], [3, -2], [-3, 4.5]] },
    ],
    waiter: { name: 'Pierre', at: [-2, -15], rounds: [[-2, -15], [0, -9], [0, 4], [-8, 5], [8, -1]] },
  },
  talk: ['Did you know that vase is older than you?', 'Which dinosaur is your favourite?', 'You remind me of an exhibit.', 'Do you have your ticket stub?'],
  dance: null,
  stations: [
    { type: 'trex', x: 0, z: -5 },
    { type: 'idol', x: 8.5, z: -14, top: 0.95 },
    { type: 'laser', x0: 7.4, z0: -6.75, x1: 9.6, z1: -6.75, on: 2.4, off: 1.8, phase: 0 },
    { type: 'laser', x0: 5.12, z0: -11.4, x1: 11.88, z1: -11.4, on: 2.8, off: 1.6, phase: 1.5 },
  ],
  tasks: ['idol', 'dino'],
};
