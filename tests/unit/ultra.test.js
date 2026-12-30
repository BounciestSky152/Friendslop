import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ITEMS } from '../../js/items.js';
import { VENUES } from '../../js/venues/index.js';
import { REAL_ITEMS } from '../../js/ultra/items.js';
import { sitter } from '../../js/ultra/portraits.js';

test('every piece of food and loot has a realistic version', () => {
  const missing = Object.entries(ITEMS).filter(([type, item]) => item.kind !== 'prop' && !REAL_ITEMS.includes(type)).map(([type]) => type);
  assert.deepEqual(missing, []);
});

test('every portrait in every venue has somebody to paint', () => {
  for (const { id: venue } of VENUES) {
    for (let i = 0; i < 5; i++) {
      const id = sitter(venue, i);
      assert.ok(existsSync(new URL(`../../assets/people/${id}.bin`, import.meta.url)), `${venue} portrait ${i}: ${id}`);
    }
  }
});
