// Runs one request with the person's own Claude key. Every call the build makes through the shared Claude client during that
// request then uses their key, without threading a client through thousands of lines. Outside such a request the shared client is
// the platform's own, as before. There is deliberately NO fallback from their key to ours: if theirs fails the build stops, so the
// platform never pays for work the person chose to pay for themselves.
//
// Server only.

import { AsyncLocalStorage } from 'node:async_hooks'
import Anthropic from '@anthropic-ai/sdk'
import { CHEAP_MODEL } from './models'
import { endpointFor, providerById, type OwnModel } from './own-model'
import { makeCompatClient } from './openai-compat-client'

interface Store { client: Anthropic }
const als = new AsyncLocalStorage<Store>()

/**
 * Claude with a model the person chose. Calls for the small helper model (naming, classifying) keep using it, since a bigger
 * model there only costs them more; everything else uses their choice.
 */
export function claudeWithModel(client: Anthropic, model: string): Anthropic {
  if (!model) return client
  const pick = (p: { model?: string }) => (p?.model === CHEAP_MODEL ? p : { ...p, model })
  const messages = new Proxy(client.messages, {
    get(target, prop) {
      const v = Reflect.get(target, prop)
      if (prop === 'create' || prop === 'stream') return (p: { model?: string }, ...rest: unknown[]) => (v as (...a: unknown[]) => unknown).call(target, pick(p), ...rest)
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
  return new Proxy(client, { get(target, prop) { return prop === 'messages' ? messages : Reflect.get(target, prop) } })
}

/** The client for a saved choice: Claude (optionally a chosen model) or any OpenAI-compatible service. */
export function clientFor(m: OwnModel): Anthropic {
  if (m.provider === 'anthropic') return claudeWithModel(new Anthropic({ apiKey: m.key }), m.model)
  const base = endpointFor(m)
  const provider = providerById(m.provider)
  if (!base || !provider || !m.model) throw new Error('The saved AI choice is incomplete.')
  return makeCompatClient({ baseUrl: base, key: m.key, model: m.model, tokensParam: provider.tokensParam }) as Anthropic
}

/** Run `fn` with the person's own AI (a plain string is a Claude key with our default model) for everything it awaits. */
export function runWithOwnKey<T>(own: string | OwnModel, fn: () => T, make?: (own: OwnModel) => Anthropic): T {
  const m: OwnModel = typeof own === 'string' ? { provider: 'anthropic', key: own, model: '' } : own
  return als.run({ client: (make ?? clientFor)(m) }, fn)
}

/** True while the current request is running on the person's own key. */
export const ownKeyInUse = (): boolean => als.getStore() !== undefined

/** A client that behaves as `platform` unless the current request runs on someone's own key. */
export function ownKeyAware(platform: Anthropic): Anthropic {
  return new Proxy(platform, {
    get(target, prop) { return Reflect.get(als.getStore()?.client ?? target, prop) },
  })
}
