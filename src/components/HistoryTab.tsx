import { useState } from 'react'
import { Download, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import type { HistoryItem } from '../core/db'
import { vi } from '../i18n/vi'

interface HistoryTabProps {
  items: HistoryItem[]
  isSyncing: boolean
  canSync: boolean
  syncStatus: 'idle' | 'syncing' | 'success' | 'error' | 'disabled'
  lastSyncedAt: number | null
  syncError?: string
  onSyncNow: () => void
  onOpenSettings: () => void
  onDeleteItem: (id: string) => void
  onSendToRemover: (dataUrl: string, filename: string) => void
}

export function HistoryTab({
  items,
  isSyncing,
  canSync,
  syncStatus,
  lastSyncedAt,
  syncError,
  onSyncNow,
  onOpenSettings,
  onDeleteItem,
  onSendToRemover,
}: HistoryTabProps) {
  const [filter, setFilter] = useState<'all' | 'generated' | 'cleaned'>('all')
  const [syncWarning, setSyncWarning] = useState(false)

  const visibleItems = items
    .filter((it) => !it.deleted)
    .filter((it) => (filter === 'all' ? true : it.kind === filter))
    .sort((a, b) => b.createdAt - a.createdAt)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1E2433] bg-[#13161F] p-4 sm:p-5">
        <div>
          <h2 className="text-base font-semibold text-white">{vi.history.title}</h2>
          <p className="mt-0.5 text-xs text-slate-400">{vi.history.subtitle}</p>
        </div>

        <button
          type="button"
          disabled={isSyncing}
          onClick={() => {
            if (!canSync) {
              setSyncWarning(true)
              return
            }
            setSyncWarning(false)
            onSyncNow()
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-medium text-white hover:bg-[#0284C7] disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          {isSyncing ? vi.history.syncing : vi.history.syncNow}
        </button>
      </div>

      {syncStatus === 'success' && lastSyncedAt && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
          {vi.settings.syncSuccess} {new Date(lastSyncedAt).toLocaleTimeString('vi-VN')}
        </div>
      )}

      {syncStatus === 'error' && syncError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {vi.settings.syncError}: {syncError}
        </div>
      )}

      {syncWarning && !canSync && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <span>{vi.history.missingSyncCreds}</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg bg-amber-500/20 px-3 py-1.5 font-medium text-amber-100 hover:bg-amber-500/30"
          >
            {vi.history.goToSettings}
          </button>
        </div>
      )}

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', vi.history.filterAll],
            ['generated', vi.history.filterGenerated],
            ['cleaned', vi.history.filterCleaned],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors ${
              filter === key
                ? 'bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40'
                : 'bg-[#13161F] text-slate-300 border border-[#1E2433] hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {visibleItems.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#1E2433] bg-[#13161F]"
            >
              {item.dataUrl ? (
                <img
                  src={item.dataUrl}
                  alt={item.filename}
                  className="aspect-video w-full object-cover bg-[#0B0D12]"
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center bg-[#0B0D12] text-xs text-slate-500">
                  {item.filename}
                </div>
              )}

              <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        item.kind === 'generated'
                          ? 'bg-sky-500/15 text-sky-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {item.kind === 'generated'
                        ? vi.history.typeGenerated
                        : vi.history.typeCleaned}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {new Date(item.createdAt).toLocaleString('vi-VN')}
                    </span>
                  </div>
                  <p className="truncate text-xs font-medium text-slate-200">{item.filename}</p>
                  {item.prompt && (
                    <p className="line-clamp-2 text-xs text-slate-400">{item.prompt}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {item.dataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        const a = document.createElement('a')
                        a.href = item.dataUrl!
                        a.download = item.filename
                        a.click()
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#252C3D] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1C212E]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {vi.history.download}
                    </button>
                  )}
                  {item.dataUrl && item.kind === 'generated' && (
                    <button
                      type="button"
                      onClick={() => onSendToRemover(item.dataUrl!, item.filename)}
                      className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#0EA5E9] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#0284C7]"
                    >
                      {vi.history.openInRemover}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteItem(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#252C3D] px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {vi.history.deleteItem}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1E2433] bg-[#13161F]/40 py-10 text-center text-sm text-slate-400">
          {vi.history.empty}
        </div>
      )}
    </div>
  )
}
