import { useEffect, useRef, useState } from 'react'
import { Check, Crop, Maximize2, RotateCcw } from 'lucide-react'
import {
  ASPECT_PRESETS,
  clampCropRect,
  fitCenteredCrop,
  type AspectRatioPreset,
  type CropRect,
} from '../core/cropHelper'
import { encodeCanvasAsLosslessPng } from '../core/imageExport'
import { vi } from '../i18n/vi'

interface CropEditorProps {
  imageUrl: string
  imgWidth: number
  imgHeight: number
  initialCrop: CropRect | null
  onApplyCrop: (rect: CropRect, croppedDataUrl: string) => void
  onResetCrop: () => void
}

export function CropEditor({
  imageUrl,
  imgWidth,
  imgHeight,
  initialCrop,
  onApplyCrop,
  onResetCrop,
}: CropEditorProps) {
  const [preset, setPreset] = useState<AspectRatioPreset>('free')
  const [rect, setRect] = useState<CropRect>(
    initialCrop ?? { x: 0, y: 0, width: imgWidth, height: imgHeight },
  )
  const [scalePct, setScalePct] = useState(100)
  const containerRef = useRef<HTMLDivElement>(null)
  const dragStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  )
  const rafDragRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (rafDragRef.current !== null) cancelAnimationFrame(rafDragRef.current)
    }
  }, [])

  useEffect(() => {
    setRect(initialCrop ?? { x: 0, y: 0, width: imgWidth, height: imgHeight })
    setScalePct(100)
    setPreset('free')
  }, [imageUrl, imgWidth, imgHeight, initialCrop])

  const handlePresetChange = (nextPreset: AspectRatioPreset) => {
    setPreset(nextPreset)
    setScalePct(100)
    const found = ASPECT_PRESETS.find((p) => p.id === nextPreset)
    setRect(fitCenteredCrop(imgWidth, imgHeight, found?.ratio ?? null))
  }

  const handleScaleChange = (pct: number) => {
    setScalePct(pct)
    const found = ASPECT_PRESETS.find((p) => p.id === preset)
    const base = fitCenteredCrop(imgWidth, imgHeight, found?.ratio ?? null)
    const newW = Math.max(16, Math.round((base.width * pct) / 100))
    const newH = Math.max(16, Math.round((base.height * pct) / 100))
    const cx = rect.x + rect.width / 2
    const cy = rect.y + rect.height / 2
    setRect(
      clampCropRect(
        {
          x: cx - newW / 2,
          y: cy - newH / 2,
          width: newW,
          height: newH,
        },
        imgWidth,
        imgHeight,
      ),
    )
  }

  const handleCenter = () => {
    setRect((prev) =>
      clampCropRect(
        {
          ...prev,
          x: (imgWidth - prev.width) / 2,
          y: (imgHeight - prev.height) / 2,
        },
        imgWidth,
        imgHeight,
      ),
    )
  }

  const handleApply = async () => {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Không thể tải ảnh để cắt'))
      img.src = imageUrl
    })
    const canvas = document.createElement('canvas')
    canvas.width = rect.width
    canvas.height = rect.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
    const croppedDataUrl = encodeCanvasAsLosslessPng(canvas)
    onApplyCrop(rect, croppedDataUrl)
  }

  const leftPct = (rect.x / imgWidth) * 100
  const topPct = (rect.y / imgHeight) * 100
  const widthPct = (rect.width / imgWidth) * 100
  const heightPct = (rect.height / imgHeight) * 100

  return (
    <div className="space-y-4 rounded-xl border border-[#252C3D] bg-[#13161F] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Crop className="h-4 w-4 text-[#38BDF8]" />
          <span>{vi.remove.crop.title}</span>
        </div>
        <span className="font-mono text-xs text-[#38BDF8]">
          {rect.width}×{rect.height}px
        </span>
      </div>

      {/* Aspect ratio presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-400">{vi.remove.crop.presetLabel}:</span>
        {ASPECT_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => handlePresetChange(p.id)}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              preset === p.id
                ? 'bg-[#0EA5E9] text-white'
                : 'border border-[#252C3D] bg-[#0B0D12] text-slate-300 hover:text-white'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Visual crop preview */}
      <div className="flex justify-center rounded-xl bg-[#0B0D12] p-3">
        <div
          ref={containerRef}
          className="relative inline-block max-h-[420px] overflow-hidden select-none touch-none"
        >
          <img
            src={imageUrl}
            alt="Khung hình cắt"
            className="block max-h-[420px] max-w-full object-contain pointer-events-none opacity-45"
          />

          {/* Bright cropped window */}
          <div
            className="gpu-drag absolute cursor-move border-2 border-[#38BDF8] bg-[#38BDF8]/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              width: `${widthPct}%`,
              height: `${heightPct}%`,
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              dragStateRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: rect.x,
                origY: rect.y,
              }
            }}
            onPointerMove={(e) => {
              const drag = dragStateRef.current
              const el = containerRef.current
              if (!drag || !el) return
              const clientX = e.clientX
              const clientY = e.clientY
              if (rafDragRef.current !== null) cancelAnimationFrame(rafDragRef.current)
              rafDragRef.current = requestAnimationFrame(() => {
                const bounds = el.getBoundingClientRect()
                const dxImg = ((clientX - drag.startX) / bounds.width) * imgWidth
                const dyImg = ((clientY - drag.startY) / bounds.height) * imgHeight
                setRect((prev) =>
                  clampCropRect(
                    {
                      ...prev,
                      x: drag.origX + dxImg,
                      y: drag.origY + dyImg,
                    },
                    imgWidth,
                    imgHeight,
                  ),
                )
              })
            }}
            onPointerUp={() => {
              dragStateRef.current = null
            }}
          />
        </div>
      </div>

      <p className="text-[11px] text-slate-400">{vi.remove.crop.dragHint}</p>

      {/* Custom frame dimensions & position inputs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          <span>{vi.remove.crop.customWidth}</span>
          <input
            type="number"
            min={16}
            max={imgWidth}
            value={rect.width}
            onChange={(e) => {
              const nextW = Number(e.target.value)
              if (!Number.isFinite(nextW)) return
              setPreset('free')
              setRect((prev) => clampCropRect({ ...prev, width: nextW }, imgWidth, imgHeight))
            }}
            className="rounded-lg border border-[#252C3D] bg-[#0B0D12] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#38BDF8] focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          <span>{vi.remove.crop.customHeight}</span>
          <input
            type="number"
            min={16}
            max={imgHeight}
            value={rect.height}
            onChange={(e) => {
              const nextH = Number(e.target.value)
              if (!Number.isFinite(nextH)) return
              setPreset('free')
              setRect((prev) => clampCropRect({ ...prev, height: nextH }, imgWidth, imgHeight))
            }}
            className="rounded-lg border border-[#252C3D] bg-[#0B0D12] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#38BDF8] focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          <span>{vi.remove.crop.posX}</span>
          <input
            type="number"
            min={0}
            max={Math.max(0, imgWidth - rect.width)}
            value={rect.x}
            onChange={(e) => {
              const nextX = Number(e.target.value)
              if (!Number.isFinite(nextX)) return
              setRect((prev) => clampCropRect({ ...prev, x: nextX }, imgWidth, imgHeight))
            }}
            className="rounded-lg border border-[#252C3D] bg-[#0B0D12] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#38BDF8] focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          <span>{vi.remove.crop.posY}</span>
          <input
            type="number"
            min={0}
            max={Math.max(0, imgHeight - rect.height)}
            value={rect.y}
            onChange={(e) => {
              const nextY = Number(e.target.value)
              if (!Number.isFinite(nextY)) return
              setRect((prev) => clampCropRect({ ...prev, y: nextY }, imgWidth, imgHeight))
            }}
            className="rounded-lg border border-[#252C3D] bg-[#0B0D12] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#38BDF8] focus:outline-none"
          />
        </label>
      </div>

      {/* Scale & numeric controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E2433] pt-3">
        <label className="flex items-center gap-3 text-xs text-slate-300">
          <span>{vi.remove.crop.scaleLabel}:</span>
          <input
            type="range"
            min={20}
            max={100}
            value={scalePct}
            onChange={(e) => handleScaleChange(Number(e.target.value))}
            className="w-32 accent-[#38BDF8]"
          />
          <span className="font-mono text-slate-200">{scalePct}%</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCenter}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#252C3D] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1C212E]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            {vi.remove.crop.centerBtn}
          </button>

          <button
            type="button"
            onClick={onResetCrop}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#252C3D] px-3 py-1.5 text-xs text-slate-300 hover:bg-[#1C212E]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {vi.remove.crop.resetBtn}
          </button>

          <button
            type="button"
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0284C7]"
          >
            <Check className="h-3.5 w-3.5" />
            {vi.remove.crop.applyBtn}
          </button>
        </div>
      </div>
    </div>
  )
}
