import { describe, expect, it } from 'vitest'
import { clampCropRect, fitCenteredCrop } from './cropHelper'

describe('cropHelper', () => {
  it('fits centered 1:1 crop inside 1600x900 image', () => {
    const rect = fitCenteredCrop(1600, 900, 1)
    expect(rect).toEqual({ x: 350, y: 0, width: 900, height: 900 })
  })

  it('fits centered 16:9 crop inside 1000x1000 image', () => {
    const rect = fitCenteredCrop(1000, 1000, 16 / 9)
    expect(rect.width).toBe(1000)
    expect(rect.height).toBe(563)
    expect(rect.x).toBe(0)
    expect(rect.y).toBe(219)
  })

  it('clamps crop rect within image bounds', () => {
    const clamped = clampCropRect({ x: -20, y: 900, width: 500, height: 500 }, 1000, 1000)
    expect(clamped).toEqual({ x: 0, y: 500, width: 500, height: 500 })
  })
})
