import alphaMap96Raw from '../assets/alphaMap96.json'
import alphaMap48Raw from '../assets/alphaMap48.json'

export const ALPHA_MAP_96 = new Float32Array(alphaMap96Raw)
export const ALPHA_MAP_48 = new Float32Array(alphaMap48Raw)

export interface DetectionResult {
  detected: boolean
  x: number
  y: number
  size: number
  ncc: number
  nominalX: number
  nominalY: number
}

export interface ProcessResult {
  width: number
  height: number
  detection: DetectionResult
  cleanedData: Uint8ClampedArray
}

export const NCC_THRESHOLD = 0.32
export const SEARCH_RADIUS = 12
export const MAX_ALPHA = 0.99

export function getNominalWatermarkGeometry(width: number, height: number): {
  size: 96 | 48
  margin: 64 | 32
  nominalX: number
  nominalY: number
  alphaMap: Float32Array
} {
  const longSide = Math.max(width, height)
  if (longSide > 1024) {
    const size = 96
    const margin = 64
    return {
      size,
      margin,
      nominalX: Math.max(0, width - margin - size),
      nominalY: Math.max(0, height - margin - size),
      alphaMap: ALPHA_MAP_96,
    }
  }
  const size = 48
  const margin = 32
  return {
    size,
    margin,
    nominalX: Math.max(0, width - margin - size),
    nominalY: Math.max(0, height - margin - size),
    alphaMap: ALPHA_MAP_48,
  }
}

/**
 * Compute Normalized Cross-Correlation between grayscale luminance of an RGBA patch
 * at (x0, y0) and the given alphaMap (size x size).
 */
export function computeNCC(
  rgba: Uint8ClampedArray,
  imgWidth: number,
  x0: number,
  y0: number,
  alphaMap: Float32Array,
  size: number,
): number {
  const n = size * size
  let sumA = 0
  let sumI = 0

  for (let dy = 0; dy < size; dy++) {
    const rowOffset = (y0 + dy) * imgWidth + x0
    const aRow = dy * size
    for (let dx = 0; dx < size; dx++) {
      const idx = (rowOffset + dx) * 4
      const lum = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]
      sumI += lum
      sumA += alphaMap[aRow + dx]
    }
  }

  const meanI = sumI / n
  const meanA = sumA / n

  let num = 0
  let denI = 0
  let denA = 0

  for (let dy = 0; dy < size; dy++) {
    const rowOffset = (y0 + dy) * imgWidth + x0
    const aRow = dy * size
    for (let dx = 0; dx < size; dx++) {
      const idx = (rowOffset + dx) * 4
      const lum = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]
      const di = lum - meanI
      const da = alphaMap[aRow + dx] - meanA
      num += di * da
      denI += di * di
      denA += da * da
    }
  }

  const denom = Math.sqrt(denI * denA)
  if (denom < 1e-8) return 0
  return num / denom
}

/**
 * Detect Gemini logo around the nominal bottom-right position (±SEARCH_RADIUS px).
 */
export function detectWatermark(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  searchRadius = SEARCH_RADIUS,
): DetectionResult {
  const { size, nominalX, nominalY, alphaMap } = getNominalWatermarkGeometry(width, height)

  if (width < size || height < size) {
    return {
      detected: false,
      x: nominalX,
      y: nominalY,
      size,
      ncc: 0,
      nominalX,
      nominalY,
    }
  }

  const minX = Math.max(0, nominalX - searchRadius)
  const maxX = Math.min(width - size, nominalX + searchRadius)
  const minY = Math.max(0, nominalY - searchRadius)
  const maxY = Math.min(height - size, nominalY + searchRadius)

  let bestNcc = -1
  let bestX = nominalX
  let bestY = nominalY

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const ncc = computeNCC(rgba, width, x, y, alphaMap, size)
      if (ncc > bestNcc) {
        bestNcc = ncc
        bestX = x
        bestY = y
      }
    }
  }

  return {
    detected: bestNcc >= NCC_THRESHOLD,
    x: bestX,
    y: bestY,
    size,
    ncc: bestNcc,
    nominalX,
    nominalY,
  }
}

