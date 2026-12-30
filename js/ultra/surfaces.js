// What things are made of, for the realistic renderer: how rough and how
// metallic, which kind of fine detail, and how long the fur.

export const KIND = { plain: 0, skin: 1, fur: 2, cloth: 3, wood: 4, metal: 5, glossy: 6, eye: 7, hair: 8, leather: 9, food: 10, leaf: 11, stone: 12, garment: 13 };

// [roughness, metalness, kind, fur length in metres]
export const SURFACES = {
  plain: [0.68, 0, KIND.plain, 0],
  skin: [0.5, 0, KIND.skin, 0],
  fur: [0.82, 0, KIND.fur, 0.028],
  furShort: [0.8, 0, KIND.fur, 0.011],
  furFace: [0.78, 0, KIND.fur, 0.0065],
  furLong: [0.85, 0, KIND.fur, 0.055],
  hair: [0.5, 0, KIND.hair, 0.009],
  cloth: [0.86, 0, KIND.cloth, 0],
  silk: [0.4, 0, KIND.cloth, 0],
  garment: [0.82, 0, KIND.garment, 0], // real clothes: they have their own folds
  leather: [0.38, 0, KIND.leather, 0],
  wood: [0.36, 0, KIND.wood, 0],
  metal: [0.28, 1, KIND.metal, 0],
  gold: [0.2, 1, KIND.metal, 0],
  glossy: [0.12, 0, KIND.glossy, 0],
  eye: [0.03, 0, KIND.eye, 0],
  wet: [0.16, 0, KIND.glossy, 0],
  food: [0.42, 0, KIND.food, 0],
  leaf: [0.55, 0, KIND.leaf, 0],
  stone: [0.6, 0, KIND.stone, 0],
};

// Most colours in the game only ever mean one material.
const BY_COLOR = new Map(Object.entries({
  gold: [0xffc93c, 0xd9a93c, 0xc9973c, 0xe8b95a, 0xffd966, 0xffd86b, 0xd99a1f, 0xe8c25a, 0xffc62e, 0xd9b45b],
  metal: [0xd5dae6, 0x8b8f99, 0x9aa2b1, 0x7d8594, 0xaab2c4, 0x9a96a6, 0x6a7180, 0x22222a],
  glossy: [0xf4f4f8, 0xfdfbf4, 0xfdfbf0, 0x17171c, 0x2d8a4e, 0x1f5c33, 0x2f7fd6, 0xbfe6f2, 0xfdf6ee, 0x6fa8a0, 0x5c8f88, 0x3c3a40],
  wood: [0x6b4226, 0x4a2f1c, 0x7a4a2a, 0x5a3418, 0x8a6a3c, 0x8a6a48, 0x6b4a2a, 0x9a7a4a, 0x3a2a1a, 0x2b1c10, 0x5a3a20, 0x6a3f35, 0x54302a, 0x6b3b3b, 0x3a1f2a],
  leaf: [0x3f8a4a, 0x4f8a3a, 0x3f7a2a],
  cloth: [0x9b2f4f, 0x7a1f4f, 0x5e1540, 0xb03a48, 0x8e2d46, 0x1f6b40, 0xf4efe6, 0xf4efe0, 0xfdf6e3],
  stone: [0x888888, 0x6b6f7a, 0xece2c6, 0xd8cda8, 0xe8e4f0],
}).flatMap(([name, colors]) => colors.map((color) => [color, name])));

export const surfaceFor = (color) => BY_COLOR.get(color) || 'plain';

// Say what a whole model is made of: `rules` by colour, then `otherwise` (or,
// without one, what the colour usually means). Parts already marked keep it.
export function madeOf(root, rules = {}, otherwise = null) {
  root.traverse((o) => {
    if (!o.isMesh || o.userData.surface) return;
    const color = o.material.color?.getHex();
    o.userData.surface = rules[color] || (otherwise && !BY_COLOR.has(color) ? otherwise : surfaceFor(color));
  });
}
