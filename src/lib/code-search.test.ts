import { describe, it, expect } from 'vitest';
import { searchFiles } from './code-search';

const files = { 'src/b.ts': { content: 'const Menu = 1\nconst other = 2' }, 'src/a.tsx': { content: 'x\r\n<p>01 / Menu</p>' }, 'src/empty.ts': {} };

describe('searchFiles', () => {
  it('finds lines in every file, case-insensitively, in file order, with 1-based line numbers', () => {
    expect(searchFiles(files, 'menu')).toEqual([
      { path: 'src/a.tsx', line: 2, text: '<p>01 / Menu</p>' },
      { path: 'src/b.ts', line: 1, text: 'const Menu = 1' },
    ]);
  });
  it('ignores a query under 2 characters and files with no content', () => {
    expect(searchFiles(files, 'm')).toEqual([]);
    expect(searchFiles(files, '  ')).toEqual([]);
  });
  it('stops at the limit', () => {
    expect(searchFiles(files, 'const', 1)).toHaveLength(1);
  });
});
