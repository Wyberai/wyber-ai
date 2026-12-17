// fetch() for addresses a user typed in, used to reach their MCP servers. Only https on the normal port, only public
// internet addresses (checked on the address actually connected to, so a name cannot change between check and use),
// no redirects, and limits on time and size. Server only.

import https from 'node:https'
import { lookup as dnsLookup } from 'node:dns'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { Readable } from 'node:stream'

const MAX_BYTES = 1_000_000
const TIMEOUT_MS = 15_000

const blocked4 = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) {
  blocked4.addSubnet(net, bits, 'ipv4')
}
// For IPv6 only ordinary global addresses are allowed, minus the ranges that carry an IPv4 address inside them.
const global6 = new BlockList()
global6.addSubnet('2000::', 3, 'ipv6')
const tunnel6 = new BlockList()
tunnel6.addSubnet('2002::', 16, 'ipv6')
tunnel6.addSubnet('2001::', 23, 'ipv6')
tunnel6.addSubnet('2001:db8::', 32, 'ipv6')

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked4.check(address, 'ipv4')
  if (family === 6) return global6.check(address, 'ipv6') && !tunnel6.check(address, 'ipv6')
  return false
}

/** The address as a URL, or a plain-language reason it cannot be used. */
export function checkServerUrl(raw: string): URL | string {
  let url: URL
  try { url = new URL(raw.trim()) } catch { return 'That is not a web address.' }
  if (url.protocol !== 'https:') return 'The address must start with https://'
  if (url.port && url.port !== '443') return 'Only the normal https port can be used.'
  if (url.username || url.password) return 'Put the token in the token box, not in the address.'
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || /\.(local|internal|localhost)$/i.test(host) || !host.includes('.') && !isIP(host)) return 'That address is not on the public internet.'
  if (isIP(host) && !isPublicAddress(host)) return 'That address is not on the public internet.'
  return url
}

export const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    const done = callback as (e: NodeJS.ErrnoException | null, a?: unknown, f?: number) => void
    if (error) return done(error)
    if (!addresses.length || addresses.some(a => !isPublicAddress(a.address))) return done(new Error('That address is not on the public internet.'))
    return (options as { all?: boolean }).all ? done(null, addresses) : done(null, addresses[0].address, addresses[0].family)
  })
}

export async function guardedFetch(input: string | URL, init: RequestInit = {}, timeoutMs: number = TIMEOUT_MS): Promise<Response> {
  const url = checkServerUrl(String(input))
  if (typeof url === 'string') throw new Error(url)
  const headers = Object.fromEntries(new Headers(init.headers).entries())
  const body = typeof init.body === 'string' ? init.body : undefined
  if (body !== undefined) headers['content-length'] = String(Buffer.byteLength(body))
  const timeout = AbortSignal.timeout(timeoutMs)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout

  return new Promise<Response>((resolve, reject) => {
    const request = https.request(url, { method: init.method ?? 'GET', headers, lookup: publicOnlyLookup, signal }, incoming => {
      const status = incoming.statusCode ?? 502
      if (status >= 300 && status < 400) { incoming.destroy(); return reject(new Error('The server tried to redirect the request, which is not allowed.')) }
      let received = 0
      incoming.on('data', (chunk: Buffer) => { received += chunk.length; if (received > MAX_BYTES) incoming.destroy(new Error('The server sent too much data.')) })
      const answer = new Headers()
      for (const [name, value] of Object.entries(incoming.headers)) if (value !== undefined) answer.set(name, Array.isArray(value) ? value.join(', ') : value)
      const empty = status === 204 || status === 205 || init.method === 'HEAD'
      if (empty) incoming.resume()
      resolve(new Response(empty ? null : (Readable.toWeb(incoming) as ReadableStream), { status, headers: answer }))
    })
    request.on('error', reject)
    request.end(body)
  })
}
