import {
  base64ToBytes,
  bytesToBase64,
  computeSyncId,
  decryptJson,
  deriveAesKey,
  encryptJson,
} from './crypto'
import type { HistoryItem, SyncedSettings } from './db'

export const GITHUB_DATA_OWNER = 'kit646'
export const GITHUB_DATA_REPO = 'xoa-logo-gemini-data'

export interface ManifestItemMeta {
  id: string
  kind: HistoryItem['kind']
  filename: string
  prompt?: string
  width: number
  height: number
  createdAt: number
  updatedAt: number
  deleted?: boolean
}

export interface SyncManifest {
  version: 1
  settings: SyncedSettings
  items: Record<string, ManifestItemMeta>
}

export interface RemoteFile {
  content: string // UTF-8 string (our encrypted base64 payload)
  sha: string
}

export class ConflictError extends Error {
  constructor(message = 'GitHub 409 Conflict') {
    super(message)
    this.name = 'ConflictError'
  }
}

export interface RemoteStore {
  getFile(path: string): Promise<RemoteFile | null>
  getRawContent?(path: string): Promise<string | null>
  putFile(path: string, content: string, message: string, sha?: string): Promise<{ sha: string }>
}

export class GitHubRemoteStore implements RemoteStore {
  private readonly token: string
  private readonly owner: string
  private readonly repo: string

  constructor(token: string, owner = GITHUB_DATA_OWNER, repo = GITHUB_DATA_REPO) {
    this.token = token
    this.owner = owner
    this.repo = repo
  }

  private headers(): HeadersInit {
    return {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    }
  }

  async testRepoAccess(): Promise<void> {
    const res = await fetch(`https://api.github.com/repos/${this.owner}/${this.repo}`, {
      headers: this.headers(),
    })
    if (!res.ok) {
      throw new Error(`GitHub API ${res.status}: ${await res.text()}`)
    }
  }

