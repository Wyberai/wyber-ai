import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { SAAS_LAUNCH_READY_CONTRACT } from './saas-ready'

// A password box whose placeholder is a row of dots looks filled in. The first click on "Sign in" then fails with
// "use a password with at least N characters". The build prompts and skeletons must not teach the model to write that.
describe('password placeholders in what the model copies', () => {
  for (const file of ['src/lib/skeletons/saas.ts', 'src/app/api/generate/route.ts']) {
    it(`${file} has no dot placeholder`, () => {
      expect(readFileSync(file, 'utf8')).not.toMatch(/placeholder=["']•+["']/)
    })
  }
  it('the SaaS sign-in rule says so', () => {
    expect(SAAS_LAUNCH_READY_CONTRACT).toMatch(/never uses dots as its placeholder/)
  })
})
