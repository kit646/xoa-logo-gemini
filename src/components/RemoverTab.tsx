import { useCallback, useEffect, useRef, useState } from 'react'
import JSZip from 'jszip'
import {
  Archive,
  CheckCircle2,
  ClipboardPaste,
  Crop,
  Download,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Trash2,
  AlertTriangle,
} from 'lucide-react'
import type { CropRect } from '../core/cropHelper'
import { buildOutputFilename, encodeCanvasAsLosslessPng } from '../core/imageExport'
import { parseShareInput } from '../core/shareLinkHelper'
import type { DetectionResult } from '../core/watermark'
import { extractDropSources } from '../core/dropHelper'
import { processImageInWorker } from '../core/workerClient'
import { vi } from '../i18n/vi'
import { BeforeAfterCompare } from './BeforeAfterCompare'
import { CropEditor } from './CropEditor'

export interface ProcessedImageItem {
  id: string
  filename: string
  width: number
  height: number
  originalUrl: string
  cleanedUrl: string
  croppedUrl?: string
  cropRect?: CropRect | null
  rgba: Uint8ClampedArray
  detection: DetectionResult
  status: 'processing' | 'done' | 'error'
}

interface RemoverTabProps {
  items: ProcessedImageItem[]
  setItems: React.Dispatch<React.SetStateAction<ProcessedImageItem[]>>
  onSaveCleanedToHistory: (item: {
    id: string
    filename: string
    width: number
    height: number
    dataUrl: string
  }) => void
}

async function decodeImageFile(file: File | Blob, filename: string): Promise<{
  width: number
  height: number
  rgba: Uint8ClampedArray
  originalUrl: string
  filename: string
}> {
  const originalUrl = URL.createObjectURL(file)
  const img = new Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Không thể đọc tệp ảnh'))
    img.src = originalUrl
  })
  const width = img.naturalWidth
  const height = img.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  const imageData = ctx.getImageData(0, 0, width, height)
  return {
    width,
    height,
    rgba: imageData.data,
    originalUrl,
    filename,
  }
}

function rgbaToDataUrl(rgba: Uint8ClampedArray, width: number, height: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height)
  ctx.putImageData(imgData, 0, 0)
  return encodeCanvasAsLosslessPng(canvas)
}

async function downloadUrlAsPngBlob(url: string, filename: string): Promise<void> {
  const res = await fetch(url)
  const blob = await res.blob()
  const blobUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000)
}

