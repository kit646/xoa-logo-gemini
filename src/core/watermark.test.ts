import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import {
  ALPHA_MAP_96,
  applyWatermarkAt,
  computePSNR,
  getNominalWatermarkGeometry,
  processImageBuffer,
} from './watermark'

/** Minimal 8-bit RGB/RGBA PNG decoder for testing the real sample image in Node. */
function decodePng(filePath: string): { width: number; height: number; rgba: Uint8ClampedArray } {
  const buf = fs.readFileSync(filePath)
  let offset = 8 // skip PNG signature
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idatChunks: Buffer[] = []

  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buf.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idatChunks.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`)
  }

  const bpp = colorType === 6 ? 4 : 3
  const stride = width * bpp
  const raw = zlib.inflateSync(Buffer.concat(idatChunks))
  const recon = new Uint8Array(height * stride)

  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c
    const pa = Math.abs(p - a)
    const pb = Math.abs(p - b)
    const pc = Math.abs(p - c)
    if (pa <= pb && pa <= pc) return a
    if (pb <= pc) return b
    return c
  }

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const rowIn = y * (stride + 1) + 1
    const rowOut = y * stride
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x]
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0
      const b = y > 0 ? recon[rowOut - stride + x] : 0
      const c = y > 0 && x >= bpp ? recon[rowOut - stride + x - bpp] : 0
      let out = val
      if (filter === 1) out = (val + a) & 0xff
      else if (filter === 2) out = (val + b) & 0xff
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff
      else if (filter === 4) out = (val + paeth(a, b, c)) & 0xff
      recon[rowOut + x] = out
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4)
  if (bpp === 4) {
    rgba.set(recon)
  } else {
    for (let i = 0, j = 0; i < recon.length; i += 3, j += 4) {
      rgba[j] = recon[i]
      rgba[j + 1] = recon[i + 1]
      rgba[j + 2] = recon[i + 2]
      rgba[j + 3] = 255
    }
  }

  return { width, height, rgba }
}

function makeTexturedRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      rgba[idx] = Math.round(40 + 30 * Math.sin(x * 0.05) + 20 * Math.cos(y * 0.03))
      rgba[idx + 1] = Math.round(60 + 25 * Math.cos(x * 0.04) + 25 * Math.sin(y * 0.06))
      rgba[idx + 2] = Math.round(50 + 20 * Math.sin((x + y) * 0.02))
      rgba[idx + 3] = 255
    }
  }
  return rgba
}

describe('watermark engine', () => {
  it('passes round-trip removal with PSNR > 45dB on large image (1200x900)', () => {
    const width = 1200
    const height = 900
    const original = makeTexturedRgba(width, height)
    const { nominalX, nominalY, size } = getNominalWatermarkGeometry(width, height)
    const targetX = nominalX - 5
    const targetY = nominalY + 4

    const watermarked = applyWatermarkAt(original, width, height, targetX, targetY, size)
    const result = processImageBuffer(watermarked, width, height)

    expect(result.detection.detected).toBe(true)
    expect(result.detection.x).toBe(targetX)
    expect(result.detection.y).toBe(targetY)

    const psnr = computePSNR(original, result.cleanedData)
    expect(psnr).toBeGreaterThan(45)
  })

  it('passes round-trip removal with PSNR > 45dB on small image (640x480)', () => {
    const width = 640
    const height = 480
    const original = makeTexturedRgba(width, height)
    const { nominalX, nominalY, size } = getNominalWatermarkGeometry(width, height)

    const watermarked = applyWatermarkAt(original, width, height, nominalX, nominalY, size)
    const result = processImageBuffer(watermarked, width, height)

    expect(result.detection.detected).toBe(true)
    expect(result.detection.size).toBe(48)
    expect(computePSNR(original, result.cleanedData)).toBeGreaterThan(45)
  })

  it('detects and removes 36x36 downscaled logo on 1024x576 mobile preview with PSNR > 45dB', () => {
    const width = 1024
    const height = 576
    const original = makeTexturedRgba(width, height)
    const targetX = width - 45 - 18
    const targetY = height - 45 - 18

    const watermarked = applyWatermarkAt(original, width, height, targetX, targetY, 36)
    const result = processImageBuffer(watermarked, width, height)

    expect(result.detection.detected).toBe(true)
    expect(result.detection.size).toBe(36)
    expect(computePSNR(original, result.cleanedData)).toBeGreaterThan(45)
  })

  it('reports no logo on clean image without watermark', () => {
    const width = 1200
    const height = 900
    const clean = makeTexturedRgba(width, height)
    const result = processImageBuffer(clean, width, height)
    expect(result.detection.detected).toBe(false)
  })

  it('removes logo cleanly on real sample image if present (mean brightness diff < 3)', () => {
    const samplePath = path.resolve(process.cwd(), 'Gemini_Generated_Image_lctgv0lctgv0lctg.png')
    if (!fs.existsSync(samplePath)) {
      return
    }
    const { width, height, rgba } = decodePng(samplePath)
    const result = processImageBuffer(rgba, width, height)
    expect(result.detection.detected).toBe(true)

    const { x, y, size } = result.detection
    let innerSum = 0
    let innerCount = 0
    let outerSum = 0
    let outerCount = 0

    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const idx = ((y + dy) * width + (x + dx)) * 4
        const lum =
          (result.cleanedData[idx] + result.cleanedData[idx + 1] + result.cleanedData[idx + 2]) / 3
        const alpha = ALPHA_MAP_96[dy * size + dx]
        if (alpha > 0.05) {
          innerSum += lum
          innerCount++
        } else {
          outerSum += lum
          outerCount++
        }
      }
    }

    const innerMean = innerSum / innerCount
    const outerMean = outerSum / outerCount
    expect(Math.abs(innerMean - outerMean)).toBeLessThan(3)
  })
})
