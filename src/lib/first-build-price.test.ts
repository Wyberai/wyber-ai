import { describe, it, expect, afterEach } from 'vitest'
import { firstBuildPriceRange, firstBuildPriceText, type BuildMode } from './first-build-price'
import { creditCost } from './credits'

const FLAGS = ['NEXT_PUBLIC_WEBAPP_LAUNCH_READY', 'NEXT_PUBLIC_WEBSITE_LAUNCH_READY', 'NEXT_PUBLIC_SAAS_LAUNCH_READY', 'NEXT_PUBLIC_MOBILE_LAUNCH_READY']
const saved = Object.fromEntries(FLAGS.map(f => [f, process.env[f]]))
afterEach(() => { for (const f of FLAGS) { if (saved[f] === undefined) delete process.env[f]; else process.env[f] = saved[f] } })

describe('first build price shown beside the build button', () => {
  it('shows both price columns for the usual size, and never a lower first number than the second', () => {
    for (const mode of ['app', 'mobile', 'website', 'saas'] as BuildMode[]) {
      const { low, high } = firstBuildPriceRange(mode)
      expect(low).toBeGreaterThan(0)
      expect(high).toBeGreaterThanOrEqual(low)
    }
  })
  it('matches what a launch-ready web app is charged: the same large build, cheaper or default column', () => {
    process.env.NEXT_PUBLIC_WEBAPP_LAUNCH_READY = 'true'
    expect(firstBuildPriceRange('app')).toEqual({ low: creditCost('web-build', 'fast', 'large'), high: creditCost('web-build', 'default', 'large') })
    expect(firstBuildPriceText('app')).toMatch(/^~\d+–\d+ cr$/)
  })
  it('runs from the smallest to a large build when nothing floors the build, so a big one is not understated', () => {
    for (const f of FLAGS) delete process.env[f]
    expect(firstBuildPriceRange('app')).toEqual({ low: creditCost('web-build', 'fast', 'small'), high: creditCost('web-build', 'default', 'large') })
  })
})
