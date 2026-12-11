import { useCallback, useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { Eraser, History, RefreshCw, Settings, Sparkles, Wand2 } from 'lucide-react'

gsap.registerPlugin(useGSAP)
import {
  clearAllLocalData,
  getAllLocalItems,
  getLocalSettings,
  putLocalItem,
  putLocalSettings,
  putManyLocalItems,
  type HistoryItem,
} from './core/db'
import {
  clearAllCredentials,
  loadGeminiApiKey,
  loadGithubToken,
  saveGeminiApiKey,
  saveGithubToken,
} from './core/storage'
import { GitHubRemoteStore, runSync } from './core/syncEngine'
import { buildOutputFilename, encodeCanvasAsLosslessPng } from './core/imageExport'
import { processImageInWorker } from './core/workerClient'
import { vi } from './i18n/vi'
import { GeneratorTab, type GeneratedCard } from './components/GeneratorTab'
import { HistoryTab } from './components/HistoryTab'
import { RemoverTab, type ProcessedImageItem } from './components/RemoverTab'
import { SettingsTab } from './components/SettingsTab'

type TabId = 'remove' | 'generate' | 'history' | 'settings'

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('remove')
  const [apiKey, setApiKey] = useState<string>(() => loadGeminiApiKey())
  const [githubToken, setGithubToken] = useState<string>(() => loadGithubToken())
  const [removerItems, setRemoverItems] = useState<ProcessedImageItem[]>([])
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([])

  const [syncState, setSyncState] = useState<{
    status: 'idle' | 'syncing' | 'success' | 'error' | 'disabled'
    lastSyncedAt: number | null
    error?: string
  }>({
    status: loadGithubToken() ? 'idle' : 'disabled',
    lastSyncedAt: null,
  })

  const syncLockRef = useRef(false)
  const mainRef = useRef<HTMLElement>(null)
  const tabPanelRef = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (tabPanelRef.current) {
          gsap.fromTo(
            tabPanelRef.current,
            { autoAlpha: 0, y: 10 },
            {
              autoAlpha: 1,
              y: 0,
              duration: 0.24,
              ease: 'power2.out',
              clearProps: 'transform,opacity,visibility',
            },
          )
        }
      })
    },
    { dependencies: [activeTab], scope: mainRef },
  )

  const refreshLocalHistory = useCallback(async () => {
    const all = await getAllLocalItems()
    setHistoryItems(all)
  }, [])

  useEffect(() => {
    refreshLocalHistory()
  }, [refreshLocalHistory])

  const triggerSync = useCallback(async () => {
    const token = githubToken.trim()
    if (!token) {
      setSyncState({ status: 'disabled', lastSyncedAt: null })
      return
    }
    if (syncLockRef.current) return
    syncLockRef.current = true
    setSyncState((prev) => ({ ...prev, status: 'syncing', error: undefined }))

    try {
      const remote = new GitHubRemoteStore(token)
      const res = await runSync(
        token,
        remote,
        {
          getItems: getAllLocalItems,
          putItems: putManyLocalItems,
          getSettings: getLocalSettings,
          putSettings: putLocalSettings,
        },
        4,
        refreshLocalHistory,
      )
      await refreshLocalHistory()
      setSyncState({ status: 'success', lastSyncedAt: res.syncedAt })
    } catch (err) {
      setSyncState((prev) => ({
        status: 'error',
        lastSyncedAt: prev.lastSyncedAt,
        error: err instanceof Error ? err.message : String(err),
      }))
    } finally {
      syncLockRef.current = false
    }
  }, [githubToken, refreshLocalHistory])

  // Sync on open & every 60s
  useEffect(() => {
    if (!githubToken.trim()) {
      setSyncState({ status: 'disabled', lastSyncedAt: null })
      return
    }
    triggerSync()
    const timer = window.setInterval(() => {
      triggerSync()
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [githubToken, triggerSync])

  const handleSaveApiKey = (newKey: string) => {
    saveGeminiApiKey(newKey)
    setApiKey(newKey.trim())
  }

  const handleSaveCredentials = (newKey: string, newToken: string) => {
    saveGeminiApiKey(newKey)
    saveGithubToken(newToken)
    setApiKey(newKey.trim())
    setGithubToken(newToken.trim())
  }

  const handleLogoutDevice = async () => {
    clearAllCredentials()
    await clearAllLocalData()
    setApiKey('')
    setGithubToken('')
    setHistoryItems([])
    setSyncState({ status: 'disabled', lastSyncedAt: null })
  }

  const handleSaveCleanedToHistory = useCallback(
    async (item: {
      id: string
      filename: string
      width: number
      height: number
      dataUrl: string
    }) => {
      const now = Date.now()
      const record: HistoryItem = {
        id: item.id,
        kind: 'cleaned',
        filename: item.filename,
        width: item.width,
        height: item.height,
        dataUrl: item.dataUrl,
        createdAt: now,
        updatedAt: now,
      }
      await putLocalItem(record)
      await refreshLocalHistory()
      triggerSync()
    },
    [refreshLocalHistory, triggerSync],
  )

  const handleSaveGeneratedToHistory = useCallback(
    async (card: GeneratedCard) => {
      const now = Date.now()
      const record: HistoryItem = {
        id: card.id,
        kind: 'generated',
        filename: `gemini-${card.createdAt}.png`,
        prompt: card.prompt,
        width: card.width,
        height: card.height,
        dataUrl: card.dataUrl,
        createdAt: card.createdAt,
        updatedAt: now,
      }
      await putLocalItem(record)
      await refreshLocalHistory()
      triggerSync()
    },
    [refreshLocalHistory, triggerSync],
  )

  const handleDeleteHistoryItem = async (id: string) => {
    const existing = historyItems.find((it) => it.id === id)
    if (!existing) return
    await putLocalItem({
      ...existing,
      dataUrl: undefined,
      deleted: true,
      updatedAt: Date.now(),
    })
    await refreshLocalHistory()
    triggerSync()
  }

  const handleSendToRemover = async (dataUrl: string, filename: string) => {
    setActiveTab('remove')
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Không thể đọc ảnh'))
      img.src = dataUrl
    })
    const width = img.naturalWidth
    const height = img.naturalHeight
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const rgba = ctx.getImageData(0, 0, width, height).data

    const id = crypto.randomUUID()
    const cleanName = buildOutputFilename(filename)

    const placeholder: ProcessedImageItem = {
      id,
      filename: cleanName,
      width,
      height,
      originalUrl: dataUrl,
      cleanedUrl: dataUrl,
      rgba,
      detection: {
        detected: false,
        x: 0,
        y: 0,
        size: width > 1024 || height > 1024 ? 96 : 48,
        ncc: 0,
        nominalX: 0,
        nominalY: 0,
      },
      status: 'processing',
    }
    setRemoverItems((prev) => [placeholder, ...prev])

    const res = await processImageInWorker(rgba, width, height)
    const outCanvas = document.createElement('canvas')
    outCanvas.width = width
    outCanvas.height = height
    outCanvas.getContext('2d')!.putImageData(
      new ImageData(new Uint8ClampedArray(res.cleanedData), width, height),
      0,
      0,
    )
    const cleanedUrl = encodeCanvasAsLosslessPng(outCanvas)

    setRemoverItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, cleanedUrl, detection: res.detection, status: 'done' } : it,
      ),
    )

    if (res.detection.detected) {
      await handleSaveCleanedToHistory({
        id,
        filename: cleanName,
        width,
        height,
        dataUrl: cleanedUrl,
      })
    }
  }

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'remove', label: vi.tabs.remove, icon: <Eraser className="h-4 w-4" /> },
    { id: 'generate', label: vi.tabs.generate, icon: <Wand2 className="h-4 w-4" /> },
    { id: 'history', label: vi.tabs.history, icon: <History className="h-4 w-4" /> },
    { id: 'settings', label: vi.tabs.settings, icon: <Settings className="h-4 w-4" /> },
  ]

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0D12] text-[#F1F5F9]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#1E2433] bg-[#0B0D12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0EA5E9]/15 text-[#38BDF8]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">{vi.app.name}</h1>
              <p className="hidden text-[11px] text-slate-400 sm:block">{vi.app.tagline}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {githubToken && (
              <button
                type="button"
                onClick={triggerSync}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#1E2433] bg-[#13161F] px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-[#38BDF8]/50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${
                    syncState.status === 'syncing' ? 'animate-spin text-[#38BDF8]' : 'text-emerald-400'
                  }`}
                />
                <span>
                  {syncState.status === 'syncing'
                    ? vi.settings.syncInProgress
                    : syncState.status === 'error'
                      ? vi.settings.syncError
                      : vi.settings.syncIdle}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
          {tabs.map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                    : 'text-slate-400 hover:bg-[#13161F] hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            )
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main ref={mainRef} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        <div ref={tabPanelRef}>
        {activeTab === 'remove' && (
          <RemoverTab
            items={removerItems}
            setItems={setRemoverItems}
            onSaveCleanedToHistory={handleSaveCleanedToHistory}
          />
        )}
        {activeTab === 'generate' && (
          <GeneratorTab
            apiKey={apiKey}
            onSaveApiKey={handleSaveApiKey}
            onSendToRemover={handleSendToRemover}
            onSaveGeneratedToHistory={handleSaveGeneratedToHistory}
          />
        )}
        {activeTab === 'history' && (
          <HistoryTab
            items={historyItems}
            isSyncing={syncState.status === 'syncing'}
            canSync={Boolean(githubToken.trim())}
            syncStatus={syncState.status}
            lastSyncedAt={syncState.lastSyncedAt}
            syncError={syncState.error}
            onSyncNow={triggerSync}
            onOpenSettings={() => setActiveTab('settings')}
            onDeleteItem={handleDeleteHistoryItem}
            onSendToRemover={handleSendToRemover}
          />
        )}
        {activeTab === 'settings' && (
          <SettingsTab
            apiKey={apiKey}
            githubToken={githubToken}
            syncState={syncState}
            onSaveCredentials={handleSaveCredentials}
            onSyncNow={triggerSync}
            onLogoutDevice={handleLogoutDevice}
          />
        )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#1E2433] bg-[#0B0D12] py-4">
        <div className="mx-auto max-w-6xl px-4 text-center text-xs text-slate-400 sm:px-6">
          {vi.app.footerNote}
        </div>
      </footer>
    </div>
  )
}

export default App
