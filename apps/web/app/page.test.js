import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('root entry', () => {
  it('routes into the commerce command centre', () => {
    const page = readFileSync(new URL('./page.tsx', import.meta.url), 'utf8');
    assert.match(page, /redirect\('\/commerce-intelligence'\)/);
    assert.doesNotMatch(page, /mock|illustrative/i);
  });
});
