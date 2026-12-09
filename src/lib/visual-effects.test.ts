import { describe, it, expect } from 'vitest'
import { asksForVisualEffects } from './visual-effects'

describe('when the effects rules are added', () => {
  it.each([
    'A jacket store website with a 3D showcase',
    'add parallax to the hero',
    'portfolio with scroll animations',
    'make the photos animate as you scroll',
    'let visitors flip through looks on one model',
    'a lookbook for my boutique',
    'a 360-degree view of the sofa',
  ])('adds them for: %s', s => expect(asksForVisualEffects(s)).toBe(true))

  it.each([
    'A bakery website with online orders',
    'a booking app for my salon',
    'website for our 3D printing service',
    'checkout with 3D Secure card payments',
    'keep it simple, no parallax',
    'remove the 3D effects',
    'let the list scroll inside the card',
  ])('leaves the build unchanged for: %s', s => expect(asksForVisualEffects(s)).toBe(false))
})
