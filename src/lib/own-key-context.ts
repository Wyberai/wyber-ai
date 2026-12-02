// Runs one request with the person's own Claude key. Every call the build makes through the shared Claude client during that
// request then uses their key, without threading a client through thousands of lines. Outside such a request the shared client is
// the platform's own, as before. There is deliberately NO fallback from their key to ours: if theirs fails the build stops, so the
// platform never pays for work the person chose to pay for themselves.
//
// Server only.

import { AsyncLocalStorage } from 'node:async_hooks'
import Anthropic from '@anthropic-ai/sdk'

interface Store { client: Anthropic }
const als = new AsyncLocalStorage<Store>()

/** Run `fn` with `key` as the Claude key for everything it awaits. */
export function runWithOwnKey<T>(key: string, fn: () => T, make: (key: string) => Anthropic = k => new Anthropic({ apiKey: k })): T {
  return als.run({ client: make(key) }, fn)
}

/** True while the current request is running on the person's own key. */
export const ownKeyInUse = (): boolean => als.getStore() !== undefined

/** A client that behaves as `platform` unless the current request runs on someone's own key. */
export function ownKeyAware(platform: Anthropic): Anthropic {
  return new Proxy(platform, {
    get(target, prop) { return Reflect.get(als.getStore()?.client ?? target, prop) },
  })
}
