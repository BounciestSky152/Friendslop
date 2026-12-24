import { wall, box } from './shell.js';

export default {
  id: 'casino',
  name: 'The Lucky Paw',
  blurb: 'Slot machines, security cameras and a vault that wants two places at once.',
  sign: ['THE LUCKY PAW CASINO', 'MUST BE 21 AND HUMAN'],
  rooms: [
    { name: 'Entrance', minX: -6, maxX: 6, minZ: 2, maxZ: 8, floor: 0x8d1f3f },
    { name: 'Bar', minX: -12, maxX: -6, minZ: 2, maxZ: 8, floor: 0x3a2233, style: 'planks' },
    { name: 'VIP Lounge', minX: 6, maxX: 12, minZ: 2, maxZ: 8, floor: 0x4a2a6b },
    { name: 'Slot Floor', minX: -12, maxX: 12, minZ: -8, maxZ: 2, floor: 0x7a1f4f },
    { name: 'Poker Room', minX: -12, maxX: -2, minZ: -18, maxZ: -8, floor: 0x1f5c40 },
    { name: 'Office', minX: -2, maxX: 4, minZ: -18, maxZ: -8, floor: 0x6b4a32, style: 'planks' },
    { name: 'THE VAULT', minX: 4, maxX: 12, minZ: -18, maxZ: -8, floor: 0x8b8f99, style: 'check' },
  ],
  theme: {
    sky: 0x1a0620, wall: 0x7a2a5a, wainscot: 0x2a1030, trim: 0xffc62e, ceiling: 0x3a2044,
    lamps: [[-5, 2.7, -3, 0xff6ad5, 14], [6, 2.7, -3, 0x6ad5ff, 14], [0, 2.6, 5, 0xffd9a0, 10], [-7, 2.7, -13, 0x9fffb0, 9], [1, 2.7, -13, 0xffc890, 7], [8, 2.7, -13, 0xfff2b0, 10]],
    chandeliers: [[-5, -3], [6, -3], [0, 5]],
  },
  build(s) {
    wall(s, 'x', 2, -12, 12, [[-10, -8], [-6, 6], [8, 10]]);
    wall(s, 'z', -6, 2, 8, [[3.5, 6]]);
    wall(s, 'z', 6, 2, 8, [[3.5, 6]]);
    wall(s, 'x', -8, -12, 12, [[-8, -5.6], [0, 2.4]]);
    wall(s, 'z', -2, -18, -8, [[-15.4, -13]]);
    wall(s, 'z', 4, -18, -8, [[-14.2, -11.8]]);
    s.push(box(3.86, 4.14, -14.2, -11.8, 2.6, 'vaultdoor'));
    for (const x of [5.0, 6.5, 8.0]) s.push(box(x - 0.4, x + 0.4, -7.88, -7.3, 1.95, 'slot'));
    s.push(box(-4.2, -1.2, -3.8, -2.2, 0.85, 'roulette'));
    s.push(box(-11.88, -10.9, 3, 7, 0.95, 'bar'));
    s.push(box(10.7, 11.88, 3, 6, 0.5, 'sofa'));
    s.push(box(-9, -6.4, -13.8, -12.2, 0.85, 'poker'));
    s.push(box(0, 2.2, -16.9, -15.9, 0.8, 'desk'));
    s.push(box(11.1, 11.88, -17, -10, 0.75, 'display'));
    s.push(box(7.65, 8.35, -13.35, -12.65, 1.0, 'pedestal'));
  },
  spots: [
    ['chips', -3.6, -3.0, 0.85], ['chips', -2.6, -2.6, 0.85], ['chips', -1.7, -3.3, 0.85],
    ['wallet', -11.3, 4, 0.95], ['champagne', -11.3, 5, 0.95], ['champagne', -11.3, 6.2, 0.95],
    ['watch', -8.4, -13.0, 0.85], ['chips', -7.0, -12.8, 0.85], ['chips', -7.6, -13.4, 0.85], ['wallet', 1.0, -16.4, 0.8],
    ['goldbar', 11.45, -16.2, 0.75], ['goldbar', 11.45, -14.6, 0.75], ['goldbar', 11.45, -13.0, 0.75], ['goldbar', 11.45, -11.4, 0.75],
    ['crown', 8, -13, 1.0], ['necklace', 11.0, 4.5, 0.5],
    ['shrimp', 11.3, -10.4, 0.75], ['trashcan', -7.3, 15, 0], ['trashcan', 8.6, 14.8, 0],
  ],
  tables: [[-9, -2, ['punch', 'cupcake']], [2, -1, ['champagne', 'shrimp']], [9.4, -2.4, ['punch', 'cheese']], [8.6, 6.2, ['champagne', 'cupcake']], [-10.5, -10, ['bottle']]],
  chairs: [[-9.8, -13], [-5.6, -13], [-7.7, -11.3], [-7.7, -14.7], [3.0, -4.8], [-6, -5.4], [-3.2, -16.8]],
  always: ['crown'],
  hangouts: [
    [0, 4.5], [3, 5.5], [-9, 4], [8.5, 4], [-8, -1], [-5, -5], [0, -2], [2, -6], [5, -5.5], [8, -5], [10, 0], [-10, -6],
    [-5, -11], [-10, -11], [-4, -16], [0.5, -11], [2.5, -14],
  ],
  cast: {
    host: { name: 'Vinnie Velour', at: [2.2, 4], area: [1.5, 3.5, 3.2, 5] },
    guards: [
      { name: 'Tiny', at: [1, -11], rounds: [[1, -11], [2.5, -14], [1.2, -5], [8, -4], [-4, -16]] },
      { name: 'Big Sal', at: [-8, -1], rounds: [[-8, -1], [0, -1], [0, 5], [-9, 5], [-5, -11]] },
    ],
    waiter: { name: 'Dolores', at: [-9, 4], rounds: [[-9, 4], [-5, -5], [6, -5], [9, 4], [-10, -11]] },
  },
  talk: ['Feeling lucky?', 'Red or black, big fella?', 'Are you counting cards?', 'You look like a high roller. A very high roller.'],
  dance: null,
  stations: [
    { type: 'slot', x: 5.0, y: 1.1, z: -7.22 }, { type: 'slot', x: 6.5, y: 1.1, z: -7.22 }, { type: 'slot', x: 8.0, y: 1.1, z: -7.22 },
    { type: 'vault', buttons: [[-10.9, -17.0], [4.9, -10.0]] },
    { type: 'camera', x: -11.7, z: 1.6, look: [-4, -4], sweep: 0.7, period: 9, range: 10 },
    { type: 'camera', x: 11.7, z: -0.5, look: [4, -5], sweep: 0.75, period: 11, range: 10 },
    { type: 'camera', x: 3.7, z: -8.4, look: [0, -13], sweep: 0.6, period: 7, range: 6 },
    { type: 'breaker', x: -1.75, y: 0.5, z: -17.4 },
  ],
  tasks: ['slots', 'vault'],
};
