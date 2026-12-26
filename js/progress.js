// The crew's savings, upgrades, black market, wardrobe and each raccoon's own
// pockets. Pure data and functions, shared by the host (who is in charge of it)
// and the clubhouse screens.
import { QUESTS, QUEST_SLOTS } from './quests.js';

export const UPGRADES = {
  spine: { name: 'Chiropractor', desc: 'The guy wobbles noticeably less.', costs: [350, 700, 1200] },
  paws: { name: 'Extendo-Paws', desc: 'Arms reach further.', costs: [450, 900] },
  knees: { name: 'Soundproof Knees', desc: 'Talking knees are less suspicious.', costs: [350, 750] },
  sneakers: { name: 'Sneaky Sneakers', desc: 'Walk faster, shrug off bumps.', costs: [450, 800] },
  charm: { name: 'Human Lessons', desc: 'All suspicion builds more slowly.', costs: [550, 1100, 1800] },
  fence: { name: 'A Guy Who Knows A Guy', desc: 'Loot sells for 15% more.', costs: [500, 1000, 1700] },
  belly: { name: 'Second Stomach', desc: 'Food is worth 35% more.', costs: [400, 800] },
  hide: { name: 'Thick Fur', desc: 'Raccoons survive one more swat.', costs: [450, 900] },
  tape: { name: 'Duct Tape', desc: 'The tail pops out half as often.', costs: [500] },
  stopwatch: { name: 'Stolen Stopwatch', desc: 'The party lasts 30 seconds longer.', costs: [400, 800] },
  scanner: { name: 'Police Scanner', desc: 'Animal control takes 12s longer to arrive.', costs: [350, 700] },
  legs: { name: 'Springy Paws', desc: 'Loose raccoons run faster and jump higher.', costs: [350, 700] },
  silver: { name: 'Silver Tongue', desc: 'More time to reply, and good answers calm more.', costs: [400, 800] },
  sticky: { name: 'Sticky Paws', desc: 'Grabbing is easier and things slip less.', costs: [400, 750] },
  core: { name: 'Neck Workouts', desc: 'The head can lean much harder to save a fall.', costs: [400, 800] },
  hairpin: { name: 'Hairpin', desc: 'Crated raccoons can pick the lock themselves.', costs: [500, 900] },
  alibi: { name: 'Rock-Solid Alibi', desc: 'Once a night, getting busted is forgiven.', costs: [1200] },
  haggle: { name: 'Haggling', desc: 'Black market items cost 15% less.', costs: [400, 700] },
  union: { name: 'Union Rep', desc: 'Bad nights pay 75% instead of half.', costs: [600] },
  showbiz: { name: 'Showbiz', desc: 'Objectives and party games pay 25% more.', costs: [450, 900] },
};
export const OFFERS = 3; // upgrades on the bench each visit

export const GADGETS = {
  banana: { name: 'Banana Peel', desc: 'Drop it. Watch a rich person fly.', cost: 40 },
  stink: { name: 'Stink Bomb', desc: 'Guests flee and cannot see through it.', cost: 60 },
  mouse: { name: 'Wind-up Mouse', desc: 'Everybody stops to deal with the mouse.', cost: 70 },
  moustache: { name: 'Spare Moustache', desc: 'Instantly far less suspicious.', cost: 110 },
};
export const POCKETS = 3; // items one raccoon can carry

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

// Worn by your own raccoon, bought with quest points.
export const FLAIR = {
  shades: { name: 'Cool Shades', cost: 3 },
  bow: { name: 'Tiny Bow Tie', cost: 3 },
  cap: { name: 'Backwards Cap', cost: 5 },
  chain: { name: 'Gold Chain', cost: 7 },
  flowers: { name: 'Flower Crown', cost: 7 },
  wings: { name: 'Fairy Wings', cost: 11 },
  halo: { name: 'Halo', cost: 15 },
  royal: { name: 'Royal Crown', cost: 22 },
};

export const newCampaign = () => ({
  night: 1, bank: 0,
  venue: '', last: '', // tonight's gig and the previous one
  upgrades: {}, offers: [], taken: [], quests: [], // what's on offer this visit
  hats: ['fedora'], coats: ['tan'], hat: 'fedora', coat: 'tan',
  crew: {}, // one profile per raccoon name
});

export const newProfile = () => ({ pockets: [], points: 0, flair: [], worn: '', quests: [] });
export const profileKey = (name) => `@${String(name).toLowerCase().slice(0, 16)}`;

const count = (v, max = 1e7) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
const known = (list, catalog, max) => (Array.isArray(list) ? list : [])
  .filter((id) => typeof id === 'string' && Object.hasOwn(catalog, id))
  .slice(0, max);

function cleanProfile(raw) {
  const p = newProfile();
  p.pockets = known(raw?.pockets, GADGETS, POCKETS);
  p.points = count(raw?.points, 9999);
  p.flair = [...new Set(known(raw?.flair, FLAIR, 40))];
  if (p.flair.includes(raw?.worn)) p.worn = raw.worn;
  for (const q of Array.isArray(raw?.quests) ? raw.quests.slice(0, QUEST_SLOTS) : []) {
    if (Object.hasOwn(QUESTS, q?.id)) p.quests.push({ id: q.id, n: count(q.n, 99), done: !!q.done });
  }
  return p;
}

