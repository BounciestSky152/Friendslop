// Turns a venue plus a seed into the collision boxes and loot for one night.
import { rng } from './util.js';
import { ITEMS } from './items.js';
import { venueById } from './venues/index.js';
import { shell, ALLEY } from './venues/shell.js';

export * from './venues/shell.js';

export const roomAt = (rooms, x, z) =>
  rooms.find((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) || null;

export function buildLevel(venueId, seed) {
  const venue = venueById(venueId);
  const random = rng(seed);
  const solids = [];
  if (!venue.den) shell(solids);
  venue.build(solids);

  const items = [];
  const add = (type, x, z, base) => {
    items.push({ type, x, y: base + ITEMS[type].size[1] / 2 + 0.005, z });
  };
  // Not every valuable shows up every night.
  for (const [type, x, z, base] of venue.spots) {
    const keep = ITEMS[type].kind !== 'loot' || venue.always.includes(type) || random() < 0.8;
    if (keep) add(type, x, z, base);
  }
  for (const [x, z, toppings] of venue.tables) {
    add('table', x, z, 0);
    toppings.forEach((type, i) => add(type, x + (i - (toppings.length - 1) / 2) * 0.28, z, 0.96));
  }
  for (const [x, z] of venue.chairs) add('chair', x, z, 0);

  return { venue, seed, solids, items, rooms: venue.den ? venue.rooms : [ALLEY, ...venue.rooms] };
}
