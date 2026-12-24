import { describe, expect, it } from 'vitest'
import { isPlaceholderApp } from '../starter-templates'
import { APPS, projectFiles } from './compose'

describe('"Build on this" starter', () => {
  // The editor only builds a preview when App.tsx is not mistaken for the empty
  // placeholder. A very short App.tsx left every bought starter with a blank preview.
  it('is recognised as a real app for every app in the store', () => {
    const blank = APPS.filter((a) => isPlaceholderApp(projectFiles(a)['src/App.tsx'].content)).map((a) => a.slug)
    expect(blank).toEqual([])
  })
})
