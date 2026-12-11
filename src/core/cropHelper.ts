export type AspectRatioPreset = 'free' | '1:1' | '16:9' | '9:16' | '4:3' | '3:4'

export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

export const ASPECT_PRESETS: Array<{ id: AspectRatioPreset; label: string; ratio: number | null }> = [
  { id: 'free', label: 'Tự do', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
]

/**
 * Compute the largest centered crop rectangle with the given aspect ratio inside imgWidth x imgHeight.
 */
export function fitCenteredCrop(
  imgWidth: number,
  imgHeight: number,
  ratio: number | null,
): CropRect {
  if (!ratio || ratio <= 0) {
    return { x: 0, y: 0, width: imgWidth, height: imgHeight }
  }

  const imgRatio = imgWidth / imgHeight
  let width: number
  let height: number

  if (imgRatio > ratio) {
    height = imgHeight
    width = Math.round(height * ratio)
  } else {
    width = imgWidth
    height = Math.round(width / ratio)
  }

  width = Math.max(1, Math.min(imgWidth, width))
  height = Math.max(1, Math.min(imgHeight, height))

  return {
    x: Math.round((imgWidth - width) / 2),
    y: Math.round((imgHeight - height) / 2),
    width,
    height,
  }
}

export function clampCropRect(rect: CropRect, imgWidth: number, imgHeight: number): CropRect {
  const width = Math.max(16, Math.min(imgWidth, Math.round(rect.width)))
  const height = Math.max(16, Math.min(imgHeight, Math.round(rect.height)))
  const x = Math.max(0, Math.min(imgWidth - width, Math.round(rect.x)))
  const y = Math.max(0, Math.min(imgHeight - height, Math.round(rect.y)))
  return { x, y, width, height }
}
