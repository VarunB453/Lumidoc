import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  FileAudio,
  FileText,
  FileVideo,
  MessageSquare,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react'
import { format } from 'date-fns'
import { useStore } from '@/store'
import MainLayout from '@/components/layout/MainLayout'
import { extractError } from '@/lib/api'
import { formatFileSize } from '@/lib/utils'
import type { FileMetadata, FileType } from '@/types'
import toast from 'react-hot-toast'

const suggestedPrompts = [
  'Summarize my latest upload',
  'What are the key takeaways?',
  'Find decisions and action items',
]

const fileIcons: Record<FileType, typeof FileText> = {
  pdf: FileText,
  audio: FileAudio,
  video: FileVideo,
}

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const {
    user,
    files,
    conversations,
    loadFiles,
    loadConversations,
    createConversation,
  } = useStore()
  const [message, setMessage] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const loadDashboard = useCallback(async () => {
    setIsLoading(true)
    setLoadError(null)
    const results = await Promise.allSettled([loadFiles(), loadConversations()])
    const failed = results.find((result) => result.status === 'rejected')
    if (failed?.status === 'rejected') setLoadError(extractError(failed.reason))
    setIsLoading(false)
  }, [loadFiles, loadConversations])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  const recentFiles = useMemo(
    () =>
      [...files]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 4),
    [files],
  )
  const recentConversations = useMemo(
    () =>
      [...conversations]
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
        .slice(0, 4),
    [conversations],
  )
  const mediaCount = files.filter((file) => file.file_type !== 'pdf').length

  const handleSend = useCallback(async () => {
    const prompt = message.trim()
    if (!prompt || isSending) return

    setIsSending(true)
    try {
      const conv = await createConversation({ title: prompt.slice(0, 60) })
      navigate(`/chat/${conv.id}`, { state: { initialMessage: prompt } })
    } catch (err) {
      toast.error(extractError(err))
    } finally {
      setIsSending(false)
    }
  }, [message, isSending, createConversation, navigate])

  const startFileChat = async (file: FileMetadata) => {
    try {
      const conv = await createConversation({
        title: file.original_name,
        file_ids: [file.id],
      })
      navigate(`/chat/${conv.id}`)
    } catch (err) {
      toast.error(extractError(err))
    }
  }

  const handleInput = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMessage(event.target.value)
    event.target.style.height = 'auto'
    event.target.style.height = `${Math.min(event.target.scrollHeight, 180)}px`
  }

  return (
    <MainLayout>
      <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-sm text-text-muted">
              {getGreeting()}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl">
              Your knowledge, in focus.
            </h1>
            <p className="mt-2 text-sm text-text-muted">
              {format(new Date(), 'EEEE, MMMM d')} <span className="mx-2 text-white/20">/</span>
              Pick up where you left off.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/upload')}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-600 focus-ring"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add documents
          </button>
        </header>

        <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-[#191B1E] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.18)] sm:p-8">
          <div className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.08] px-3 py-1.5 text-xs font-medium text-[#F0845A]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Ask Lumidoc
            </div>
            <h2 className="text-xl font-semibold text-text-primary sm:text-2xl">
              What would you like to understand?
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-muted">
              Search across your documents and recordings with one question.
            </p>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void handleSend()
              }}
              className="mt-6 rounded-2xl border border-white/[0.1] bg-[#111315] p-3 transition-colors focus-within:border-primary/40 sm:p-4"
            >
              <label htmlFor="dashboard-prompt" className="sr-only">
                Ask a question about your files
              </label>
              <textarea
                id="dashboard-prompt"
                ref={inputRef}
                value={message}
                onChange={handleInput}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void handleSend()
                  }
                }}
                placeholder="Ask a question about your files..."
                rows={2}
                className="max-h-[180px] min-h-[72px] w-full resize-none border-0 bg-transparent py-2 text-base leading-relaxed text-text-primary placeholder:text-text-light focus:outline-none focus:ring-0 sm:text-lg"
              />
              <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3">
                <button
                  type="button"
                  onClick={() => navigate('/upload')}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm text-text-muted transition-colors hover:bg-white/[0.05] hover:text-text-primary focus-ring"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Add files
                </button>
                <button
                  type="submit"
                  disabled={!message.trim() || isSending}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white transition enabled:hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isSending ? 'Starting…' : 'Ask'}
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </form>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs text-text-light">Try asking</span>
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => {
                    setMessage(prompt)
                    inputRef.current?.focus()
                  }}
                  className="rounded-full border border-white/[0.09] px-3 py-2 text-xs text-text-muted transition-colors hover:border-primary/40 hover:text-text-primary focus-ring"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section aria-label="Workspace overview" className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: 'Documents', value: files.length, icon: FileText, detail: 'In your library' },
            { label: 'Conversations', value: conversations.length, icon: MessageSquare, detail: 'Across your workspace' },
            { label: 'Recordings', value: mediaCount, icon: FileAudio, detail: 'Audio and video' },
          ].map(({ label, value, icon: Icon, detail }) => (
            <div key={label} className="flex items-center gap-4 rounded-2xl border border-white/[0.07] bg-[#17191C] p-4 sm:p-5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-[#F0845A]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-2xl font-semibold leading-none text-text-primary">{value}</p>
                <p className="mt-1.5 text-sm font-medium text-text-primary">{label}</p>
                <p className="text-xs text-text-light">{detail}</p>
              </div>
            </div>
          ))}
        </section>

        {loadError && (
          <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm text-red-200">
            <span>Some workspace data could not be loaded: {loadError}</span>
            <button type="button" onClick={() => void loadDashboard()} className="font-medium underline underline-offset-4">
              Try again
            </button>
          </div>
        )}

        <div className="mt-8 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <section aria-labelledby="recent-files-heading" className="min-w-0">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 id="recent-files-heading" className="text-lg font-semibold text-text-primary">Recently added</h2>
                <p className="mt-1 text-xs text-text-muted">Your latest documents and recordings</p>
              </div>
              <button type="button" onClick={() => navigate('/files')} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-medium text-text-muted transition-colors hover:text-text-primary focus-ring">
                View library <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#17191C]">
              {isLoading ? (
                <div className="space-y-3 p-4" aria-label="Loading documents">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="h-[58px] animate-pulse rounded-xl bg-white/[0.045]" />
                  ))}
                </div>
              ) : recentFiles.length ? (
                <ul className="divide-y divide-white/[0.06]">
                  {recentFiles.map((file) => {
                    const Icon = fileIcons[file.file_type]
                    return (
                      <li key={file.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.025] sm:px-5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-text-muted">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-text-primary">{file.original_name}</p>
                          <p className="mt-1 text-xs text-text-light">
                            {formatFileSize(file.size_bytes)} · {format(new Date(file.created_at), 'MMM d')}
                          </p>
                        </div>
                        <span className="hidden rounded-full border border-white/[0.08] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide text-text-muted sm:inline-flex">
                          {file.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => void startFileChat(file)}
                          disabled={file.status !== 'ready'}
                          aria-label={`Chat with ${file.original_name}`}
                          title={file.status === 'ready' ? 'Chat with this file' : 'File is still processing'}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-primary/[0.1] hover:text-[#F0845A] disabled:cursor-not-allowed disabled:opacity-40 focus-ring"
                        >
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <div className="px-5 py-9 text-center">
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.05] text-text-muted">
                    <FileVideo className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium text-text-primary">Your library is ready for its first file</p>
                  <p className="mt-1 text-xs text-text-muted">Upload a PDF, recording, or video to get started.</p>
                  <button type="button" onClick={() => navigate('/upload')} className="mt-4 text-sm font-medium text-[#F0845A] hover:text-primary-300 focus-ring">
                    Upload a file
                  </button>
                </div>
              )}
            </div>
          </section>

          <section aria-labelledby="recent-conversations-heading" className="min-w-0">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 id="recent-conversations-heading" className="text-lg font-semibold text-text-primary">Recent conversations</h2>
                <p className="mt-1 text-xs text-text-muted">Continue a thread or start fresh</p>
              </div>
              <button type="button" onClick={() => navigate('/files')} className="sr-only">Browse files</button>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#17191C]">
              {isLoading ? (
                <div className="space-y-3 p-4" aria-label="Loading conversations">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="h-[58px] animate-pulse rounded-xl bg-white/[0.045]" />
                  ))}
                </div>
              ) : recentConversations.length ? (
                <ul className="divide-y divide-white/[0.06]">
                  {recentConversations.map((conversation) => (
                    <li key={conversation.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/chat/${conversation.id}`)}
                        className="flex min-h-[66px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.025] focus-ring sm:px-5"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/[0.1] text-[#F0845A]">
                          <MessageSquare className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-text-primary">{conversation.title}</p>
                          <p className="mt-1 text-xs text-text-light">
                            {conversation.message_count} messages · {format(new Date(conversation.updated_at), 'MMM d')}
                          </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-text-light" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="px-5 py-9 text-center">
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.05] text-text-muted">
                    <MessageSquare className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium text-text-primary">No conversations yet</p>
                  <p className="mt-1 text-xs text-text-muted">Ask Lumidoc a question to begin exploring.</p>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </MainLayout>
  )
}
