// The crew's savings, upgrades, gadgets and wardrobe. Pure data and functions,
// shared by the host (who is in charge of it) and the shop screen.

export const UPGRADES = {
  spine: { name: 'Chiropractor', desc: 'The guy wobbles noticeably less.', costs: [200, 400, 700] },
  paws: { name: 'Extendo-Paws', desc: 'Arms reach further.', costs: [250, 500] },
  knees: { name: 'Soundproof Knees', desc: 'Talking knees are less suspicious.', costs: [200, 450] },
  sneakers: { name: 'Sneaky Sneakers', desc: 'Walk faster, shrug off bumps.', costs: [250, 450] },
  charm: { name: 'Human Lessons', desc: 'All suspicion builds more slowly.', costs: [300, 600, 1000] },
  fence: { name: 'A Guy Who Knows A Guy', desc: 'Loot sells for 20% more.', costs: [300, 600, 1000] },
  belly: { name: 'Second Stomach', desc: 'Food is worth 50% more.', costs: [200, 400] },
  hide: { name: 'Thick Fur', desc: 'Raccoons survive one more swat.', costs: [250, 500] },
  tape: { name: 'Duct Tape', desc: 'The tail pops out half as often.', costs: [300] },
};

export const GADGETS = {
  banana: { name: 'Banana Peel', desc: 'Drop it. Watch a rich person fly. (x3)', cost: 60, pack: 3 },
  stink: { name: 'Stink Bomb', desc: 'Guests flee and cannot see through it. (x2)', cost: 90, pack: 2 },
  mouse: { name: 'Wind-up Mouse', desc: 'Everybody stops to deal with the mouse. (x2)', cost: 110, pack: 2 },
  moustache: { name: 'Spare Moustache', desc: 'Instantly far less suspicious. (x1)', cost: 120, pack: 1 },
};

export const HATS = {
  fedora: { name: 'Fedora', cost: 0 },
  cone: { name: 'Traffic Cone', cost: 100 },
  tophat: { name: 'Top Hat', cost: 150 },
  chef: { name: 'Chef Hat', cost: 200 },
  santa: { name: 'Santa Hat', cost: 200 },
  propeller: { name: 'Propeller Beanie', cost: 250 },
  plunger: { name: 'Plunger', cost: 300 },
  crown: { name: 'Crown', cost: 600 },
};

export const COATS = {
  tan: { name: 'Detective Tan', color: 0xb8935a, cost: 0 },
  plum: { name: 'Plum', color: 0x7a4a8f, cost: 150 },
  pink: { name: 'Hot Pink', color: 0xe85a9b, cost: 150 },
  lime: { name: 'Lime', color: 0x8ac93a, cost: 200 },
  noir: { name: 'Noir', color: 0x2c2c38, cost: 250 },
  gold: { name: 'Solid Gold', color: 0xe8b923, cost: 900 },
};

export const newCampaign = () => ({
  night: 1, bank: 0, venue: 'mansion',
  upgrades: {}, gadgets: {},
  hats: ['fedora'], coats: ['tan'], hat: 'fedora', coat: 'tan',
});

const count = (v, max = 1e7) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

// Saved data comes from the browser's storage: keep only what makes sense.
export function cleanCampaign(raw) {
  const c = newCampaign();
  if (!raw || typeof raw !== 'object') return c;
  c.night = Math.max(1, count(raw.night, 999));
  c.bank = count(raw.bank);
  if (typeof raw.venue === 'string') c.venue = raw.venue;
  for (const [id, u] of Object.entries(UPGRADES)) {
    const level = count(raw.upgrades?.[id], u.costs.length);
    if (level) c.upgrades[id] = level;
  }
  for (const id of Object.keys(GADGETS)) {
    const n = count(raw.gadgets?.[id], 99);
    if (n) c.gadgets[id] = n;
  }
  for (const [list, pick, catalog] of [['hats', 'hat', HATS], ['coats', 'coat', COATS]]) {
    for (const id of Array.isArray(raw[list]) ? raw[list] : []) {
      if (Object.hasOwn(catalog, id) && !c[list].includes(id)) c[list].push(id);
    }
    if (c[list].includes(raw[pick])) c[pick] = raw[pick];
  }
  return c;
}

// Price of the next purchase, or null if there is nothing left to buy.
export function priceOf(c, kind, id) {
  if (kind === 'upgrade' && Object.hasOwn(UPGRADES, id)) return UPGRADES[id].costs[c.upgrades[id] || 0] ?? null;
  if (kind === 'gadget' && Object.hasOwn(GADGETS, id)) return (c.gadgets[id] || 0) >= 20 ? null : GADGETS[id].cost;
  if (kind === 'hat' && Object.hasOwn(HATS, id)) return c.hats.includes(id) ? null : HATS[id].cost;
  if (kind === 'coat' && Object.hasOwn(COATS, id)) return c.coats.includes(id) ? null : COATS[id].cost;
  return null;
}

export function buy(c, kind, id) {
  const price = priceOf(c, kind, id);
  if (price === null || price > c.bank) return false;
  c.bank -= price;
  if (kind === 'upgrade') c.upgrades[id] = (c.upgrades[id] || 0) + 1;
  else if (kind === 'gadget') c.gadgets[id] = (c.gadgets[id] || 0) + GADGETS[id].pack;
  else {
    c[`${kind}s`].push(id);
    c[kind] = id;
  }
  return true;
}

export function equip(c, kind, id) {
  if ((kind !== 'hat' && kind !== 'coat') || !c[`${kind}s`].includes(id)) return false;
  c[kind] = id;
  return true;
}

// What the bought upgrades actually change.
export function modifiers(upgrades = {}) {
  const l = (id) => upgrades[id] || 0;
  return {
    stiffness: 2.2 * l('spine'),
    reach: 0.22 * l('paws'),
    kneeVoice: 1 - 0.35 * l('knees'),
    speed: 1 + 0.09 * l('sneakers'),
    bump: 1 - 0.25 * l('sneakers'),
    suspicion: 1 - 0.12 * l('charm'),
    loot: 1 + 0.2 * l('fence'),
    food: 1 + 0.5 * l('belly'),
    hits: l('hide'),
    tail: l('tape') ? 2 : 1,
  };
}
