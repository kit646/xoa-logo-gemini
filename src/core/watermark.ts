import alphaMap96Raw from '../assets/alphaMap96.json'
import alphaMap48Raw from '../assets/alphaMap48.json'

export const ALPHA_MAP_96 = new Float32Array(alphaMap96Raw)
export const ALPHA_MAP_48 = new Float32Array(alphaMap48Raw)

function downsampleAlphaMap(src: Float32Array, srcSize: number, dstSize: number): Float32Array {
  const dst = new Float32Array(dstSize * dstSize)
  const scale = srcSize / dstSize
  for (let y = 0; y < dstSize; y++) {
    const sy0 = Math.floor(y * scale)
    const sy1 = Math.min(srcSize, Math.ceil((y + 1) * scale))
    for (let x = 0; x < dstSize; x++) {
      const sx0 = Math.floor(x * scale)
      const sx1 = Math.min(srcSize, Math.ceil((x + 1) * scale))
      let sum = 0
      let count = 0
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          sum += src[sy * srcSize + sx]
          count++
        }
      }
      const val = count > 0 ? sum / count : 0
      dst[y * dstSize + x] = val < 0.002 ? 0 : val
    }
  }
  return dst
}

export const ALPHA_MAP_64 = downsampleAlphaMap(ALPHA_MAP_96, 96, 64)
export const ALPHA_MAP_36 = downsampleAlphaMap(ALPHA_MAP_96, 96, 36)

export type AlphaSize = 96 | 64 | 48 | 36

export function getAlphaMapForSize(size: AlphaSize): Float32Array {
  if (size === 96) return ALPHA_MAP_96
  if (size === 64) return ALPHA_MAP_64
  if (size === 48) return ALPHA_MAP_48
  return ALPHA_MAP_36
}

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
export const FALLBACK_NCC_THRESHOLD = 0.45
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

function searchRegion(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  alphaMap: Float32Array,
  size: AlphaSize,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  stride: number,
): { ncc: number; x: number; y: number } {
  let bestNcc = -1
  let bestX = Math.max(0, Math.min(width - size, minX))
  let bestY = Math.max(0, Math.min(height - size, minY))

  for (let y = minY; y <= maxY; y += stride) {
    for (let x = minX; x <= maxX; x += stride) {
      const ncc = computeNCC(rgba, width, x, y, alphaMap, size)
      if (ncc > bestNcc) {
        bestNcc = ncc
        bestX = x
        bestY = y
      }
    }
  }

  return { ncc: bestNcc, x: bestX, y: bestY }
}

/**
 * Detect Gemini logo around the nominal bottom-right position (±SEARCH_RADIUS px),
 * with automatic fallback across the bottom-right corner and alternate logo scale for mobile/resized images.
 */
