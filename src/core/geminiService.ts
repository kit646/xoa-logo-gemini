import { GoogleGenAI } from '@google/genai'
import { vi } from '../i18n/vi'

export const IMAGE_MODELS = [
  {
    id: 'gemini-3-pro-image',
    label: 'Nano Banana Pro (Gemini 3 Pro Image) — Chất lượng cao',
  },
  {
    id: 'gemini-nano-banana-2.1',
    label: 'Nano Banana 2.1 — Hiệu suất cao',
  },
  {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Nano Banana 2 Lite — Siêu nhanh',
  },
] as const

export type ImageModelId = (typeof IMAGE_MODELS)[number]['id']

export const DEFAULT_IMAGE_MODEL: ImageModelId = 'gemini-3-pro-image'

export interface GeneratedImageResult {
  base64: string
  mimeType: string
  dataUrl: string
  width: number
  height: number
}

export function mapGeminiErrorToVietnamese(err: unknown): string {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '')
  const lower = msg.toLowerCase()

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated')
  ) {
    return vi.generate.errors.invalidKey
  }
  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit')
  ) {
    return vi.generate.errors.quota
  }
  if (
    lower.includes('safety') ||
    lower.includes('blocked') ||
    lower.includes('prohibited') ||
    lower.includes('policy')
  ) {
    return vi.generate.errors.safety
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('err_')) {
    return vi.generate.errors.network
  }
  return `${vi.generate.errors.unknown} (${msg})`
}

export async function generateImageWithGemini(
  apiKey: string,
  prompt: string,
  model: ImageModelId = DEFAULT_IMAGE_MODEL,
): Promise<GeneratedImageResult> {
  if (!apiKey.trim()) {
    throw new Error(vi.generate.errors.missingKey)
  }
  if (!prompt.trim()) {
    throw new Error(vi.generate.errors.emptyPrompt)
  }

  try {
    const ai = new GoogleGenAI({ apiKey: apiKey.trim() })
    const interaction = await ai.interactions.create({
      model,
      input: prompt.trim(),
    })

    const outputImage = interaction.output_image
    if (!outputImage || !outputImage.data) {
      throw new Error(vi.generate.errors.noImage)
    }

    const mimeType = outputImage.mime_type || 'image/png'
    const dataUrl = `data:${mimeType};base64,${outputImage.data}`
    const dims = await getImageDimensions(dataUrl)

    return {
      base64: outputImage.data,
      mimeType,
      dataUrl,
      width: dims.width,
      height: dims.height,
    }
  } catch (err) {
    if (err instanceof Error && Object.values(vi.generate.errors).includes(err.message as never)) {
      throw err
    }
    throw new Error(mapGeminiErrorToVietnamese(err))
  }
}

export async function testGeminiConnection(apiKey: string): Promise<void> {
  if (!apiKey.trim()) {
    throw new Error(vi.generate.errors.missingKey)
  }
  try {
    const ai = new GoogleGenAI({ apiKey: apiKey.trim() })
    await ai.models.get({ model: DEFAULT_IMAGE_MODEL })
  } catch (err) {
    throw new Error(mapGeminiErrorToVietnamese(err))
  }
}

function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => resolve({ width: 0, height: 0 })
    img.src = dataUrl
  })
}