/**
 * Remove watermark at (x0, y0) using reverse alpha blending:
 * C = (C' - alpha * 255) / (1 - alpha), with alpha clamped to <= 0.99.
 */
export function removeWatermarkAt(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  size: 96 | 48,
): Uint8ClampedArray {
  const output = new Uint8ClampedArray(rgba)
  const alphaMap = size === 96 ? ALPHA_MAP_96 : ALPHA_MAP_48

  const xStart = Math.max(0, Math.round(x0))
  const yStart = Math.max(0, Math.round(y0))
  const xEnd = Math.min(width, xStart + size)
  const yEnd = Math.min(height, yStart + size)

  for (let y = yStart; y < yEnd; y++) {
    const dy = y - yStart
    const aRow = dy * size
    const imgRow = y * width
    for (let x = xStart; x < xEnd; x++) {
      const dx = x - xStart
      const rawAlpha = alphaMap[aRow + dx]
      if (rawAlpha <= 0) continue

      const alpha = Math.min(rawAlpha, MAX_ALPHA)
      const invAlpha = 1 - alpha
      const idx = (imgRow + x) * 4

      output[idx] = clampByte((output[idx] - alpha * 255) / invAlpha)
      output[idx + 1] = clampByte((output[idx + 1] - alpha * 255) / invAlpha)
      output[idx + 2] = clampByte((output[idx + 2] - alpha * 255) / invAlpha)
    }
  }

  return output
}

/**
 * Forward-blend watermark onto an RGBA buffer (useful for round-trip testing).
 */
export function applyWatermarkAt(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  size: 96 | 48,
): Uint8ClampedArray {
  const output = new Uint8ClampedArray(rgba)
  const alphaMap = size === 96 ? ALPHA_MAP_96 : ALPHA_MAP_48

  for (let dy = 0; dy < size; dy++) {
    const y = y0 + dy
    if (y < 0 || y >= height) continue
    for (let dx = 0; dx < size; dx++) {
      const x = x0 + dx
      if (x < 0 || x >= width) continue
      const alpha = Math.min(alphaMap[dy * size + dx], MAX_ALPHA)
      if (alpha <= 0) continue
      const idx = (y * width + x) * 4
      output[idx] = clampByte(output[idx] * (1 - alpha) + alpha * 255)
      output[idx + 1] = clampByte(output[idx + 1] * (1 - alpha) + alpha * 255)
      output[idx + 2] = clampByte(output[idx + 2] * (1 - alpha) + alpha * 255)
    }
  }

  return output
}

export function processImageBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  manualOverride?: { x: number; y: number; force?: boolean },
): ProcessResult {
  if (manualOverride) {
    const { size, nominalX, nominalY, alphaMap } = getNominalWatermarkGeometry(width, height)
    const ncc = computeNCC(rgba, width, manualOverride.x, manualOverride.y, alphaMap, size)
    const shouldRemove = manualOverride.force || ncc >= NCC_THRESHOLD
    const cleanedData = shouldRemove
      ? removeWatermarkAt(rgba, width, height, manualOverride.x, manualOverride.y, size)
      : new Uint8ClampedArray(rgba)

    return {
      width,
      height,
      detection: {
        detected: shouldRemove,
        x: manualOverride.x,
        y: manualOverride.y,
        size,
        ncc,
        nominalX,
        nominalY,
      },
      cleanedData,
    }
  }

  const detection = detectWatermark(rgba, width, height)
  const cleanedData = detection.detected
    ? removeWatermarkAt(rgba, width, height, detection.x, detection.y, detection.size as 96 | 48)
    : new Uint8ClampedArray(rgba)

  return { width, height, detection, cleanedData }
}

export function computePSNR(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  if (a.length !== b.length || a.length === 0) return 0
  let mse = 0
  let count = 0
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const diff = a[i + c] - b[i + c]
      mse += diff * diff
      count++
    }
  }
  mse /= count
  if (mse === 0) return Infinity
  return 10 * Math.log10((255 * 255) / mse)
}

function clampByte(val: number): number {
  if (val <= 0) return 0
  if (val >= 255) return 255
  return Math.round(val)
}
