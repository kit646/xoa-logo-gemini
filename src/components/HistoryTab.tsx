import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { Download, Eye, RefreshCw, Sparkles, Trash2, X } from 'lucide-react'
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
  const [previewItem, setPreviewItem] = useState<HistoryItem | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (!gridRef.current) return
        const cards = gridRef.current.querySelectorAll('.perf-card')
        if (cards.length > 0) {
          gsap.fromTo(
            cards,
            { autoAlpha: 0, y: 12 },
            {
              autoAlpha: 1,
              y: 0,
              duration: 0.28,
              stagger: 0.035,
              ease: 'power2.out',
              clearProps: 'transform,opacity,visibility',
            },
          )
        }
      })
    },
    { dependencies: [filter, items.length], scope: gridRef },
  )

  useGSAP(
    () => {
      if (!previewItem || !modalRef.current) return
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          modalRef.current,
          { autoAlpha: 0, scale: 0.96 },
          {
            autoAlpha: 1,
            scale: 1,
            duration: 0.2,
            ease: 'power3.out',
            clearProps: 'transform,opacity,visibility',
          },
        )
      })
    },
    { dependencies: [previewItem?.id] },
  )

  useEffect(() => {
    if (!previewItem) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewItem(null)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [previewItem])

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
        <div ref={gridRef} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="perf-card flex flex-col overflow-hidden rounded-2xl border border-[#1E2433] bg-[#13161F]"
            >
              {item.dataUrl ? (
                <button
                  type="button"
                  onClick={() => setPreviewItem(item)}
                  className="group relative aspect-video w-full overflow-hidden bg-[#0B0D12] text-left"
                >
                  <img
                    src={item.dataUrl}
                    alt={item.filename}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[11px] font-medium text-white opacity-90 backdrop-blur-sm transition-opacity group-hover:opacity-100">
                    <Eye className="h-3 w-3 text-[#38BDF8]" />
                    {vi.history.viewImage}
                  </span>
                </button>
              ) : (
                <div className="flex aspect-video w-full flex-col items-center justify-center gap-1.5 bg-[#0B0D12] px-4 text-center text-xs text-slate-400">
                  <span className="font-mono text-[11px] text-slate-500">{item.filename}</span>
                  <span className="text-[11px] text-amber-300/80">{vi.history.pendingImage}</span>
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
                      onClick={async () => {
                        const res = await fetch(item.dataUrl!)
                        const blob = await res.blob()
                        const url = URL.createObjectURL(blob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = item.filename
                        document.body.appendChild(a)
                        a.click()
                        a.remove()
                        window.setTimeout(() => URL.revokeObjectURL(url), 5000)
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

      {/* Full-image Lightbox Preview */}
      {previewItem && previewItem.dataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setPreviewItem(null)}
        >
          <div
            ref={modalRef}
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#252C3D] bg-[#0F121A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#1E2433] px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{previewItem.filename}</p>
                <p className="font-mono text-[11px] text-slate-400">
                  {previewItem.width}×{previewItem.height} •{' '}
                  {new Date(previewItem.createdAt).toLocaleString('vi-VN')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label={vi.history.closePreview}
                className="rounded-lg border border-[#252C3D] p-1.5 text-slate-300 hover:bg-[#1C212E] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="checkerboard-bg flex flex-1 items-center justify-center overflow-auto p-3">
              <img
                src={previewItem.dataUrl}
                alt={previewItem.filename}
                className="max-h-[68vh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E2433] px-4 py-3">
              {previewItem.prompt ? (
                <p className="line-clamp-2 flex-1 text-xs text-slate-300">{previewItem.prompt}</p>
              ) : (
                <span />
              )}
              <div className="flex flex-wrap gap-2">
                {previewItem.kind === 'generated' && (
                  <button
                    type="button"
                    onClick={() => {
                      const url = previewItem.dataUrl!
                      const name = previewItem.filename
                      setPreviewItem(null)
                      onSendToRemover(url, name)
                    }}
                    className="rounded-xl border border-[#252C3D] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1C212E]"
                  >
                    {vi.history.openInRemover}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const a = document.createElement('a')
                    a.href = previewItem.dataUrl!
                    a.download = previewItem.filename
                    a.click()
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-medium text-white hover:bg-[#0284C7]"
                >
                  <Download className="h-4 w-4" />
                  {vi.history.download}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
