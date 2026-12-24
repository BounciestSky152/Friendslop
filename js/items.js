// Everything at the party that can be grabbed, eaten, pocketed or broken.
//   kind: 'food' (bite it), 'loot' (pocket it), 'prop' (just chaos)
//   size: [width, height, depth] of the collision shape
//   fragile: speed change (m/s) that destroys it (omitted = unbreakable)
export const ITEMS = {
  shrimp:      { name: 'Jumbo Shrimp', kind: 'food', value: 12, mass: 0.3, shape: 'box', size: [0.2, 0.12, 0.14] },
  cupcake:     { name: 'Cupcake', kind: 'food', value: 15, mass: 0.3, shape: 'cylinder', size: [0.18, 0.2, 0.18] },
  cheese:      { name: 'Fancy Cheese', kind: 'food', value: 35, mass: 2, shape: 'cylinder', size: [0.42, 0.2, 0.42] },
  turkey:      { name: 'Entire Turkey', kind: 'food', value: 55, mass: 5, shape: 'box', size: [0.55, 0.32, 0.4] },
  cake:        { name: 'The Cake', kind: 'food', value: 70, mass: 6, shape: 'cylinder', size: [0.56, 0.45, 0.56], fragile: 3.4 },
  punch:       { name: 'Fruit Punch', kind: 'food', value: 10, mass: 0.5, shape: 'cylinder', size: [0.14, 0.22, 0.14], fragile: 2.6 },

  spoon:       { name: 'Silver Spoon', kind: 'loot', value: 20, mass: 0.2, shape: 'box', size: [0.28, 0.07, 0.1] },
  wallet:      { name: "Someone's Wallet", kind: 'loot', value: 60, mass: 0.4, shape: 'box', size: [0.24, 0.09, 0.18] },
  watch:       { name: 'Pocket Watch', kind: 'loot', value: 80, mass: 0.3, shape: 'cylinder', size: [0.18, 0.07, 0.18] },
  candlestick: { name: 'Candlestick', kind: 'loot', value: 90, mass: 3, shape: 'cylinder', size: [0.2, 0.5, 0.2] },
  goldduck:    { name: 'Golden Duck', kind: 'loot', value: 130, mass: 4, shape: 'box', size: [0.3, 0.32, 0.36] },
  trophy:      { name: 'Golf Trophy', kind: 'loot', value: 160, mass: 6, shape: 'cylinder', size: [0.3, 0.5, 0.3] },
  necklace:    { name: 'Pearl Necklace', kind: 'loot', value: 220, mass: 0.3, shape: 'box', size: [0.26, 0.08, 0.26] },
  diamond:     { name: 'THE DIAMOND', kind: 'loot', value: 700, mass: 2, shape: 'box', size: [0.24, 0.26, 0.24] },

  vase:        { name: 'Priceless Vase', kind: 'prop', value: 0, mass: 3, shape: 'cylinder', size: [0.34, 0.55, 0.34], fragile: 2.4 },
  plate:       { name: 'Plate', kind: 'prop', value: 0, mass: 0.4, shape: 'cylinder', size: [0.34, 0.05, 0.34], fragile: 2.8 },
  bottle:      { name: 'Bottle', kind: 'prop', value: 0, mass: 1, shape: 'cylinder', size: [0.14, 0.4, 0.14], fragile: 3 },
  chair:       { name: 'Chair', kind: 'prop', value: 0, mass: 5, shape: 'box', size: [0.5, 0.9, 0.5] },
  table:       { name: 'Cocktail Table', kind: 'prop', value: 0, mass: 9, shape: 'cylinder', size: [0.7, 0.95, 0.7] },
  trashcan:    { name: 'Trash Can', kind: 'prop', value: 0, mass: 4, shape: 'cylinder', size: [0.6, 0.85, 0.6] },
  ball:        { name: 'Balloon Ball', kind: 'prop', value: 0, mass: 0.3, shape: 'ball', size: [0.5, 0.5, 0.5] },
};
