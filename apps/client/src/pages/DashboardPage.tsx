import { useEffect, useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, FileText, Paperclip, Sparkles } from 'lucide-react'
import { useStore } from '@/store'
import MainLayout from '@/components/layout/MainLayout'
import { extractError } from '@/lib/api'
import toast from 'react-hot-toast'

const suggestedPrompts = [
  'Summarize my latest upload',
  'What are the key takeaways?',
  'Find decisions and action items',
]

export default function DashboardPage() {
  const navigate = useNavigate()
  const { loadConversations, createConversation } = useStore()
  const [message, setMessage] = useState('')
  const [isSending, setIsSending] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    loadConversations().catch(() => {})
  }, [loadConversations])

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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSend()
    }
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMessage(e.target.value)
    e.target.style.height = 'auto'
    e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`
  }

  return (
    <MainLayout className="min-h-screen">
      <section className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-3xl animate-fade-in-up">
          <div className="mb-8 text-center">
            <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E8622A]/20 bg-[#E8622A]/10">
              <Sparkles className="h-5 w-5 text-[#E8622A]" aria-hidden="true" />
            </div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#E8622A]">
              Your personal knowledge space
            </p>
            <h1 className="text-balance text-4xl text-[#F2F0E8] sm:text-5xl">
              Your files, in conversation.
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-[#9A9A8A] sm:text-base">
              Ask questions across your documents, recordings, and videos. Start with a prompt or
              add something new to your library.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void handleSend()
            }}
            className="rounded-2xl border border-white/[0.1] bg-[#0A0A0A] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.35)] transition-colors focus-within:border-[#E8622A]/40 sm:p-5"
          >
            <label htmlFor="dashboard-prompt" className="sr-only">
              Ask a question about your files
            </label>
            <textarea
              id="dashboard-prompt"
              ref={inputRef}
              value={message}
              onChange={handleInput}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question about your files..."
              rows={2}
              className="max-h-[180px] min-h-[72px] w-full resize-none border-0 bg-transparent py-2 text-lg leading-relaxed text-[#F2F0E8] placeholder:text-[#5A5A4E] focus:outline-none focus:ring-0 sm:text-xl"
              style={{ caretColor: '#E8622A' }}
            />
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
              <button
                type="button"
                onClick={() => navigate('/upload')}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm text-[#9A9A8A] transition-colors hover:bg-white/[0.05] hover:text-[#F2F0E8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E8622A]"
              >
                <Paperclip className="h-4 w-4" aria-hidden="true" />
                Add files
              </button>
              <button
                type="submit"
                disabled={!message.trim() || isSending}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#E8622A] px-4 text-sm font-semibold text-white transition enabled:hover:bg-[#f1733c] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isSending ? 'Starting…' : 'Ask'}
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <span className="mr-1 text-xs text-[#5A5A4E]">Try asking</span>
            {suggestedPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  setMessage(prompt)
                  inputRef.current?.focus()
                }}
                className="rounded-full border border-white/[0.08] px-3 py-2 text-xs text-[#9A9A8A] transition-colors hover:border-[#E8622A]/40 hover:text-[#F2F0E8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E8622A]"
              >
                {prompt}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => navigate('/files')}
            className="mx-auto mt-9 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#77776B] transition-colors hover:text-[#F2F0E8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E8622A]"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            Browse your library
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>
    </MainLayout>
  )
}
