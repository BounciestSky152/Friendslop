// Draws the home-screen icons (needs Playwright):  node scripts/icons.js
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const svg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#2a1630"/>
  <path d="M20 100 L28 66 L50 80 L72 66 L80 100 Z" fill="#b8935a"/>
  <path d="M28 66 L50 80 L40 92 Z M72 66 L50 80 L60 92 Z" fill="#8a6a3c"/>
  <circle cx="28" cy="36" r="11" fill="#8a8f9c"/><circle cx="72" cy="36" r="11" fill="#8a8f9c"/>
  <ellipse cx="50" cy="52" rx="30" ry="23" fill="#8a8f9c"/>
  <ellipse cx="38" cy="50" rx="12" ry="8" fill="#2b2a33" transform="rotate(18 38 50)"/>
  <ellipse cx="62" cy="50" rx="12" ry="8" fill="#2b2a33" transform="rotate(-18 62 50)"/>
  <circle cx="39" cy="49" r="4" fill="#fff"/><circle cx="61" cy="49" r="4" fill="#fff"/>
  <circle cx="39.6" cy="49.5" r="2" fill="#111"/><circle cx="60.4" cy="49.5" r="2" fill="#111"/>
  <ellipse cx="50" cy="64" rx="11" ry="8" fill="#e4e2dc"/><circle cx="50" cy="61" r="3.5" fill="#14131a"/>
  <path d="M50 67 Q42 72 35 66 Q42 66 50 67 Q58 66 65 66 Q58 72 50 67Z" fill="#4a2c17"/>
  <rect x="21" y="27" width="58" height="6" rx="3" fill="#4b3b2e"/>
  <path d="M33 28 L36 10 Q50 6 64 10 L67 28 Z" fill="#4b3b2e"/><rect x="34" y="22" width="32" height="5" fill="#1c1c22"/>
</svg>`;

mkdirSync('assets', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [180, 192, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}</style>${svg(size)}`);
  await page.screenshot({ path: `assets/icon-${size}.png` });
}
await browser.close();
console.log('icons written to assets/');
