import { describe, it, expect } from 'vitest';
import { checkApp, downMessage, isUp } from './app-uptime';

const reply = (status: number) => (async () => new Response('', { status })) as unknown as typeof fetch;

describe('app uptime', () => {
  it('counts 2xx and 3xx as up, errors and no answer as down', () => {
    expect(isUp(200)).toBe(true); expect(isUp(302)).toBe(true);
    expect(isUp(404)).toBe(false); expect(isUp(500)).toBe(false); expect(isUp(null)).toBe(false);
  });
  it('says which kind of failure it saw', () => {
    expect(downMessage(null)).toMatch(/did not answer/);
    expect(downMessage(503)).toMatch(/HTTP 503/);
  });
  it('is up on the first good answer and does not retry', async () => {
    let calls = 0;
    const f = (async () => { calls++; return new Response('', { status: 200 }); }) as unknown as typeof fetch;
    expect(await checkApp('https://x', f, 2, 0)).toBe(200);
    expect(calls).toBe(1);
  });
  it('retries once, so a single slow answer is forgiven', async () => {
    let calls = 0;
    const f = (async () => { calls++; if (calls === 1) throw new Error('timeout'); return new Response('', { status: 200 }); }) as unknown as typeof fetch;
    expect(await checkApp('https://x', f, 2, 0)).toBe(200);
  });
  it('reports the last status when both tries fail', async () => {
    expect(await checkApp('https://x', reply(500), 2, 0)).toBe(500);
    expect(await checkApp('https://x', (async () => { throw new Error('x'); }) as unknown as typeof fetch, 2, 0)).toBeNull();
  });
});
