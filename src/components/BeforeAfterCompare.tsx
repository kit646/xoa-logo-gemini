import { useEffect, useRef, useState } from 'react'
import { Move, RotateCcw, SlidersHorizontal, ZoomIn } from 'lucide-react'
import type { DetectionResult } from '../core/watermark'
import { vi } from '../i18n/vi'

interface BeforeAfterCompareProps {
  originalUrl: string
  cleanedUrl: string
  width: number
  height: number
  detection: DetectionResult
  onManualApply: (
    x: number,
    y: number,
    force: boolean,
    strength?: number,
    forceInpaint?: boolean,
  ) => void
  onResetAuto: () => void
}

export function BeforeAfterCompare({
  originalUrl,
  cleanedUrl,
  width,
  height,
  detection,
  onManualApply,
  onResetAuto,
}: BeforeAfterCompareProps) {
  const [showManual, setShowManual] = useState(false)
  const [manualX, setManualX] = useState(detection.x)
  const [manualY, setManualY] = useState(detection.y)
  const [strength, setStrength] = useState<number | 'auto'>('auto')

  const containerRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<HTMLDivElement>(null)
  const sliderPctRef = useRef(50)
  const rafRef = useRef<number | null>(null)
  const loupeBeforeRef = useRef<HTMLCanvasElement>(null)
  const loupeAfterRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    setManualX(detection.x)
    setManualY(detection.y)
  }, [detection.x, detection.y])

  // Draw 4x loupe canvases centered on the watermark box
  useEffect(() => {
    let cancelled = false
    const drawLoupe = (url: string, canvas: HTMLCanvasElement | null) => {
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const img = new Image()
      img.onload = () => {
        if (cancelled) return
        const pad = 16
        const sx = Math.max(0, detection.x - pad)
        const sy = Math.max(0, detection.y - pad)
        const sw = Math.min(width - sx, detection.size + pad * 2)
        const sh = Math.min(height - sy, detection.size + pad * 2)

        canvas.width = 180
        canvas.height = 180
        ctx.imageSmoothingEnabled = false
        ctx.clearRect(0, 0, 180, 180)
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 180, 180)

        // Draw subtle dashed box indicating logo region
        const scaleX = 180 / sw
        const scaleY = 180 / sh
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)'
        ctx.lineWidth = 1.5
        ctx.setLineDash([4, 3])
        ctx.strokeRect(
          (detection.x - sx) * scaleX,
          (detection.y - sy) * scaleY,
          detection.size * scaleX,
          detection.size * scaleY,
        )
      }
      img.src = url
    }

    drawLoupe(originalUrl, loupeBeforeRef.current)
    drawLoupe(cleanedUrl, loupeAfterRef.current)

    return () => {
      cancelled = true
    }
  }, [originalUrl, cleanedUrl, detection.x, detection.y, detection.size, width, height])

  const applySliderDom = (pct: number) => {
    sliderPctRef.current = pct
    if (overlayRef.current) {
      overlayRef.current.style.clipPath = `inset(0 ${100 - pct}% 0 0)`
    }
    if (handleRef.current) {
      handleRef.current.style.left = `${pct}%`
    }
  }

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const updateSliderFromPointer = (clientX: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => applySliderDom(pct))
  }

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_240px]">
        {/* Interactive Before / After Slider */}
        <div
          ref={containerRef}
          className="checkerboard-bg relative overflow-hidden rounded-xl border border-[#1E2433] select-none touch-none"
          style={{ maxHeight: '560px' }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            updateSliderFromPointer(e.clientX)
          }}
          onPointerMove={(e) => {
            if (e.buttons === 1 || e.pointerType === 'touch') {
              updateSliderFromPointer(e.clientX)
            }
          }}
        >
          <img
            src={cleanedUrl}
            alt={vi.remove.compareAfter}
            className="block max-h-[560px] w-full object-contain pointer-events-none"
          />

          <div
            ref={overlayRef}
            className="gpu-drag absolute inset-0 overflow-hidden pointer-events-none"
            style={{ clipPath: `inset(0 ${100 - sliderPctRef.current}% 0 0)` }}
          >
            <img
              src={originalUrl}
              alt={vi.remove.compareBefore}
              className="block max-h-[560px] w-full object-contain"
            />
          </div>

          {/* Labels */}
          <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-black/70 px-2.5 py-1 text-xs font-medium text-slate-200 backdrop-blur-sm">
            {vi.remove.compareBefore}
          </span>
          <span className="pointer-events-none absolute top-3 right-3 rounded-md bg-[#0EA5E9]/85 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
            {vi.remove.compareAfter}
          </span>

          {/* Divider Handle */}
          <div
            ref={handleRef}
            className="gpu-drag pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.8)]"
            style={{ left: `${sliderPctRef.current}%` }}
          >
            <div className="absolute top-1/2 -left-4 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-[#38BDF8] bg-[#0B0D12] text-[#38BDF8] shadow-md">
              <Move className="h-4 w-4" />
            </div>
          </div>
        </div>

        {/* 4x Loupe Panel */}
        <div className="flex flex-col gap-3 rounded-xl border border-[#1E2433] bg-[#13161F] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <ZoomIn className="h-4 w-4 text-[#38BDF8]" />
            <span>{vi.remove.loupeTitle}</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-1">
            <div>
              <div className="mb-1 text-[11px] text-slate-400">{vi.remove.compareBefore}</div>
              <canvas
                ref={loupeBeforeRef}
                className="w-full rounded-lg border border-[#232938] bg-[#0B0D12]"
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] text-[#38BDF8]">{vi.remove.compareAfter}</div>
              <canvas
                ref={loupeAfterRef}
                className="w-full rounded-lg border border-[#38BDF8]/40 bg-[#0B0D12]"
              />
            </div>
          </div>

          <div className="mt-auto space-y-1 border-t border-[#1E2433] pt-2.5 text-xs text-slate-400">
            <div className="flex justify-between">
              <span>{vi.remove.coordsLabel}:</span>
              <span className="font-mono text-slate-200">
                ({detection.x}, {detection.y})
              </span>
            </div>
            <div className="flex justify-between">
              <span>{vi.remove.sizeLabel}:</span>
              <span className="font-mono text-slate-200">
                {detection.size}×{detection.size}px
              </span>
            </div>
            <div className="flex justify-between">
              <span>{vi.remove.nccScore}:</span>
              <span className="font-mono text-slate-200">{detection.ncc.toFixed(3)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Manual position adjustment */}
      <div className="rounded-xl border border-[#1E2433] bg-[#13161F] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>{vi.remove.manualMode}</span>
          </button>

          {showManual && (
            <button
              type="button"
              onClick={() => {
                setStrength('auto')
                onResetAuto()
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#252C3D] px-2.5 py-1 text-xs text-slate-300 hover:bg-[#1C212E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {vi.remove.resetPos}
            </button>
          )}
        </div>

        {showManual && (
          <div className="mt-3 space-y-3 border-t border-[#1E2433] pt-3">
            <p className="text-xs text-slate-400">{vi.remove.manualHint}</p>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>X:</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, width - detection.size)}
                  value={manualX}
                  onChange={(e) => setManualX(Number(e.target.value))}
                  className="w-24 rounded-lg border border-[#252C3D] bg-[#0B0D12] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#38BDF8] focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>Y:</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, height - detection.size)}
                  value={manualY}
                  onChange={(e) => setManualY(Number(e.target.value))}
                  className="w-24 rounded-lg border border-[#252C3D] bg-[#0B0D12] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#38BDF8] focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>{vi.remove.strengthLabel}:</span>
                <input
                  type="range"
                  min={0.5}
                  max={3.0}
                  step={0.05}
                  value={strength === 'auto' ? 1.0 : strength}
                  onChange={(e) => {
                    const val = Number(e.target.value)
                    setStrength(val)
                    onManualApply(manualX, manualY, true, val)
                  }}
                  className="w-28 accent-[#38BDF8]"
                />
                <span className="font-mono text-[#38BDF8]">
                  {strength === 'auto' ? vi.remove.strengthAuto : `${strength.toFixed(2)}x`}
                </span>
              </label>

              <button
                type="button"
                onClick={() =>
                  onManualApply(manualX, manualY, true, strength === 'auto' ? undefined : strength)
                }
                className="rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0284C7] transition-colors"
              >
                {vi.remove.forceApply}
              </button>

              <button
                type="button"
                onClick={() => onManualApply(manualX, manualY, true, undefined, true)}
                className="rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-medium text-[#38BDF8] hover:bg-[#38BDF8]/25 transition-colors"
              >
                {vi.remove.forceInpaint}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
