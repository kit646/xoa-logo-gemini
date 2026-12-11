export type HistoryItemKind = 'generated' | 'cleaned'

export interface HistoryItem {
  id: string
  kind: HistoryItemKind
  filename: string
  prompt?: string
  width: number
  height: number
  dataUrl?: string
  createdAt: number
  updatedAt: number
  deleted?: boolean
}

export interface SyncedSettings {
  lastPrompt?: string
  updatedAt: number
}

const DB_NAME = 'xoa-logo-gemini-db'
const DB_VERSION = 1
const ITEMS_STORE = 'items'
const META_STORE = 'meta'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(ITEMS_STORE)) {
        db.createObjectStore(ITEMS_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function getAllLocalItems(): Promise<HistoryItem[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ITEMS_STORE, 'readonly')
    const store = tx.objectStore(ITEMS_STORE)
    const req = store.getAll()
    req.onsuccess = () => resolve((req.result as HistoryItem[]) ?? [])
    req.onerror = () => reject(req.error)
  })
}

export async function putLocalItem(item: HistoryItem): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ITEMS_STORE, 'readwrite')
    tx.objectStore(ITEMS_STORE).put(item)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function putManyLocalItems(items: HistoryItem[]): Promise<void> {
  if (items.length === 0) return
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ITEMS_STORE, 'readwrite')
    const store = tx.objectStore(ITEMS_STORE)
    for (const item of items) {
      store.put(item)
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function getLocalSettings(): Promise<SyncedSettings> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readonly')
    const req = tx.objectStore(META_STORE).get('settings')
    req.onsuccess = () => {
      const row = req.result as { key: string; value: SyncedSettings } | undefined
      resolve(row?.value ?? { updatedAt: 0 })
    }
    req.onerror = () => reject(req.error)
  })
}

export async function putLocalSettings(settings: SyncedSettings): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readwrite')
    tx.objectStore(META_STORE).put({ key: 'settings', value: settings })
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function clearAllLocalData(): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction([ITEMS_STORE, META_STORE], 'readwrite')
    tx.objectStore(ITEMS_STORE).clear()
    tx.objectStore(META_STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