  async getRawContent(path: string): Promise<string | null> {
    const res = await fetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/contents/${path}?t=${Date.now()}`,
      {
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: 'application/vnd.github.raw+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    )
    if (res.status === 404) return null
    if (res.ok) {
      return res.text()
    }
    const fallback = await this.getFile(path)
    return fallback?.content ?? null
  }

  async getFile(path: string): Promise<RemoteFile | null> {
    const res = await fetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/contents/${path}?t=${Date.now()}`,
      { headers: this.headers() },
    )
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(`GitHub GET ${path} thất bại (${res.status})`)
    }
    const json = (await res.json()) as { content?: string; sha: string; encoding?: string }
    if (json.content) {
      const rawBytes = base64ToBytes(json.content)
      const decoded = new TextDecoder().decode(rawBytes)
      return { content: decoded, sha: json.sha }
    }

    // Files > 1MB have empty `content` in GitHub Contents API; fetch via Git Blobs API (up to 100MB).
    if (json.sha) {
      const blobRes = await fetch(
        `https://api.github.com/repos/${this.owner}/${this.repo}/git/blobs/${json.sha}`,
        { headers: this.headers() },
      )
      if (!blobRes.ok) {
        throw new Error(`GitHub blob GET ${path} thất bại (${blobRes.status})`)
      }
      const blobJson = (await blobRes.json()) as { content?: string }
      if (blobJson.content) {
        const rawBytes = base64ToBytes(blobJson.content)
        const decoded = new TextDecoder().decode(rawBytes)
        return { content: decoded, sha: json.sha }
      }
    }

    return null
  }

  async putFile(
    path: string,
    content: string,
    message: string,
    sha?: string,
  ): Promise<{ sha: string }> {
    const encodedBase64 = bytesToBase64(new TextEncoder().encode(content))
    const body: Record<string, string> = {
      message,
      content: encodedBase64,
    }
    if (sha) body.sha = sha

    const res = await fetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/contents/${path}`,
      {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify(body),
      },
    )
    if (res.status === 409 || res.status === 422) {
      throw new ConflictError(`Conflict ${res.status} on ${path}`)
    }
    if (!res.ok) {
      throw new Error(`GitHub PUT ${path} thất bại (${res.status}): ${await res.text()}`)
    }
    const json = (await res.json()) as { content: { sha: string } }
    return { sha: json.content.sha }
  }
}

export interface LocalAdapter {
  getItems(): Promise<HistoryItem[]>
  putItems(items: HistoryItem[]): Promise<void>
  getSettings(): Promise<SyncedSettings>
  putSettings(settings: SyncedSettings): Promise<void>
}

export function mergeManifests(
  localItems: HistoryItem[],
  localSettings: SyncedSettings,
  remoteManifest: SyncManifest | null,
): {
  mergedManifest: SyncManifest
  needsRemoteUpdate: boolean
  itemsToDownload: string[]
  itemsToUpload: HistoryItem[]
} {
  const remote = remoteManifest ?? {
    version: 1 as const,
    settings: { updatedAt: 0 },
    items: {},
  }

  const localMap = new Map<string, HistoryItem>()
  for (const item of localItems) {
    localMap.set(item.id, item)
  }

  const mergedItems: Record<string, ManifestItemMeta> = {}
  const allIds = new Set<string>([...localMap.keys(), ...Object.keys(remote.items)])

  const itemsToDownload: string[] = []
  const itemsToUpload: HistoryItem[] = []
  let needsRemoteUpdate = remoteManifest === null

  for (const id of allIds) {
    const l = localMap.get(id)
    const r = remote.items[id]

    if (l && !r) {
      mergedItems[id] = toMeta(l)
      needsRemoteUpdate = true
      if (!l.deleted && l.dataUrl) {
        itemsToUpload.push(l)
      }
    } else if (!l && r) {
      mergedItems[id] = r
      if (!r.deleted) {
        itemsToDownload.push(id)
      }
    } else if (l && r) {
      if (l.updatedAt > r.updatedAt) {
        mergedItems[id] = toMeta(l)
        needsRemoteUpdate = true
        if (!l.deleted && l.dataUrl) {
          itemsToUpload.push(l)
        }
      } else if (r.updatedAt > l.updatedAt) {
        mergedItems[id] = r
        if (!r.deleted && !l.dataUrl) {
          itemsToDownload.push(id)
        }
      } else {
        // Equal timestamp: prefer remote metadata, keep local payload if present
        mergedItems[id] = r
        if (!r.deleted && !l.dataUrl) {
          itemsToDownload.push(id)
        }
      }
    }
  }

  const mergedSettings =
    localSettings.updatedAt >= remote.settings.updatedAt ? localSettings : remote.settings
  if (localSettings.updatedAt > remote.settings.updatedAt) {
    needsRemoteUpdate = true
  }

  return {
    mergedManifest: {
      version: 1,
      settings: mergedSettings,
      items: mergedItems,
    },
    needsRemoteUpdate,
    itemsToDownload,
    itemsToUpload,
  }
}

function toMeta(item: HistoryItem): ManifestItemMeta {
  return {
    id: item.id,
    kind: item.kind,
    filename: item.filename,
    prompt: item.prompt,
    width: item.width,
    height: item.height,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    deleted: item.deleted,
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return
  let index = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++]
      await worker(current)
    }
  })
  await Promise.all(runners)
}

export async function runSync(
  apiKey: string,
  remoteStore: RemoteStore,
  local: LocalAdapter,
  maxRetries = 4,
  onProgress?: () => Promise<void> | void,
): Promise<{ syncedAt: number; itemCount: number }> {
  const [syncId, aesKey] = await Promise.all([
    computeSyncId(apiKey),
    deriveAesKey(apiKey),
  ])

  const manifestPath = `data/${syncId}/manifest.enc`

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const [localItems, localSettings, remoteFile] = await Promise.all([
      local.getItems(),
      local.getSettings(),
      remoteStore.getFile(manifestPath),
    ])

    const remoteManifest = remoteFile
      ? await decryptJson<SyncManifest>(remoteFile.content, aesKey)
      : null

    const { mergedManifest, needsRemoteUpdate, itemsToDownload, itemsToUpload } = mergeManifests(
      localItems,
      localSettings,
      remoteManifest,
    )

    // 1. Upload new/updated local item payloads in parallel (skip ConflictError if immutable item already exists)
    await runWithConcurrency(itemsToUpload, 3, async (item) => {
      if (!item.dataUrl) return
      const itemPath = `data/${syncId}/items/${item.id}.enc`
      const encryptedPayload = await encryptJson({ dataUrl: item.dataUrl }, aesKey)
      try {
        await remoteStore.putFile(itemPath, encryptedPayload, `sync item ${item.id}`)
      } catch (err) {
        if (!(err instanceof ConflictError)) {
          throw err
        }
      }
    })

    // 2. Download missing remote item payloads in parallel & save progressively
    const localById = new Map(localItems.map((it) => [it.id, it]))

    await runWithConcurrency(itemsToDownload, 4, async (id) => {
      const meta = mergedManifest.items[id]
      if (!meta || meta.deleted) return
      const itemPath = `data/${syncId}/items/${id}.enc`
      const rawContent = remoteStore.getRawContent
        ? await remoteStore.getRawContent(itemPath)
        : (await remoteStore.getFile(itemPath))?.content ?? null
      let dataUrl: string | undefined
      if (rawContent) {
        const payload = await decryptJson<{ dataUrl: string }>(rawContent, aesKey)
        dataUrl = payload.dataUrl
      }
      const existingLocal = localById.get(id)
      await local.putItems([{ ...meta, dataUrl: dataUrl ?? existingLocal?.dataUrl }])
      if (onProgress) {
        await onProgress()
      }
    })

    // Also update local items whose metadata changed (e.g. tombstoned remotely)
    const metaUpdates: HistoryItem[] = []
    for (const [id, meta] of Object.entries(mergedManifest.items)) {
      const existing = localById.get(id)
      if (existing && meta.updatedAt > existing.updatedAt) {
        metaUpdates.push({
          ...meta,
          dataUrl: meta.deleted ? undefined : existing.dataUrl,
        })
      }
    }

    if (metaUpdates.length > 0) {
      await local.putItems(metaUpdates)
    }

    if (mergedManifest.settings.updatedAt > localSettings.updatedAt) {
      await local.putSettings(mergedManifest.settings)
    }

    // 3. Push merged manifest if needed (with sha optimistic concurrency)
    if (needsRemoteUpdate) {
      try {
        const encryptedManifest = await encryptJson(mergedManifest, aesKey)
        await remoteStore.putFile(
          manifestPath,
          encryptedManifest,
          `sync manifest ${new Date().toISOString()}`,
          remoteFile?.sha,
        )
      } catch (err) {
        if (err instanceof ConflictError && attempt < maxRetries - 1) {
          continue
        }
        throw err
      }
    }

    const activeCount = Object.values(mergedManifest.items).filter((m) => !m.deleted).length
    return { syncedAt: Date.now(), itemCount: activeCount }
  }

  throw new Error('Đồng bộ xung đột quá nhiều lần, vui lòng thử lại.')
}
