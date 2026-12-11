import { describe, it, expect } from 'vitest';
import { errorHeadline } from './error-headline';

describe('errorHeadline', () => {
  it('prefers the line with a file and position', () => {
    expect(errorHeadline('Error: Build failed with 1 error:\nsrc/sections.tsx:196:60: ERROR: Unexpected "<"')).toBe('src/sections.tsx:196:60: ERROR: Unexpected "<"');
  });
  it('skips a generic header when there is no position', () => {
    expect(errorHeadline('Error: Build failed with 2 errors:\nCould not resolve "x"')).toBe('Could not resolve "x"');
  });
  it('handles empty input and long lines', () => {
    expect(errorHeadline(null)).toBe('');
    expect(errorHeadline('a'.repeat(300))).toHaveLength(140);
  });
});