export function detectWatermark(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  searchRadius = SEARCH_RADIUS,
): DetectionResult {
  const { size, nominalX, nominalY } = getNominalWatermarkGeometry(width, height)

  if (width < 48 || height < 48) {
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

  const effectiveSize: AlphaSize = width >= size && height >= size ? size : 48
  const effectiveMap = getAlphaMapForSize(effectiveSize)

  const minX = Math.max(0, nominalX - searchRadius)
  const maxX = Math.min(width - effectiveSize, nominalX + searchRadius)
  const minY = Math.max(0, nominalY - searchRadius)
  const maxY = Math.min(height - effectiveSize, nominalY + searchRadius)

  let best = searchRegion(
    rgba,
    width,
    height,
    effectiveMap,
    effectiveSize,
    minX,
    maxX,
    minY,
    maxY,
    1,
  )
  let bestSize: AlphaSize = effectiveSize

  let usedFallback = false
  // Fallback scan across bottom-right 220x220 with 96px, 48px, and 36px templates (handles mobile/resized previews)
  if (best.ncc < 0.72) {
    const candidates: Array<{ s: AlphaSize; map: Float32Array }> = [
      { s: effectiveSize, map: effectiveMap },
      ...(width >= 64 && height >= 64 ? [{ s: 64 as const, map: ALPHA_MAP_64 }] : []),
      ...(effectiveSize !== 48 ? [{ s: 48 as const, map: ALPHA_MAP_48 }] : []),
      { s: 36 as const, map: ALPHA_MAP_36 },
      ...(effectiveSize !== 96 && width >= 96 && height >= 96
        ? [{ s: 96 as const, map: ALPHA_MAP_96 }]
        : []),
    ]

    for (const cand of candidates) {
      if (width < cand.s || height < cand.s) continue
      const rMinX = Math.max(0, width - 220 - cand.s)
      const rMaxX = width - cand.s
      const rMinY = Math.max(0, height - 220 - cand.s)
      const rMaxY = height - cand.s

      const coarse = searchRegion(
        rgba,
        width,
        height,
        cand.map,
        cand.s,
        rMinX,
        rMaxX,
        rMinY,
        rMaxY,
        2,
      )
      const fine = searchRegion(
        rgba,
        width,
        height,
        cand.map,
        cand.s,
        Math.max(0, coarse.x - 2),
        Math.min(width - cand.s, coarse.x + 2),
        Math.max(0, coarse.y - 2),
        Math.min(height - cand.s, coarse.y + 2),
        1,
      )

      if (fine.ncc > best.ncc && fine.ncc >= FALLBACK_NCC_THRESHOLD) {
        const rawDiff = computeMeanLuminanceDiff(
          rgba,
          width,
          fine.x,
          fine.y,
          Math.min(width, fine.x + cand.s),
          Math.min(height, fine.y + cand.s),
          cand.map,
          cand.s,
          0,
        )
        if (rawDiff >= 18) {
          best = fine
          bestSize = cand.s
          usedFallback = true
        }
      }
    }
  }

  return {
    detected: usedFallback ? best.ncc >= FALLBACK_NCC_THRESHOLD : best.ncc >= NCC_THRESHOLD,
    x: best.x,
    y: best.y,
    size: bestSize,
    ncc: best.ncc,
    nominalX,
    nominalY,
  }
}

function computeMeanLuminanceDiff(
  rgba: Uint8ClampedArray,
  width: number,
  xStart: number,
  yStart: number,
  xEnd: number,
  yEnd: number,
  alphaMap: Float32Array,
  size: AlphaSize,
  k: number,
): number {
  let innerSum = 0
  let innerCount = 0
  let outerSum = 0
  let outerCount = 0

  for (let y = yStart; y < yEnd; y++) {
    const dy = y - yStart
    const aRow = dy * size
    const imgRow = y * width
    for (let x = xStart; x < xEnd; x++) {
      const dx = x - xStart
      const rawAlpha = alphaMap[aRow + dx]
      const idx = (imgRow + x) * 4

      if (rawAlpha <= 0.05) {
        if (rawAlpha === 0) {
          outerSum += (rgba[idx] + rgba[idx + 1] + rgba[idx + 2]) / 3
          outerCount++
        }
        continue
      }

      const alpha = Math.min(rawAlpha * k, MAX_ALPHA)
      const invAlpha = 1 - alpha
      const r = clampByte((rgba[idx] - alpha * 255) / invAlpha)
      const g = clampByte((rgba[idx + 1] - alpha * 255) / invAlpha)
      const b = clampByte((rgba[idx + 2] - alpha * 255) / invAlpha)
      innerSum += (r + g + b) / 3
      innerCount++
    }
  }

  if (innerCount === 0 || outerCount === 0) return 0
  return innerSum / innerCount - outerSum / outerCount
}

function inpaintStarFromRing(
  output: Uint8ClampedArray,
  width: number,
  xStart: number,
  yStart: number,
  xEnd: number,
  yEnd: number,
  alphaMap: Float32Array,
  size: AlphaSize,
): void {
  const cx = (xStart + xEnd) / 2
  const cy = (yStart + yEnd) / 2
  const outerMinDist2 = (size * 0.38) * (size * 0.38)

  // Dilate foreground mask by 4px so tips, glow, and JPEG/WebP halo are all covered
  const boxW = xEnd - xStart
  const boxH = yEnd - yStart
  const isFg = new Uint8Array(boxW * boxH)
  for (let dy = 0; dy < boxH; dy++) {
    for (let dx = 0; dx < boxW; dx++) {
      if (alphaMap[dy * size + dx] <= 0.015) continue
      for (let oy = -4; oy <= 4; oy++) {
        const ny = dy + oy
        if (ny < 0 || ny >= boxH) continue
        for (let ox = -4; ox <= 4; ox++) {
          const nx = dx + ox
          if (nx < 0 || nx >= boxW) continue
          if (ox * ox + oy * oy <= 18) {
            isFg[ny * boxW + nx] = 1
          }
        }
      }
    }
  }

  const fg: Array<{ x: number; y: number }> = []
  const bg: Array<{ x: number; y: number; r: number; g: number; b: number }> = []

  for (let y = yStart; y < yEnd; y++) {
    const dy = y - yStart
    const imgRow = y * width
    for (let x = xStart; x < xEnd; x++) {
      const dx = x - xStart
      const idx = (imgRow + x) * 4
      if (isFg[dy * boxW + dx]) {
        fg.push({ x, y })
      } else {
        const dist2 = (x - cx) * (x - cx) + (y - cy) * (y - cy)
        if (dist2 >= outerMinDist2) {
          bg.push({
            x,
            y,
            r: output[idx],
            g: output[idx + 1],
            b: output[idx + 2],
          })
        }
      }
    }
  }

  if (fg.length === 0 || bg.length === 0) return

  // Compute high-frequency texture from an adjacent clean patch (left or above) so
  // reconstructed pixels keep the exact film/stone grain instead of looking blurry at 800% zoom.
  const srcX = xStart >= boxW + 8 ? xStart - boxW - 4 : Math.max(0, xStart)
  const srcY = xStart >= boxW + 8 ? yStart : Math.max(0, yStart - boxH - 4)
  const hasCleanPatch = srcX !== xStart || srcY !== yStart

  for (const p of fg) {
    let wSum = 0
    let rSum = 0
    let gSum = 0
    let bSum = 0
    for (const q of bg) {
      const d2 = (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y)
      if (d2 > 1600) continue
      const w = 1 / (d2 * d2 + 1)
      wSum += w
      rSum += q.r * w
      gSum += q.g * w
      bSum += q.b * w
    }
    if (wSum > 0) {
      const idx = (p.y * width + p.x) * 4
      const dx = p.x - xStart
      const dy = p.y - yStart

      for (let c = 0; c < 3; c++) {
        let val = (c === 0 ? rSum : c === 1 ? gSum : bSum) / wSum
        if (hasCleanPatch) {
          const sx = srcX + dx
          const sy = srcY + dy
          const sIdx = (sy * width + sx) * 4
          // 5x5 local mean around (sx, sy) to isolate high-frequency grain
          let localSum = 0
          let localCount = 0
          for (let ky = -2; ky <= 2; ky++) {
            const ny = sy + ky
            if (ny < 0) continue
            for (let kx = -2; kx <= 2; kx++) {
              const nx = sx + kx
              if (nx < 0 || nx >= width) continue
              localSum += output[(ny * width + nx) * 4 + c]
              localCount++
            }
          }
          const highFreq = output[sIdx + c] - localSum / Math.max(1, localCount)
          val += highFreq * 0.9
        }
        output[idx + c] = clampByte(val)
      }
    }
  }
}

/**
 * Remove watermark at (x0, y0) using reverse alpha blending:
 * C = (C' - alpha * 255) / (1 - alpha), with alpha clamped to <= 0.99.
 * Automatically adapts alpha strength k and falls back to ring-based reconstruction
 * if a distorted/compressed mobile preview still leaves a visible ghost.
 */
export function removeWatermarkAt(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  size: AlphaSize,
  strengthOverride?: number,
  forceInpaint?: boolean,
): Uint8ClampedArray {
  const output = new Uint8ClampedArray(rgba)
  const alphaMap = getAlphaMapForSize(size)

  const xStart = Math.max(0, Math.round(x0))
  const yStart = Math.max(0, Math.round(y0))
  const xEnd = Math.min(width, xStart + size)
  const yEnd = Math.min(height, yStart + size)

  let k = strengthOverride ?? 1.0
  if (strengthOverride === undefined) {
    const baseDiff = computeMeanLuminanceDiff(
      rgba,
      width,
      xStart,
      yStart,
      xEnd,
      yEnd,
      alphaMap,
      size,
      1.0,
    )

    if (Math.abs(baseDiff) > 1.0) {
      let lo = 0.55
      let hi = 2.8
      for (let iter = 0; iter < 14; iter++) {
        const mid = (lo + hi) / 2
        const diff = computeMeanLuminanceDiff(
          rgba,
          width,
          xStart,
          yStart,
          xEnd,
          yEnd,
          alphaMap,
          size,
          mid,
        )
        if (diff > 0) lo = mid
        else hi = mid
      }
      k = (lo + hi) / 2
    }
  }

  for (let y = yStart; y < yEnd; y++) {
    const dy = y - yStart
    const aRow = dy * size
    const imgRow = y * width
    for (let x = xStart; x < xEnd; x++) {
      const dx = x - xStart
      const rawAlpha = alphaMap[aRow + dx]
      if (rawAlpha <= 0) continue

      const alpha = Math.min(rawAlpha * k, MAX_ALPHA)
      const invAlpha = 1 - alpha
      const idx = (imgRow + x) * 4

      output[idx] = clampByte((output[idx] - alpha * 255) / invAlpha)
      output[idx + 1] = clampByte((output[idx + 1] - alpha * 255) / invAlpha)
      output[idx + 2] = clampByte((output[idx + 2] - alpha * 255) / invAlpha)
    }
  }

  // If a visible residual still remains (common on mobile-resized/compressed images),
  // or when forceInpaint is enabled, reconstruct the star region cleanly from the outer ring.
  let didInpaint = false
  if (forceInpaint) {
    inpaintStarFromRing(output, width, xStart, yStart, xEnd, yEnd, alphaMap, size)
    didInpaint = true
  } else if (strengthOverride === undefined) {
    const postDiff = computeMeanLuminanceDiff(
      output,
      width,
      xStart,
      yStart,
      xEnd,
      yEnd,
      alphaMap,
      size,
      0,
    )
    if (Math.abs(postDiff) > 2.5) {
      inpaintStarFromRing(output, width, xStart, yStart, xEnd, yEnd, alphaMap, size)
      didInpaint = true
    }
  }

  if (didInpaint) {
    return output
  }

  // Soften 1-2px contour seam and prevent dark rim overshoot caused by JPEG/WebP compression.
  // Average ONLY from non-contour neighbors so a dark 1px etched outline never reinforces itself.
  const boxW = xEnd - xStart
  const boxH = yEnd - yStart
  const contourMask = new Uint8Array(boxW * boxH)
  for (let dy = 1; dy < boxH - 1; dy++) {
    const aRow = dy * size
    for (let dx = 1; dx < boxW - 1; dx++) {
      const a = alphaMap[aRow + dx]
      const hasStarNeighbor =
        alphaMap[(dy - 1) * size + dx] > 0.05 ||
        alphaMap[(dy + 1) * size + dx] > 0.05 ||
        alphaMap[dy * size + (dx - 1)] > 0.05 ||
        alphaMap[dy * size + (dx + 1)] > 0.05
      const hasOuterNeighbor =
        alphaMap[(dy - 1) * size + dx] === 0 ||
        alphaMap[(dy + 1) * size + dx] === 0 ||
        alphaMap[dy * size + (dx - 1)] === 0 ||
        alphaMap[dy * size + (dx + 1)] === 0

      if ((a === 0 && hasStarNeighbor) || (a > 0 && a < 0.32 && hasOuterNeighbor)) {
        contourMask[dy * boxW + dx] = 1
      }
    }
  }

  const snapshot = new Uint8ClampedArray(output)
  for (let dy = 1; dy < boxH - 1; dy++) {
    const y = yStart + dy
    const imgRow = y * width
    for (let dx = 1; dx < boxW - 1; dx++) {
      if (!contourMask[dy * boxW + dx]) continue
      const x = xStart + dx
      const idx = (imgRow + x) * 4

      for (let c = 0; c < 3; c++) {
        let sum = 0
        let count = 0
        for (let oy = -2; oy <= 2; oy++) {
          const ny = y + oy
          const ndy = dy + oy
          if (ny < yStart || ny >= yEnd) continue
          for (let ox = -2; ox <= 2; ox++) {
            const nx = x + ox
            const ndx = dx + ox
            if (nx < xStart || nx >= xEnd) continue
            if (contourMask[ndy * boxW + ndx]) continue
            sum += snapshot[(ny * width + nx) * 4 + c]
            count++
          }
        }
        if (count > 0) {
          const cleanAvg = sum / count
          const cur = snapshot[idx + c]
          // If the rim was over-subtracted darker than surrounding clean pixels, replace with cleanAvg
          if (cur < cleanAvg - 4) {
            output[idx + c] = clampByte(cleanAvg)
          } else {
            output[idx + c] = clampByte(cur * 0.25 + cleanAvg * 0.75)
          }
        }
      }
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
  size: AlphaSize,
): Uint8ClampedArray {
  const output = new Uint8ClampedArray(rgba)
  const alphaMap = getAlphaMapForSize(size)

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
  manualOverride?: { x: number; y: number; force?: boolean; strength?: number; forceInpaint?: boolean },
): ProcessResult {
  if (manualOverride) {
    const { size, nominalX, nominalY, alphaMap } = getNominalWatermarkGeometry(width, height)
    const ncc = computeNCC(rgba, width, manualOverride.x, manualOverride.y, alphaMap, size)
    const shouldRemove = manualOverride.force || ncc >= NCC_THRESHOLD
    const cleanedData = shouldRemove
      ? removeWatermarkAt(
          rgba,
          width,
          height,
          manualOverride.x,
          manualOverride.y,
          size,
          manualOverride.strength,
          manualOverride.forceInpaint,
        )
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
    ? removeWatermarkAt(rgba, width, height, detection.x, detection.y, detection.size as AlphaSize)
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
