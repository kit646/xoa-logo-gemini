import { describe, expect, it, vi } from 'vitest'
import type { HistoryItem, SyncedSettings } from './db'
import {
  ConflictError,
  GitHubRemoteStore,
  runSync,
  type LocalAdapter,
  type RemoteFile,
  type RemoteStore,
} from './syncEngine'

class InMemoryRemoteStore implements RemoteStore {
  files = new Map<string, { content: string; sha: string }>()
  private seq = 0
  injectConflictOnce = false

  async getFile(path: string): Promise<RemoteFile | null> {
    const f = this.files.get(path)
    return f ? { ...f } : null
  }

  async putFile(
    path: string,
    content: string,
    _message: string,
    sha?: string,
  ): Promise<{ sha: string }> {
    if (this.injectConflictOnce && path.endsWith('manifest.enc')) {
      this.injectConflictOnce = false
      throw new ConflictError('Simulated 409 Conflict')
    }
    const existing = this.files.get(path)
    if (existing && existing.sha !== sha) {
      throw new ConflictError('SHA mismatch')
    }
    if (!existing && sha) {
      throw new ConflictError('Unexpected SHA for new file')
    }
    const nextSha = `sha-${++this.seq}`
    this.files.set(path, { content, sha: nextSha })
    return { sha: nextSha }
  }
}

function makeLocalAdapter(initialItems: HistoryItem[] = []): LocalAdapter & {
  items: Map<string, HistoryItem>
  settings: SyncedSettings
} {
  const items = new Map<string, HistoryItem>()
  for (const it of initialItems) items.set(it.id, it)
  let settings: SyncedSettings = { updatedAt: 0 }

  return {
    items,
    get settings() {
      return settings
    },
    async getItems() {
      return Array.from(items.values())
    },
    async putItems(list) {
      for (const it of list) items.set(it.id, it)
    },
    async getSettings() {
      return settings
    },
    async putSettings(s) {
      settings = s
    },
  }
}

describe('syncEngine', () => {
  it('merges concurrent edits from 2 machines without losing data and handles 409 retry', async () => {
    const apiKey = 'AIza-shared-sync-key'
    const remote = new InMemoryRemoteStore()

    const machineA = makeLocalAdapter([
      {
        id: 'item-a',
        kind: 'generated',
        filename: 'a.png',
        prompt: 'Mèo A',
        width: 512,
        height: 512,
        dataUrl: 'data:image/png;base64,AAAA',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ])

    const machineB = makeLocalAdapter([
      {
        id: 'item-b',
        kind: 'cleaned',
        filename: 'b.png',
        width: 1024,
        height: 1024,
        dataUrl: 'data:image/png;base64,BBBB',
        createdAt: 2000,
        updatedAt: 2000,
      },
    ])

    // Machine A syncs first
    await runSync(apiKey, remote, machineA)
    // Inject a 409 conflict on Machine B's manifest push to verify retry
    remote.injectConflictOnce = true
    await runSync(apiKey, remote, machineB)
    // Machine A syncs again to receive item-b
    await runSync(apiKey, remote, machineA)

    expect(machineA.items.has('item-a')).toBe(true)
    expect(machineA.items.has('item-b')).toBe(true)
    expect(machineB.items.has('item-a')).toBe(true)
    expect(machineB.items.has('item-b')).toBe(true)
    expect(machineA.items.get('item-b')?.dataUrl).toBe('data:image/png;base64,BBBB')
    expect(machineB.items.get('item-a')?.dataUrl).toBe('data:image/png;base64,AAAA')

    // Machine A deletes item-a (tombstone)
    machineA.items.set('item-a', {
      ...machineA.items.get('item-a')!,
      deleted: true,
      dataUrl: undefined,
      updatedAt: 3000,
    })

    await runSync(apiKey, remote, machineA)
    await runSync(apiKey, remote, machineB)

    expect(machineB.items.get('item-a')?.deleted).toBe(true)
    expect(machineB.items.get('item-b')?.deleted).toBeUndefined()
  })

  it('isolates data between different API keys', async () => {
    const remote = new InMemoryRemoteStore()
    const machineA = makeLocalAdapter([
      {
        id: 'secret-a',
        kind: 'generated',
        filename: 'a.png',
        width: 512,
        height: 512,
        dataUrl: 'data:image/png;base64,AAAA',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ])
    const machineOther = makeLocalAdapter([])

    await runSync('AIza-key-1', remote, machineA)
    await runSync('AIza-key-2', remote, machineOther)

    expect(machineOther.items.size).toBe(0)
  })

  it('fetches >1MB files via Git Blobs API when Contents API omits content', async () => {
    const payload = 'encrypted-large-payload'
    const base64Payload = btoa(payload)
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/contents/')) {
        return new Response(
          JSON.stringify({ content: '', encoding: 'none', sha: 'blob-sha-123' }),
          { status: 200 },
        )
      }
      if (url.includes('/git/blobs/blob-sha-123')) {
        return new Response(
          JSON.stringify({ content: base64Payload, encoding: 'base64' }),
          { status: 200 },
        )
      }
      return new Response('Not Found', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    try {
      const store = new GitHubRemoteStore('fake-token')
      const file = await store.getFile('data/abc/items/1.enc')
      expect(file).toEqual({ content: payload, sha: 'blob-sha-123' })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
