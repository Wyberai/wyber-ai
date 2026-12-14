import { describe, it, expect } from 'vitest'
import { placePopover, anchorVisible, clampFrameWidth, frameKind, widthReadout, siteHasDarkMode, TABLET_WIDTH } from './preview-frame'

const box = { w: 900, h: 600 }
const pop = { w: 340, h: 200 }

describe('placePopover', () => {
  it('sits just below the element when there is room', () => {
    const r = placePopover({ x: 100, y: 100, w: 300, h: 60 }, pop, box)
    expect(r).toEqual({ left: 100, top: 170, placement: 'below' })
  })
  it('flips above when the element is near the bottom', () => {
    const r = placePopover({ x: 100, y: 480, w: 300, h: 60 }, pop, box)
    expect(r.placement).toBe('above')
    expect(r.top).toBe(480 - 10 - 200)
  })
  it('goes beside a tall element that leaves no room above or below', () => {
    const r = placePopover({ x: 50, y: 20, w: 200, h: 570 }, pop, box)
    expect(r.placement).toBe('right')
    expect(r.left).toBe(260)
  })
  it('docks to the bottom edge when the element fills the view', () => {
    const r = placePopover({ x: 0, y: 0, w: 900, h: 600 }, pop, box)
    expect(r.placement).toBe('overlay')
    expect(r.top + pop.h).toBeLessThanOrEqual(box.h)
  })
  it('never leaves the container on either side', () => {
    const r = placePopover({ x: 800, y: 100, w: 90, h: 40 }, pop, box)
    expect(r.left + pop.w).toBeLessThanOrEqual(box.w)
    expect(r.left).toBeGreaterThanOrEqual(0)
  })
})

describe('anchorVisible', () => {
  it('is false once the element has scrolled out of the pane', () => {
    expect(anchorVisible({ x: 10, y: -300, w: 100, h: 50 }, box)).toBe(false)
    expect(anchorVisible({ x: 10, y: -20, w: 100, h: 50 }, box)).toBe(true)
  })
})

describe('frame width', () => {
  it('clamps to the minimum and treats near-full as full width', () => {
    expect(clampFrameWidth(100, 1000)).toBe(320)
    expect(clampFrameWidth(995, 1000)).toBeNull()
    expect(clampFrameWidth(768.4, 1200)).toBe(768)
    expect(clampFrameWidth(NaN, 1000)).toBeNull()
  })
  it('names the preset a width matches', () => {
    expect(frameKind(null)).toBe('desktop')
    expect(frameKind(TABLET_WIDTH)).toBe('tablet')
    expect(frameKind(500)).toBe('custom')
  })
  it('reads out the live px width, never wider than the pane', () => {
    expect(widthReadout(768, 1200)).toBe('768 px')
    expect(widthReadout(null, 1187.4)).toBe('1187 px')
    expect(widthReadout(768, 700)).toBe('700 px')
  })
})

describe('siteHasDarkMode', () => {
  it('ignores the identical .dark block the theme writer mirrors into every project', () => {
    const css = ':root {\n  --primary: 12 80% 40%;\n}\n.dark {\n  --primary: 12 80% 40%;\n}'
    expect(siteHasDarkMode({ 'src/index.css': { content: css } })).toBe(false)
  })
  it('sees a .dark block with different values', () => {
    const css = ':root { --background: 0 0% 100%; }\n.dark { --background: 0 0% 4%; }'
    expect(siteHasDarkMode({ 'src/index.css': css })).toBe(true)
  })
  it('sees dark: utilities and prefers-color-scheme', () => {
    expect(siteHasDarkMode({ 'src/App.tsx': { content: '<div className="bg-white dark:bg-zinc-900">' } })).toBe(true)
    expect(siteHasDarkMode({ 'a.css': '@media (prefers-color-scheme: dark) { body { color: #fff } }' })).toBe(true)
  })
  it('is false for a one-look site', () => {
    expect(siteHasDarkMode({ 'src/App.tsx': { content: '<div className="bg-white text-black">' } })).toBe(false)
  })
})
