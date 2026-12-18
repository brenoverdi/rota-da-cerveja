import { describe, expect, it } from 'vitest';
import { getAllowedOrigins } from '../../src/config/cors-origins';

describe('local CORS defaults', () => {
  it('allows the configured Vite origin on port 3000', () => {
    expect(getAllowedOrigins(undefined)).toContain('http://localhost:3000');
  });

  it('continues to honor an explicit comma-separated frontend allowlist', () => {
    expect(getAllowedOrigins('https://app.example,http://localhost:3000')).toEqual([
      'https://app.example',
      'http://localhost:3000',
    ]);
  });
});
