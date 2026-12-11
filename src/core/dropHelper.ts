export interface ExtractedDrop {
  files: File[]
  urls: string[]
}

/**
 * Extract image URLs from text/html (e.g. `<img src="...">` when dragging an image from another tab).
 */
export function extractImageUrlsFromHtml(html: string): string[] {
  if (!html) return []
  const urls: string[] = []
  const regex = /<img[^>]+src=["']([^"']+)["']/gi
  let match: RegExpExecArray | null
  while ((match = regex.exec(html)) !== null) {
    if (match[1]) {
      urls.push(match[1].replace(/&amp;/g, '&'))
    }
  }
  return urls
}

export function extractDropSources(dt: DataTransfer): ExtractedDrop {
  const files: File[] = []
  const seenFiles = new Set<string>()

  for (const file of Array.from(dt.files ?? [])) {
    const key = `${file.name}:${file.size}:${file.type}`
    if (!seenFiles.has(key)) {
      seenFiles.add(key)
      files.push(file)
    }
  }

  for (const item of Array.from(dt.items ?? [])) {
    if (item.kind === 'file') {
      const file = item.getAsFile()
      if (file) {
        const key = `${file.name}:${file.size}:${file.type}`
        if (!seenFiles.has(key)) {
          seenFiles.add(key)
          files.push(file)
        }
      }
    }
  }

  const urlSet = new Set<string>()

  const html = dt.getData('text/html')
  for (const u of extractImageUrlsFromHtml(html)) {
    urlSet.add(u)
  }

  const uriList = dt.getData('text/uri-list')
  if (uriList) {
    for (const line of uriList.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed && !trimmed.startsWith('#')) {
        urlSet.add(trimmed)
      }
    }
  }

  const plain = dt.getData('text/plain')?.trim()
  if (plain && /^(https?:|data:image\/)/i.test(plain)) {
    urlSet.add(plain)
  }

  return { files, urls: Array.from(urlSet) }
}