// Saved data comes from the browser's storage: keep only what makes sense.
export function cleanCampaign(raw) {
  const c = newCampaign();
  if (!raw || typeof raw !== 'object') return c;
  c.night = Math.max(1, count(raw.night, 999));
  c.bank = count(raw.bank);
  if (typeof raw.venue === 'string') c.venue = raw.venue;
  if (typeof raw.last === 'string') c.last = raw.last;
  for (const [id, u] of Object.entries(UPGRADES)) {
    const level = count(raw.upgrades?.[id], u.costs.length);
    if (level) c.upgrades[id] = level;
  }
  c.offers = known(raw.offers, UPGRADES, OFFERS);
  c.taken = known(raw.taken, UPGRADES, OFFERS);
  c.quests = known(raw.quests, QUESTS, 8);
  for (const [list, pick, catalog] of [['hats', 'hat', HATS], ['coats', 'coat', COATS]]) {
    for (const id of known(raw[list], catalog, 40)) if (!c[list].includes(id)) c[list].push(id);
    if (c[list].includes(raw[pick])) c[pick] = raw[pick];
  }
  const crew = raw.crew && typeof raw.crew === 'object' ? Object.entries(raw.crew) : [];
  for (const [key, value] of crew.filter(([k]) => k.startsWith('@')).slice(-40)) c.crew[key] = cleanProfile(value);
  // Saves from before pockets held a shared pile of gadgets: give the money back.
  for (const id of Object.keys(GADGETS)) c.bank += count(raw.gadgets?.[id], 30) * 20;
  return c;
}

export const gadgetPrice = (c, id) => Math.round((GADGETS[id].cost * modifiers(c.upgrades).haggle) / 5) * 5;

// Price of the next purchase, or null if it cannot be bought right now.
// `me` is the buying raccoon's profile (items, flair and quests are personal).
export function priceOf(c, kind, id, me = newProfile()) {
  const has = (catalog) => Object.hasOwn(catalog, id);
  if (kind === 'upgrade' && has(UPGRADES)) {
    if (!c.offers.includes(id) || c.taken.includes(id)) return null;
    return UPGRADES[id].costs[c.upgrades[id] || 0] ?? null;
  }
  if (kind === 'gadget' && has(GADGETS)) return me.pockets.length >= POCKETS ? null : gadgetPrice(c, id);
  if (kind === 'hat' && has(HATS)) return c.hats.includes(id) ? null : HATS[id].cost;
  if (kind === 'coat' && has(COATS)) return c.coats.includes(id) ? null : COATS[id].cost;
  if (kind === 'flair' && has(FLAIR)) return me.flair.includes(id) ? null : FLAIR[id].cost;
  if (kind === 'quest' && has(QUESTS)) {
    const full = me.quests.length >= QUEST_SLOTS || me.quests.some((q) => q.id === id);
    return !c.quests.includes(id) || full ? null : QUESTS[id].cost;
  }
  return null;
}

// Flair costs the raccoon's own points; everything else comes out of the crew stash.
export const fundsFor = (c, kind, me) => (kind === 'flair' ? me.points : c.bank);

export function buy(c, kind, id, me = newProfile()) {
  const price = priceOf(c, kind, id, me);
  if (price === null || price > fundsFor(c, kind, me)) return false;
  if (kind === 'flair') me.points -= price;
  else c.bank -= price;
  if (kind === 'upgrade') {
    c.upgrades[id] = (c.upgrades[id] || 0) + 1;
    c.taken.push(id);
  } else if (kind === 'gadget') me.pockets.push(id);
  else if (kind === 'flair') {
    me.flair.push(id);
    me.worn = id;
  } else if (kind === 'quest') me.quests.push({ id, n: 0, done: false });
  else {
    c[`${kind}s`].push(id);
    c[kind] = id;
  }
  return true;
}

export function equip(c, kind, id, me = newProfile()) {
  if (kind === 'flair') {
    if (id && !me.flair.includes(id)) return false;
    me.worn = id || '';
    return true;
  }
  if ((kind !== 'hat' && kind !== 'coat') || !c[`${kind}s`].includes(id)) return false;
  c[kind] = id;
  return true;
}

// A fresh handful of upgrades for the bench.
export const rollOffers = (c, random) => random
  .shuffle(Object.keys(UPGRADES).filter((id) => (c.upgrades[id] || 0) < UPGRADES[id].costs.length))
  .slice(0, OFFERS);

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
    loot: 1 + 0.15 * l('fence'),
    food: 1 + 0.35 * l('belly'),
    hits: l('hide'),
    tail: l('tape') ? 2 : 1,
    seconds: 30 * l('stopwatch'),
    panic: 12 * l('scanner'),
    hustle: 1 + 0.1 * l('legs'),
    replyTime: 4 * l('silver'),
    calm: 1 + 0.4 * l('silver'),
    grip: l('sticky'),
    lean: 1 + 0.35 * l('core'),
    hairpin: [0, 35, 20][l('hairpin')] || 0, // seconds to pick the crate, 0 = never
    alibi: l('alibi'),
    haggle: 1 - 0.15 * l('haggle'),
    union: l('union'),
    showbiz: 1 + 0.25 * l('showbiz'),
  };
}
