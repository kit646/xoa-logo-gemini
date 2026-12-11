import { useState } from 'react'
import { Download, ExternalLink, KeyRound, Loader2, Sparkles, Trash2, Wand2 } from 'lucide-react'
import {
  DEFAULT_IMAGE_MODEL,
  generateImageWithGemini,
  IMAGE_MODELS,
  type ImageModelId,
} from '../core/geminiService'
import { vi } from '../i18n/vi'

export interface GeneratedCard {
  id: string
  prompt: string
  dataUrl: string
  width: number
  height: number
  createdAt: number
}

interface GeneratorTabProps {
  apiKey: string
  onSaveApiKey: (key: string) => void
  onSendToRemover: (dataUrl: string, filename: string) => void
  onSaveGeneratedToHistory: (item: GeneratedCard) => void
}

export function GeneratorTab({
  apiKey,
  onSaveApiKey,
  onSendToRemover,
  onSaveGeneratedToHistory,
}: GeneratorTabProps) {
  const [keyDraft, setKeyDraft] = useState(apiKey)
  const [model, setModel] = useState<ImageModelId>(DEFAULT_IMAGE_MODEL)
  const [prompt, setPrompt] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<GeneratedCard[]>([])

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!apiKey.trim()) {
      setError(vi.generate.errors.missingKey)
      return
    }
    if (!prompt.trim()) {
      setError(vi.generate.errors.emptyPrompt)
      return
    }

    setIsGenerating(true)
    try {
      const res = await generateImageWithGemini(apiKey, prompt, model)
      const card: GeneratedCard = {
        id: crypto.randomUUID(),
        prompt: prompt.trim(),
        dataUrl: res.dataUrl,
        width: res.width,
        height: res.height,
        createdAt: Date.now(),
      }
      setResults((prev) => [card, ...prev])
      onSaveGeneratedToHistory(card)
    } catch (err) {
      setError(err instanceof Error ? err.message : vi.generate.errors.unknown)
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Quick API Key Bar */}
      <div className="rounded-2xl border border-[#1E2433] bg-[#13161F] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <KeyRound className="h-4 w-4 text-[#38BDF8]" />
            <span>{vi.generate.apiKeyLabel}</span>
          </div>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-[#38BDF8] hover:underline"
          >
            {vi.generate.getKeyLink}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="password"
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
            placeholder={vi.generate.apiKeyPlaceholder}
            className="min-w-[220px] flex-1 rounded-xl border border-[#252C3D] bg-[#0B0D12] px-3.5 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onSaveApiKey(keyDraft)}
            className="rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-medium text-white hover:bg-[#0284C7] transition-colors"
          >
            {vi.generate.saveKey}
          </button>
          {apiKey && (
            <button
              type="button"
              onClick={() => {
                setKeyDraft('')
                onSaveApiKey('')
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[#252C3D] px-3 py-2 text-xs text-slate-300 hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {vi.generate.clearKey}
            </button>
          )}
        </div>
      </div>

      {/* Prompt Form */}
      <form
        onSubmit={handleGenerate}
        className="space-y-4 rounded-2xl border border-[#1E2433] bg-[#13161F] p-4 sm:p-5"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles className="h-4 w-4 text-[#38BDF8]" />
          <span>{vi.generate.title}</span>
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-slate-300">{vi.generate.modelLabel}</label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as ImageModelId)}
            className="w-full rounded-xl border border-[#252C3D] bg-[#0B0D12] px-3.5 py-2.5 text-xs text-white focus:border-[#38BDF8] focus:outline-none"
          >
            {IMAGE_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-slate-300">{vi.generate.promptLabel}</label>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={vi.generate.promptPlaceholder}
            className="w-full rounded-xl border border-[#252C3D] bg-[#0B0D12] p-3 text-sm text-white placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isGenerating}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#0284C7] disabled:opacity-60 transition-colors"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {vi.generate.generating}
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                {vi.generate.generateBtn}
              </>
            )}
          </button>
        </div>
      </form>

      {/* Results Grid */}
      {results.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((card) => (
            <div
              key={card.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#1E2433] bg-[#13161F]"
            >
              <img
                src={card.dataUrl}
                alt={card.prompt}
                className="aspect-square w-full object-cover bg-[#0B0D12]"
              />
              <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                <p className="line-clamp-2 text-xs text-slate-300">{card.prompt}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const a = document.createElement('a')
                      a.href = card.dataUrl
                      a.download = `gemini-${card.createdAt}.png`
                      a.click()
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#252C3D] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1C212E]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {vi.generate.download}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSendToRemover(card.dataUrl, `gemini-${card.createdAt}.png`)
                    }
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0EA5E9] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#0284C7]"
                  >
                    {vi.generate.sendToRemove}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1E2433] bg-[#13161F]/40 py-8 text-center text-sm text-slate-400">
          {vi.generate.emptyResults}
        </div>
      )}
    </div>
  )
}
