import { describe, it, expect } from 'vitest';
import { SHARED_VERSION } from '../index.js';

describe('shared package smoke test', () => {
  it('exports SHARED_VERSION string', () => {
    expect(typeof SHARED_VERSION).toBe('string');
    expect(SHARED_VERSION.length).toBeGreaterThan(0);
  });
});

