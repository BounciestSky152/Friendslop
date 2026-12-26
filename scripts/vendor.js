// Copies the browser builds of our libraries into vendor/ so the game can be
// served as plain static files (e.g. GitHub Pages) with no build step.
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('vendor/fonts', { recursive: true });
const files = [
  ['node_modules/three/build/three.module.js', 'vendor/three.module.js'],
  ['node_modules/three/build/three.core.js', 'vendor/three.core.js'],
  ['node_modules/three/LICENSE', 'vendor/three.LICENSE'],
  ['node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs', 'vendor/rapier.mjs'],
  ['node_modules/@dimforge/rapier3d-compat/LICENSE', 'vendor/rapier.LICENSE'],
  ['node_modules/peerjs/dist/peerjs.min.js', 'vendor/peerjs.min.js'],
  ['node_modules/peerjs/LICENSE', 'vendor/peerjs.LICENSE'],
  ...[500, 600, 700].map((w) => [`node_modules/@fontsource/fredoka/files/fredoka-latin-${w}-normal.woff2`, `vendor/fonts/fredoka-${w}.woff2`]),
  ['node_modules/@fontsource/fredoka/LICENSE', 'vendor/fonts/fredoka.LICENSE'],
];
for (const [from, to] of files) copyFileSync(from, to);
console.log(`vendored ${files.length} files`);
