import { useEffect, useState } from 'react'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { computeSyncId } from '../core/crypto'
import { testGeminiConnection } from '../core/geminiService'
import { GITHUB_DATA_OWNER, GITHUB_DATA_REPO, GitHubRemoteStore } from '../core/syncEngine'
import { vi } from '../i18n/vi'

interface SettingsTabProps {
  apiKey: string
  githubToken: string
  syncState: {
    status: 'idle' | 'syncing' | 'success' | 'error' | 'disabled'
    lastSyncedAt: number | null
    error?: string
  }
  onSaveCredentials: (apiKey: string, githubToken: string) => void
  onSyncNow: () => void
  onLogoutDevice: () => void
}

export function SettingsTab({
  apiKey,
  githubToken,
  syncState,
  onSaveCredentials,
  onSyncNow,
  onLogoutDevice,
}: SettingsTabProps) {
  const [keyInput, setKeyInput] = useState(apiKey)
  const [tokenInput, setTokenInput] = useState(githubToken)
  const [showKey, setShowKey] = useState(false)
  const [showToken, setShowToken] = useState(false)
  const [showTokenGuide, setShowTokenGuide] = useState(false)
  const [copiedRepo, setCopiedRepo] = useState(false)
  const [syncId, setSyncId] = useState('')
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [isTesting, setIsTesting] = useState(false)

  useEffect(() => {
    setKeyInput(apiKey)
    setTokenInput(githubToken)
  }, [apiKey, githubToken])

  useEffect(() => {
    if (!keyInput.trim()) {
      setSyncId('')
      return
    }
    computeSyncId(keyInput.trim()).then(setSyncId).catch(() => setSyncId(''))
  }, [keyInput])

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    onSaveCredentials(keyInput, tokenInput)
    setMessage({ type: 'ok', text: vi.settings.savedToast })
  }

  const handleTest = async () => {
    setIsTesting(true)
    setMessage(null)
    try {
      if (keyInput.trim()) {
        await testGeminiConnection(keyInput.trim())
      }
      if (tokenInput.trim()) {
        const store = new GitHubRemoteStore(tokenInput.trim())
        await store.testRepoAccess()
      }
      if (!keyInput.trim() && !tokenInput.trim()) {
        throw new Error('Vui lòng nhập ít nhất Gemini API key hoặc GitHub token để kiểm tra.')
      }
      setMessage({
        type: 'ok',
        text: keyInput.trim() && tokenInput.trim() ? vi.settings.connOk : vi.settings.connGithubOk,
      })
    } catch (err) {
      setMessage({
        type: 'err',
        text: `${vi.settings.connError}: ${err instanceof Error ? err.message : String(err)}`,
      })
    } finally {
      setIsTesting(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-2xl border border-[#1E2433] bg-[#13161F] p-5 sm:p-6"
      >
        <h2 className="text-base font-semibold text-white">{vi.settings.title}</h2>

        {/* Gemini API Key */}
        <div className="space-y-2">
          <div className="text-sm font-medium text-slate-200">{vi.settings.geminiSection}</div>
          <p className="text-xs text-slate-400">{vi.settings.geminiDesc}</p>
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder={vi.generate.apiKeyPlaceholder}
              className="w-full rounded-xl border border-[#252C3D] bg-[#0B0D12] py-2.5 pr-10 pl-3.5 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-white"
              aria-label="Hiện/ẩn Gemini API key"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {syncId && (
            <div className="flex items-center justify-between rounded-lg bg-[#0B0D12] px-3 py-1.5 text-[11px] text-slate-400">
              <span>{vi.settings.syncIdPreview}:</span>
              <span className="font-mono text-[#38BDF8]">{syncId.slice(0, 16)}…</span>
            </div>
          )}
        </div>

        {/* GitHub Token */}
        <div className="space-y-2 border-t border-[#1E2433] pt-5">
          <div className="text-sm font-medium text-slate-200">{vi.settings.githubSection}</div>
          <p className="text-xs text-slate-400">{vi.settings.githubDesc}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div>
              {vi.settings.repoLabel}:{' '}
              <code className="rounded bg-[#0B0D12] px-1.5 py-0.5 text-slate-200">
                {GITHUB_DATA_OWNER}/{GITHUB_DATA_REPO}
              </code>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`${GITHUB_DATA_OWNER}/${GITHUB_DATA_REPO}`)
                setCopiedRepo(true)
                window.setTimeout(() => setCopiedRepo(false), 2000)
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#252C3D] bg-[#0B0D12] px-2 py-1 text-[11px] text-slate-300 hover:text-white"
            >
              {copiedRepo ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  <span className="text-emerald-400">{vi.settings.tokenGuide.copiedRepo}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>{vi.settings.tokenGuide.copyRepo}</span>
                </>
              )}
            </button>
          </div>
          <div className="relative">
            <input
              type={showToken ? 'text' : 'password'}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder={vi.settings.githubTokenPlaceholder}
              className="w-full rounded-xl border border-[#252C3D] bg-[#0B0D12] py-2.5 pr-10 pl-3.5 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowToken((v) => !v)}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-white"
              aria-label="Hiện/ẩn GitHub token"
            >
              {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {/* Step-by-step GitHub Token Guide */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowTokenGuide((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:underline"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>{vi.settings.tokenGuide.toggle}</span>
              {showTokenGuide ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {showTokenGuide && (
              <div className="mt-2.5 space-y-2.5 rounded-xl border border-[#252C3D] bg-[#0B0D12] p-3.5 text-xs text-slate-300">
                <a
                  href="https://github.com/settings/tokens?type=beta"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-[#38BDF8] hover:underline"
                >
                  <span>{vi.settings.tokenGuide.openGithubLink}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <ol className="list-decimal space-y-1.5 pl-4 text-xs text-slate-300">
                  {vi.settings.tokenGuide.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>

        {message && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              message.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            {message.text}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-medium text-white hover:bg-[#0284C7] transition-colors"
          >
            {vi.settings.saveSettings}
          </button>

          <button
            type="button"
            disabled={isTesting}
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#252C3D] bg-[#0B0D12] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#1C212E] disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4 text-[#38BDF8]" />
            {isTesting ? vi.settings.testing : vi.settings.testConnection}
          </button>
        </div>
      </form>

      {/* Sync status & Logout */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1E2433] bg-[#13161F] p-5">
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-400">{vi.settings.syncStatusLabel}</div>
          <div className="flex items-center gap-2 text-sm text-white">
            {syncState.status === 'success' && (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>
                  {vi.settings.syncSuccess}{' '}
                  {syncState.lastSyncedAt
                    ? new Date(syncState.lastSyncedAt).toLocaleTimeString('vi-VN')
                    : ''}
                </span>
              </>
            )}
            {syncState.status === 'syncing' && <span>{vi.settings.syncInProgress}</span>}
            {syncState.status === 'idle' && <span>{vi.settings.syncIdle}</span>}
            {syncState.status === 'disabled' && (
              <span className="text-slate-400">{vi.settings.syncDisabled}</span>
            )}
            {syncState.status === 'error' && (
              <span className="text-rose-400">
                {vi.settings.syncError}: {syncState.error}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncState.status === 'syncing'}
            onClick={() => {
              const k = keyInput.trim()
              const t = tokenInput.trim()
              if (!k || !t) {
                setMessage({
                  type: 'err',
                  text: !k && !t
                    ? 'Vui lòng nhập cả Khóa đồng bộ (Gemini API Key) và GitHub Token trước khi đồng bộ.'
                    : !k
                      ? 'Bạn mới nhập GitHub Token — vui lòng nhập thêm Gemini API Key (hoặc mật khẩu đồng bộ chung giữa các máy) vào mục 1.'
                      : 'Vui lòng nhập thêm GitHub Token vào mục 2.',
                })
                return
              }
              setMessage(null)
              if (k !== apiKey || t !== githubToken) {
                onSaveCredentials(k, t)
              } else {
                onSyncNow()
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#252C3D] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1C212E] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncState.status === 'syncing' ? 'animate-spin' : ''}`}
            />
            {vi.history.syncNow}
          </button>

          <button
            type="button"
            onClick={() => {
              onLogoutDevice()
              setKeyInput('')
              setTokenInput('')
              setMessage({ type: 'ok', text: vi.settings.logoutConfirm })
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            {vi.settings.logoutDevice}
          </button>
        </div>
      </div>
    </div>
  )
}
