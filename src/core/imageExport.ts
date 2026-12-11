export type SupportedImageMime = 'image/png' | 'image/jpeg' | 'image/webp'

export function normalizeInputMime(mime?: string, filename?: string): SupportedImageMime {
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'image/jpeg'
  if (mime === 'image/webp') return 'image/webp'
  if (mime === 'image/png') return 'image/png'

  if (filename) {
    if (/\.jpe?g$/i.test(filename)) return 'image/jpeg'
    if (/\.webp$/i.test(filename)) return 'image/webp'
  }
  return 'image/png'
}

export function getExtensionForMime(mime: SupportedImageMime): 'png' | 'jpg' | 'webp' {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/webp') return 'webp'
  return 'png'
}

export function buildOutputFilename(originalName: string, mime: SupportedImageMime): string {
  const ext = getExtensionForMime(mime)
  const base = originalName.replace(/\.[^.]+$/, '') || `gemini-${Date.now()}`
  return `${base}-khong-logo.${ext}`
}

export function encodeCanvasWithInputQuality(
  canvas: HTMLCanvasElement,
  mime: SupportedImageMime,
): string {
  if (mime === 'image/png') {
    return canvas.toDataURL('image/png')
  }
  return canvas.toDataURL(mime, 1.0)
}
