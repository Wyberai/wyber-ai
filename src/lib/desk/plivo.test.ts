import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHmac } from 'crypto'
import { agentNumber, bridgeXml, fromPlivo, indiaBlock, plivoCost, plivoRecording } from './plivo'

const keys = { PLIVO_AUTH_ID: 'MA1', PLIVO_AUTH_TOKEN: 'tok', PLIVO_CALLER_ID: '+912200000000' }
beforeEach(() => Object.assign(process.env, keys))
afterEach(() => { for (const k of Object.keys(keys)) delete process.env[k] })

const monday = new Date('2027-01-04T06:00:00Z') // 11:30 in India
const lead = { phone: '+91 98765 43210', country: 'India', tags: [] as string[], enquired_at: '2027-01-01T00:00:00Z' }

describe('India calls', () => {
  it('only rings people who asked, in their hours, who have not opted out', () => {
    expect(indiaBlock(lead, monday)).toBeNull()
    expect(indiaBlock({ ...lead, enquired_at: null }, monday)).toContain('asked us')
    expect(indiaBlock({ ...lead, tags: ['do-not-contact'] }, monday)).toContain('not to be called')
    expect(indiaBlock(lead, new Date('2027-01-04T18:00:00Z'))).toContain('outside')
    expect(indiaBlock({ ...lead, phone: '+14155550100', country: 'US' }, monday)).toContain('Indian')
  })
  it('rings the SDR only on an Indian mobile', () => {
    expect(agentNumber('98765 43210')).toBe('+919876543210')
    expect(agentNumber('+14155550100')).toBeNull()
    expect(agentNumber('')).toBeNull()
  })
  it('accepts only what Plivo signed', () => {
    const url = 'https://wyberai.com/api/desk/voice/plivo/done/x'
    const sig = createHmac('sha256', 'tok').update(`${url}?CallUUIDc1DialStatuscompleted.n1`).digest('base64')
    const headers = new Headers({ 'x-plivo-signature-v3': sig, 'x-plivo-signature-v3-nonce': 'n1' })
    expect(fromPlivo(url, { DialStatus: 'completed', CallUUID: 'c1' }, headers)).toBe(true)
    expect(fromPlivo(url, { DialStatus: 'busy', CallUUID: 'c1' }, headers)).toBe(false)
    expect(fromPlivo(url, {}, new Headers())).toBe(false)
  })
  it('records the whole call and tells them before connecting', () => {
    const x = bridgeXml('+919876543210', 'https://wyberai.com', 'abc')
    expect(x.indexOf('recordSession="true"')).toBeLessThan(x.indexOf('<Dial'))
    expect(x).toContain('maxLength="3600"')
    expect(x).toContain('confirmSound="https://wyberai.com/api/desk/voice/plivo/notice/all"')
  })
  it('never sends our login to an address that is not Plivo, and needs a rate for cost', async () => {
    expect(await plivoRecording('https://plivo.com.evil.example/a.mp3')).toBeNull()
    expect(await plivoRecording('http://media.plivo.com/a.mp3')).toBeNull()
    expect(await plivoCost(['a'])).toBeNull()
  })
})