export function RemoverTab({ items, setItems, onSaveCleanedToHistory }: RemoverTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isZipping, setIsZipping] = useState(false)
  const [showCropEditor, setShowCropEditor] = useState(false)
  const [dropError, setDropError] = useState<string | null>(null)
  const [shareInput, setShareInput] = useState('')
  const [shareInfo, setShareInfo] = useState<{ shareUrl: string; message: string } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const activeItem = items.find((it) => it.id === selectedId) ?? items[0] ?? null

  const enqueueFiles = useCallback(
    async (fileList: File[]) => {
      const valid = fileList.filter((f) =>
        ['image/png', 'image/jpeg', 'image/webp'].includes(f.type) ||
        /\.(png|jpe?g|webp)$/i.test(f.name) ||
        f.type === '',
      )
      if (valid.length === 0) return
      setDropError(null)

      for (const file of valid) {
        const id = crypto.randomUUID()
        const baseName = file.name || `gemini-${Date.now()}`
        const cleanName = buildOutputFilename(baseName)
        try {
          const decoded = await decodeImageFile(file, cleanName)
          const placeholder: ProcessedImageItem = {
            id,
            filename: cleanName,
            width: decoded.width,
            height: decoded.height,
            originalUrl: decoded.originalUrl,
            cleanedUrl: decoded.originalUrl,
            rgba: decoded.rgba,
            detection: {
              detected: false,
              x: 0,
              y: 0,
              size: decoded.width > 1024 || decoded.height > 1024 ? 96 : 48,
              ncc: 0,
              nominalX: 0,
              nominalY: 0,
            },
            status: 'processing',
          }

          setItems((prev) => [placeholder, ...prev])
          setSelectedId(id)

          const res = await processImageInWorker(decoded.rgba, decoded.width, decoded.height)
          const cleanedUrl = rgbaToDataUrl(res.cleanedData, decoded.width, decoded.height)

          setItems((prev) =>
            prev.map((it) =>
              it.id === id
                ? {
                    ...it,
                    cleanedUrl,
                    detection: res.detection,
                    status: 'done',
                  }
                : it,
            ),
          )

          if (res.detection.detected) {
            onSaveCleanedToHistory({
              id,
              filename: cleanName,
              width: decoded.width,
              height: decoded.height,
              dataUrl: cleanedUrl,
            })
          }
        } catch {
          setItems((prev) =>
            prev.map((it) => (it.id === id ? { ...it, status: 'error' } : it)),
          )
        }
      }
    },
    [onSaveCleanedToHistory, setItems],
  )

  const handleDropDataTransfer = useCallback(
    async (dt: DataTransfer) => {
      setDropError(null)
      const { files, urls } = extractDropSources(dt)
      if (files.length > 0) {
        await enqueueFiles(files)
        return
      }
      if (urls.length === 0) return

      const fetchedFiles: File[] = []
      let hadCorsFailure = false

      for (const url of urls) {
        try {
          const res = await fetch(url, { mode: url.startsWith('data:') ? 'same-origin' : 'cors' })
          if (!res.ok) {
            hadCorsFailure = true
            continue
          }
          const blob = await res.blob()
          if (!blob.type.startsWith('image/') && !url.startsWith('data:image/')) {
            continue
          }
          const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'
          fetchedFiles.push(new File([blob], `gemini-keo-tha-${Date.now()}.${ext}`, { type: blob.type || 'image/png' }))
        } catch {
          hadCorsFailure = true
        }
      }

      if (fetchedFiles.length > 0) {
        await enqueueFiles(fetchedFiles)
      } else if (hadCorsFailure) {
        setDropError(vi.remove.corsBlockedError)
      }
    },
    [enqueueFiles],
  )

  // Global Ctrl+V paste support
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const clipboardItems = e.clipboardData?.items
      if (!clipboardItems) return
      const files: File[] = []
      for (const item of clipboardItems) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) files.push(file)
        }
      }
      if (files.length > 0) {
        enqueueFiles(files)
      }
    }
    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [enqueueFiles])

  const handleManualApply = async (
    id: string,
    x: number,
    y: number,
    force: boolean,
    strength?: number,
    forceInpaint?: boolean,
  ) => {
    const target = items.find((it) => it.id === id)
    if (!target) return
    const res = await processImageInWorker(target.rgba, target.width, target.height, {
      x,
      y,
      force,
      strength,
      forceInpaint,
    })
    const cleanedUrl = rgbaToDataUrl(res.cleanedData, target.width, target.height)
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? { ...it, cleanedUrl, detection: res.detection, status: 'done' }
          : it,
      ),
    )
    onSaveCleanedToHistory({
      id,
      filename: target.filename,
      width: target.width,
      height: target.height,
      dataUrl: cleanedUrl,
    })
  }

  const handleResetAuto = async (id: string) => {
    const target = items.find((it) => it.id === id)
    if (!target) return
    const res = await processImageInWorker(target.rgba, target.width, target.height)
    const cleanedUrl = rgbaToDataUrl(res.cleanedData, target.width, target.height)
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? { ...it, cleanedUrl, detection: res.detection, status: 'done' }
          : it,
      ),
    )
  }

  const handlePasteButton = async () => {
    setDropError(null)
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setDropError(vi.remove.pasteEmptyError)
      return
    }
    try {
      const clipboardItems = await navigator.clipboard.read()
      const files: File[] = []
      for (const item of clipboardItems) {
        const imgType = item.types.find((t) => t.startsWith('image/'))
        if (imgType) {
          const blob = await item.getType(imgType)
          const ext = imgType === 'image/jpeg' ? 'jpg' : imgType === 'image/webp' ? 'webp' : 'png'
          files.push(new File([blob], `gemini-dan-${Date.now()}.${ext}`, { type: imgType }))
        }
      }
      if (files.length === 0) {
        setDropError(vi.remove.pasteEmptyError)
        return
      }
      await enqueueFiles(files)
      // Warn if mobile clipboard gave a low-resolution preview (< 800px)
      const firstUrl = URL.createObjectURL(files[0])
      const probe = new Image()
      probe.onload = () => {
        if (Math.max(probe.naturalWidth, probe.naturalHeight) < 800) {
          setDropError(vi.remove.lowResClipboardHint)
        }
        URL.revokeObjectURL(firstUrl)
      }
      probe.src = firstUrl
    } catch {
      setDropError(vi.remove.pasteEmptyError)
    }
  }

  const handleShareSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setDropError(null)
    setShareInfo(null)
    const parsed = parseShareInput(shareInput)
    if (parsed.kind === 'empty') return

    if (parsed.kind === 'gemini_share') {
      setShareInfo({
        shareUrl: parsed.shareUrl,
        message: vi.remove.shareLinkNotice,
      })
      return
    }

    try {
      const res = await fetch(parsed.url, {
        mode: parsed.url.startsWith('data:') ? 'same-origin' : 'cors',
      })
      if (!res.ok) {
        setDropError(vi.remove.corsBlockedError)
        return
      }
      const blob = await res.blob()
      if (!blob.type.startsWith('image/') && !parsed.url.startsWith('data:image/')) {
        setDropError(vi.remove.corsBlockedError)
        return
      }
      const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'
      const file = new File([blob], `gemini-link-${Date.now()}.${ext}`, {
        type: blob.type || 'image/png',
      })
      await enqueueFiles([file])
      setShareInput('')
    } catch {
      setDropError(vi.remove.corsBlockedError)
    }
  }

  const handleDownloadSingle = (item: ProcessedImageItem) => {
    downloadUrlAsPngBlob(item.croppedUrl ?? item.cleanedUrl, item.filename)
  }

  const handleDownloadAllZip = async () => {
    if (items.length === 0) return
    setIsZipping(true)
    try {
      const zip = new JSZip()
      for (const item of items) {
        const res = await fetch(item.croppedUrl ?? item.cleanedUrl)
        const blob = await res.blob()
        zip.file(item.filename, blob)
      }
      const content = await zip.generateAsync({ type: 'blob' })
      const url = URL.createObjectURL(content)
      const a = document.createElement('a')
      a.href = url
      a.download = `xoa-logo-gemini-${Date.now()}.zip`
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setIsZipping(false)
    }
  }

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => {
        e.preventDefault()
        setIsDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false)
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        setIsDragging(false)
        handleDropDataTransfer(e.dataTransfer)
      }}
    >
      {/* Dropzone */}
      <div
        className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-9 text-center transition-colors ${
          isDragging
            ? 'border-[#38BDF8] bg-[#38BDF8]/10'
            : 'border-[#252C3D] bg-[#13161F]/70 hover:border-[#38BDF8]/60'
        }`}
      >
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#38BDF8]/15 text-[#38BDF8]">
          <ImagePlus className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold text-white">{vi.remove.dropTitle}</h2>
        <p className="mt-1 max-w-xl text-xs text-slate-400">{vi.remove.dropHint}</p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl bg-[#0EA5E9] px-4 py-2 text-sm font-medium text-white hover:bg-[#0284C7] transition-colors"
          >
            {vi.remove.selectFiles}
          </button>
          <button
            type="button"
            onClick={handlePasteButton}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#252C3D] bg-[#0B0D12] px-4 py-2 text-sm font-medium text-slate-200 hover:border-[#38BDF8]/60 hover:text-white transition-colors"
          >
            <ClipboardPaste className="h-4 w-4 text-[#38BDF8]" />
            {vi.remove.pasteClipboard}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) enqueueFiles(Array.from(e.target.files))
              e.target.value = ''
            }}
          />
        </div>
      </div>

      {dropError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {dropError}
        </div>
      )}

      {/* Share Link / Direct Image URL Input */}
      <form
        onSubmit={handleShareSubmit}
        className="space-y-2.5 rounded-2xl border border-[#1E2433] bg-[#13161F]/70 p-4"
      >
        <label className="flex items-center gap-2 text-xs font-medium text-slate-200">
          <Link2 className="h-4 w-4 text-[#38BDF8]" />
          <span>{vi.remove.shareLinkLabel}</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={shareInput}
            onChange={(e) => {
              setShareInput(e.target.value)
              setShareInfo(null)
            }}
            placeholder={vi.remove.shareLinkPlaceholder}
            className="min-w-[220px] flex-1 rounded-xl border border-[#252C3D] bg-[#0B0D12] px-3.5 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-medium text-white hover:bg-[#0284C7] transition-colors"
          >
            {vi.remove.shareLinkSubmit}
          </button>
        </div>

        {shareInfo && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3.5 py-2.5 text-xs text-slate-200">
            <span className="flex-1">{shareInfo.message}</span>
            <a
              href={shareInfo.shareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-1.5 font-medium text-white hover:bg-[#0284C7]"
            >
              <span>{vi.remove.shareLinkOpen}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </form>

      {/* Action Bar & Queue */}
      {items.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {items.map((item) => {
                const isActive = activeItem?.id === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition-colors ${
                      isActive
                        ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-white'
                        : 'border-[#1E2433] bg-[#13161F] text-slate-300 hover:border-[#2E374D]'
                    }`}
                  >
                    <img
                      src={item.cleanedUrl}
                      alt={item.filename}
                      className="h-6 w-6 rounded object-cover"
                    />
                    <span className="max-w-[140px] truncate">{item.filename}</span>
                    {item.status === 'processing' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#38BDF8]" />
                    )}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2">
              {items.length > 1 && (
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={handleDownloadAllZip}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Archive className="h-4 w-4" />
                  {isZipping ? vi.remove.zipping : vi.remove.downloadAllZip}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setItems([])
                  setSelectedId(null)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#252C3D] bg-[#13161F] px-3 py-2 text-xs text-slate-300 hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
                {vi.remove.clearAll}
              </button>
            </div>
          </div>

          {/* Active Item Workspace */}
          {activeItem && (
            <div className="space-y-4 rounded-2xl border border-[#1E2433] bg-[#0F121A] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {activeItem.status === 'processing' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#38BDF8]/15 px-3 py-1 text-xs font-medium text-[#38BDF8]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {vi.remove.processing}
                    </span>
                  ) : activeItem.detection.detected ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {vi.remove.detected}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {vi.remove.notDetected}
                    </span>
                  )}
                  <span className="font-mono text-xs text-slate-400">
                    {activeItem.cropRect
                      ? `${activeItem.cropRect.width}×${activeItem.cropRect.height} (${vi.remove.crop.appliedBadge})`
                      : `${activeItem.width}×${activeItem.height}`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeItem.status === 'done' && (
                    <button
                      type="button"
                      onClick={() => setShowCropEditor((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
                        showCropEditor
                          ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                          : 'border-[#252C3D] bg-[#13161F] text-slate-200 hover:border-[#38BDF8]/50'
                      }`}
                    >
                      <Crop className="h-4 w-4" />
                      {vi.remove.crop.toggle}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDownloadSingle(activeItem)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-medium text-white hover:bg-[#0284C7] transition-colors"
                  >
                    <Download className="h-4 w-4" />
                    {vi.remove.downloadPng}
                  </button>
                </div>
              </div>

              {showCropEditor && activeItem.status === 'done' && (
                <CropEditor
                  imageUrl={activeItem.cleanedUrl}
                  imgWidth={activeItem.width}
                  imgHeight={activeItem.height}
                  initialCrop={activeItem.cropRect ?? null}
                  onApplyCrop={(rect, croppedDataUrl) => {
                    setItems((prev) =>
                      prev.map((it) =>
                        it.id === activeItem.id
                          ? { ...it, cropRect: rect, croppedUrl: croppedDataUrl }
                          : it,
                      ),
                    )
                    setShowCropEditor(false)
                  }}
                  onResetCrop={() => {
                    setItems((prev) =>
                      prev.map((it) =>
                        it.id === activeItem.id
                          ? { ...it, cropRect: null, croppedUrl: undefined }
                          : it,
                      ),
                    )
                    setShowCropEditor(false)
                  }}
                />
              )}

              {activeItem.croppedUrl && !showCropEditor && (
                <div className="overflow-hidden rounded-xl border border-[#38BDF8]/30 bg-[#0B0D12] p-3 text-center">
                  <img
                    src={activeItem.croppedUrl}
                    alt={activeItem.filename}
                    className="mx-auto max-h-[460px] rounded-lg object-contain"
                  />
                </div>
              )}

              <BeforeAfterCompare
                originalUrl={activeItem.originalUrl}
                cleanedUrl={activeItem.cleanedUrl}
                width={activeItem.width}
                height={activeItem.height}
                detection={activeItem.detection}
                onManualApply={(x, y, force, strength, forceInpaint) =>
                  handleManualApply(activeItem.id, x, y, force, strength, forceInpaint)
                }
                onResetAuto={() => handleResetAuto(activeItem.id)}
              />
            </div>
          )}
        </div>
      )}

      {items.length === 0 && (
        <div className="rounded-xl border border-[#1E2433] bg-[#13161F]/40 py-8 text-center text-sm text-slate-400">
          {vi.remove.emptyState}
        </div>
      )}
    </div>
  )
}
