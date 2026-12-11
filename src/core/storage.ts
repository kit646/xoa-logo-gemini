const GEMINI_KEY_STORAGE = 'xlg_gemini_api_key'
const GITHUB_TOKEN_STORAGE = 'xlg_github_token'

export function loadGeminiApiKey(): string {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) ?? ''
  } catch {
    return ''
  }
}

export function saveGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim()
    if (trimmed) {
      localStorage.setItem(GEMINI_KEY_STORAGE, trimmed)
    } else {
      localStorage.removeItem(GEMINI_KEY_STORAGE)
    }
  } catch {
    // ignore storage errors
  }
}

export function loadGithubToken(): string {
  try {
    return localStorage.getItem(GITHUB_TOKEN_STORAGE) ?? ''
  } catch {
    return ''
  }
}

export function saveGithubToken(token: string): void {
  try {
    const trimmed = token.trim()
    if (trimmed) {
      localStorage.setItem(GITHUB_TOKEN_STORAGE, trimmed)
    } else {
      localStorage.removeItem(GITHUB_TOKEN_STORAGE)
    }
  } catch {
    // ignore storage errors
  }
}

export function clearAllCredentials(): void {
  try {
    localStorage.removeItem(GEMINI_KEY_STORAGE)
    localStorage.removeItem(GITHUB_TOKEN_STORAGE)
  } catch {
    // ignore
  }
}
