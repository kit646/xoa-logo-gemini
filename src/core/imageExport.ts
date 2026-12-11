export function buildOutputFilename(originalName: string): string {
  const base = originalName.replace(/\.[^.]+$/, '') || `gemini-${Date.now()}`
  return `${base}-khong-logo.png`
}

export function encodeCanvasAsLosslessPng(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png')
}
