import { describe, expect, it } from 'vitest'
import { storeKitFiles } from './store-kit'

describe('store files', () => {
  it('adds the files and keeps an identity already chosen', () => {
    const made = storeKitFiles({ 'App.tsx': '', 'app.json': JSON.stringify({ expo: { ios: { bundleIdentifier: 'com.mine.app' } } }) }, 'My Shop!', 'abc-123')
    if (!made.ok) throw new Error(made.reason)
    const expo = JSON.parse(made.written['app.json']).expo
    expect(expo.ios.bundleIdentifier).toBe('com.mine.app')
    expect(expo.android.package).toBe('com.appabc123.myshop')
    expect(made.written['.github/workflows/store-release.yml']).toContain('${{ secrets.EXPO_TOKEN }}')
  })
  it('leaves a website alone', () => {
    expect(storeKitFiles({ 'src/App.tsx': '' }, 'x', 'y').ok).toBe(false)
  })
})
