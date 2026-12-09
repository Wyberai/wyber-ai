import { describe, it, expect } from 'vitest'
import type Anthropic from '@anthropic-ai/sdk'
import { ownKeyAware, ownKeyInUse, runWithOwnKey } from './own-key-context'

const fake = (name: string) => ({ name, messages: { who: () => name } }) as unknown as Anthropic

describe('running a request on the person\'s own Claude key', () => {
  const platform = fake('platform')
  const aware = ownKeyAware(platform) as unknown as { name: string; messages: { who: () => string } }

  it('uses the platform client outside such a request', () => {
    expect(ownKeyInUse()).toBe(false)
    expect(aware.messages.who()).toBe('platform')
  })
  it('uses the person\'s client for everything inside the request, including after awaits', async () => {
    await runWithOwnKey('sk-ant-test', async () => {
      expect(ownKeyInUse()).toBe(true)
      expect(aware.messages.who()).toBe('own:sk-ant-test')
      await new Promise(r => setTimeout(r, 5))
      expect(aware.messages.who()).toBe('own:sk-ant-test')
      await Promise.all([1, 2].map(async () => { await Promise.resolve(); expect(aware.messages.who()).toBe('own:sk-ant-test') }))
    }, m => fake('own:' + m.key))
    expect(ownKeyInUse()).toBe(false)
    expect(aware.messages.who()).toBe('platform')
  })
  it('keeps two requests apart, each on its own key', async () => {
    const run = (k: string) => runWithOwnKey(k, async () => { await new Promise(r => setTimeout(r, k === 'a' ? 10 : 1)); return aware.messages.who() }, m => fake('own:' + m.key))
    expect(await Promise.all([run('a'), run('b')])).toEqual(['own:a', 'own:b'])
  })
})
