// The raccoons' own place, between heists: a yard out the back where they shop,
// dress up, take quests and pile into the pipe to go and do it all again.
import { wall, box } from './shell.js';

export default {
  id: 'clubhouse',
  name: 'The Raccoon Clubhouse',
  den: true, // no house, no guests, no alley
  rooms: [{ name: 'Clubhouse', minX: -7, maxX: 7, minZ: -6, maxZ: 6, floor: 0x8a6a48, style: 'planks', outdoor: true }],
  theme: {
    sky: 0x141433, wall: 0x6a5a7a, wainscot: 0x4a3a2a, trim: 0xffc62e, ceiling: 0x3a2a4a, exposure: 1.45,
    lamps: [[-4.6, 2.6, -3.6, 0xffd9a0, 8], [4.6, 2.6, -3.6, 0xff9ecb, 8], [-5, 2.4, 2, 0x9fd8ff, 6], [5, 2.4, 2, 0xc8a0ff, 7], [0, 2.8, 4.4, 0x8dff9a, 6], [0, 2.9, -1, 0xffe2b0, 9]],
    chandeliers: [],
  },
  build(s) {
    wall(s, 'x', -6, -7, 7, [], 2.4, 'fence');
    wall(s, 'x', 6, -7, 7, [], 2.4, 'fence');
    wall(s, 'z', -7, -6, 6, [], 2.4, 'fence');
    wall(s, 'z', 7, -6, 6, [], 2.4, 'fence');
    s.push(box(-6.2, -3.4, -5.7, -4.9, 0.8, 'workbench'));
    s.push(box(3.4, 6.2, -5.7, -4.9, 0.9, 'stall'));
    s.push(box(-6.85, -6.25, 0.2, 3.0, 1.6, 'rack'));
    s.push(box(5.9, 6.75, 0.9, 2.5, 0.55, 'throne'));
    s.push(box(-6.4, -4.4, 4.7, 5.8, 0.45, 'sofa'));
    s.push(box(-1, 1, 5.6, 5.9, 2, 'pipe')); // the getaway pipe's mouth
    s.push(box(2.2, 3.4, -0.4, 0.8, 0.35, 'crate'));
  },
  // Where business gets done: walk up and press E.
  posts: {
    bench: { x: -4.8, z: -4.3, label: 'upgrades' },
    market: { x: 4.8, z: -4.3, label: 'black market' },
    wardrobe: { x: -5.5, z: 1.6, label: 'dress up' },
    quests: { x: 5.0, z: 1.7, label: 'quests' },
    exit: { x: 0, z: 4.5, label: 'the heist', radius: 1.5 },
  },
  spots: [
    ['ball', 1.4, -1.6, 0], ['ball', -1.8, -0.9, 0], ['trashcan', 6.3, -2.2, 0], ['trashcan', -6.3, -2.6, 0],
    ['bottle', -3.7, -5.2, 0.8], ['duck', 3.7, -5.2, 0.9], ['ball', 2.8, 0.2, 0.35], ['bone', -5.4, 5.1, 0.45],
  ],
  tables: [], chairs: [], always: [], hangouts: [], stations: [], tasks: [], dance: null,
};
