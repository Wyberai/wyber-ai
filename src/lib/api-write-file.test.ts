import { describe, it, expect } from 'vitest';
import { badWritePath, checkWrite, languageForPath, sha1 } from './api-write-file';

describe('badWritePath', () => {
  it('accepts normal project paths', () => { expect(badWritePath('src/App.tsx')).toBeNull(); expect(badWritePath('docs/wyber/HANDOVER.md')).toBeNull(); });
  it('refuses escapes, absolute paths, secrets and git', () => {
    for (const p of ['../x', 'a/../b', '/etc/x', 'C:\\x', '.env', 'src/.env.local', '.git/config', 'node_modules/a/b.js', 'k.pem', '']) expect(badWritePath(p), p).not.toBeNull();
  });
});
describe('checkWrite', () => {
  it('lets a new file through and refuses an oversize one', () => {
    expect(checkWrite(undefined, undefined, 'x').ok).toBe(true);
    expect(checkWrite(undefined, undefined, 'x'.repeat(300_001)).ok).toBe(false);
  });
  it('needs the hash of what was pulled to replace an existing file', () => {
    expect(checkWrite('old', undefined, 'new').ok).toBe(false);
    expect(checkWrite('old', sha1('old'), 'new').ok).toBe(true);
  });
  it('refuses when the stored file changed since the pull', () => {
    const r = checkWrite('someone else edited', sha1('old'), 'mine');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/changed in WyberAi/);
  });
});
describe('languageForPath', () => { it('maps known extensions', () => { expect(languageForPath('a/b.tsx')).toBe('typescript'); expect(languageForPath('x.unknown')).toBe('plaintext'); }); });
