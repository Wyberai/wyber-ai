import { describe, expect, it } from 'vitest'
import { fitWithin } from './image-markup'

describe('sizing a picture to draw on', () => {
  it('shrinks big ones keeping the shape, and leaves small ones', () => {
    expect(fitWithin(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 })
    expect(fitWithin(400, 300, 1600)).toEqual({ width: 400, height: 300 })
  })
})
