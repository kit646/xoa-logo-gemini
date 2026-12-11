export type ParsedShareInput =
  | { kind: 'empty' }
  | { kind: 'gemini_share'; shareUrl: string; code: string }
  | { kind: 'direct_url'; url: string }

/**
 * Parse a pasted Gemini share code (e.g. `oCsGNGvBdFst`), `share.gemini.google/oCsGNGvBdFst`,
 * `gemini.google.com/share/...`, or a direct image URL.
 */
export function parseShareInput(raw: string): ParsedShareInput {
  const trimmed = raw.trim()
  if (!trimmed) return { kind: 'empty' }

  if (/^data:image\//i.test(trimmed)) {
    return { kind: 'direct_url', url: trimmed }
  }

  const withScheme =
    /^https?:\/\//i.test(trimmed) || !trimmed.includes('.')
      ? trimmed
      : `https://${trimmed}`

  // Bare share code like "oCsGNGvBdFst"
  if (/^[A-Za-z0-9_-]{6,32}$/.test(trimmed)) {
    return {
      kind: 'gemini_share',
      code: trimmed,
      shareUrl: `https://share.gemini.google/${trimmed}`,
    }
  }

  try {
    const u = new URL(withScheme)
    if (
      u.hostname === 'share.gemini.google' ||
      (u.hostname === 'gemini.google.com' && u.pathname.startsWith('/share/'))
    ) {
      const parts = u.pathname.split('/').filter(Boolean)
      const code = parts[parts.length - 1] ?? ''
      return {
        kind: 'gemini_share',
        code,
        shareUrl: u.toString(),
      }
    }
    return { kind: 'direct_url', url: u.toString() }
  } catch {
    return { kind: 'direct_url', url: trimmed }
  }
}
