import { motion } from 'framer-motion'
import { User, Play, FileText, Music, Video, Copy, ThumbsUp, ThumbsDown, Sparkles } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { useEffect, useState } from 'react'
import { chatApi, extractError } from '@/lib/api'
import { cn, formatFileSize } from '@/lib/utils'
import type { Message, TimestampRef } from '@/types'
import { format } from 'date-fns'
import toast from 'react-hot-toast'

function AnimatedAIOrb() {
  return (
    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.1]">
      <Sparkles className="h-4 w-4 text-[#F0845A]" aria-hidden="true" />
    </div>
  )
}

interface ChatMessageProps {
  message: Message
  index: number
  onTimestampClick?: (ref: TimestampRef) => void
  onSourceClick?: (fileId: string, page: number) => void
  onRetry?: () => void
}

export default function ChatMessage({
  message,
  index,
  onTimestampClick,
  onSourceClick,
  onRetry,
}: ChatMessageProps) {
  const isUser = message.role === 'user'
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(
    message.feedback ?? null,
  )
  const [isSavingFeedback, setIsSavingFeedback] = useState(false)

  useEffect(() => {
    setFeedback(message.feedback ?? null)
  }, [message.id, message.feedback])

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message.content)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = message.content
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        const copied = document.execCommand('copy')
        document.body.removeChild(textarea)
        if (!copied) throw new Error('Copy failed')
      }
      toast.success('Message copied')
    } catch {
      toast.error('Unable to copy message')
    }
  }

  const handleFeedback = async (value: 'up' | 'down') => {
    if (isSavingFeedback || message.pending || message.id.startsWith('temp-')) {
      return
    }
    const next = feedback === value ? null : value
    setIsSavingFeedback(true)
    try {
      const result = await chatApi.setMessageFeedback(
        message.conversation_id,
        message.id,
        next,
      )
      setFeedback(result.feedback)
      toast.success(
        result.feedback
          ? result.feedback === 'up'
            ? 'Marked as helpful'
            : 'Feedback submitted'
          : 'Feedback removed',
      )
    } catch (error) {
      toast.error(extractError(error))
    } finally {
      setIsSavingFeedback(false)
    }
  }

  const renderContent = (content: string) => {
    return (
      <ReactMarkdown
        components={{
          p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-text-primary">{children}</strong>
          ),
          em: ({ children }) => <em className="italic text-text-muted">{children}</em>,
          ul: ({ children }) => <ul className="list-disc pl-4 mb-2 space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-4 mb-2 space-y-1">{children}</ol>,
          li: ({ children }) => <li className="text-text-muted">{children}</li>,
          code: ({ children, className }) => {
            const isBlock = className?.includes('language-')
            if (isBlock) {
              return (
                <pre className="msg-code p-3 my-2 overflow-x-auto">
                  <code className="text-xs font-mono text-text-primary">{children}</code>
                </pre>
              )
            }
            return (
              <code className="px-1.5 py-0.5 rounded text-xs font-mono" style={{ background: 'rgba(255,255,255,0.05)', color: '#F0845A' }}>
                {children}
              </code>
            )
          },
          h1: ({ children }) => (
            <h1 className="text-lg font-bold mb-2 text-text-primary font-serif">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-bold mb-2 text-text-primary font-serif">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-bold mb-1 text-text-primary font-serif">{children}</h3>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-primary/40 pl-3 my-2 text-text-muted italic">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline decoration-primary/30 hover:decoration-primary transition-colors"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    )
  }

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'pdf':
        return FileText
      case 'audio':
        return Music
      case 'video':
        return Video
      default:
        return FileText
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.04, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="group relative"
    >
      <div className={cn('mb-5 flex gap-3', isUser ? 'flex-row-reverse' : 'flex-row')}>
        {/* Avatar */}
        {isUser ? (
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl"
            style={{
              background: 'linear-gradient(135deg, rgba(232, 98, 42, 0.15), rgba(232, 98, 42, 0.05))',
              border: '1px solid rgba(232, 98, 42, 0.2)',
            }}
          >
            <User className="w-4 h-4" style={{ color: '#E8622A' }} />
          </div>
        ) : (
          <div className="flex-shrink-0">
            <AnimatedAIOrb />
          </div>
        )}

        {/* Message Content */}
        <div className={cn('min-w-0 max-w-[88%] sm:max-w-[80%]', isUser ? 'items-end' : 'items-start')}>
          <div
            className={cn(
              'rounded-2xl px-4 py-3',
              isUser
                ? 'msg-user text-text-primary'
                : 'msg-ai text-text-primary',
            )}
          >
            {message.pending ? (
              <div className="flex items-center gap-2 py-1">
                <motion.span
                  className="w-2 h-2 rounded-full"
                  style={{ background: '#4B7BF5' }}
                  animate={{ scale: [0.6, 1, 0.6], opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 1.4, repeat: Infinity, delay: 0 }}
                />
                <motion.span
                  className="w-2 h-2 rounded-full"
                  style={{ background: '#4B7BF5' }}
                  animate={{ scale: [0.6, 1, 0.6], opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 1.4, repeat: Infinity, delay: 0.2 }}
                />
                <motion.span
                  className="w-2 h-2 rounded-full"
                  style={{ background: '#4B7BF5' }}
                  animate={{ scale: [0.6, 1, 0.6], opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 1.4, repeat: Infinity, delay: 0.4 }}
                />
              </div>
            ) : (
              <div className="text-sm leading-relaxed font-body" style={{ color: '#FFFFFF' }}>{renderContent(message.content)}</div>
            )}

            {/* Attachments */}
            {message.attachments && message.attachments.length > 0 && (
              <div className="mt-3 space-y-2">
                {message.attachments.map((att) => {
                  const Icon = getFileIcon(att.type)
                  return (
                    <div
                      key={att.id}
                      className="flex items-center gap-3 p-3 rounded-xl border transition-colors hover:border-primary/20"
                      style={{
                        background: 'rgba(26, 35, 24, 0.6)',
                        borderColor: 'rgba(255, 255, 255, 0.06)',
                      }}
                    >
                      <div
                        className="w-10 h-10 rounded-lg flex items-center justify-center"
                        style={{ background: 'rgba(232, 98, 42, 0.1)' }}
                      >
                        <Icon className="w-5 h-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-text-primary truncate font-body">
                          {att.name}
                        </p>
                        <p className="text-xs text-text-muted font-mono">{formatFileSize(att.size)}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Source chunks (citations) */}
            {!isUser && message.source_chunks && message.source_chunks.length > 0 && (
              <details className="mt-3 text-xs">
                <summary className="cursor-pointer text-text-muted hover:text-primary transition-colors font-body">
                  {message.source_chunks.length} source(s)
                </summary>
                <div className="mt-2 space-y-2">
                  {message.source_chunks.map((chunk, i) => (
                    <div
                      key={chunk.chunk_id || i}
                      className="p-2 rounded-lg border"
                      style={{
                        background: 'rgba(26, 35, 24, 0.4)',
                        borderColor: 'rgba(255, 255, 255, 0.05)',
                      }}
                    >
                      <p className="mb-1 font-mono text-primary">[chunk {i + 1}]</p>
                      {chunk.section && (
                        <p className="mb-1 text-text-primary font-medium">{chunk.section}</p>
                      )}
                      <p className="text-text-muted line-clamp-3 font-body">{chunk.text}</p>
                      {chunk.page != null && (
                        onSourceClick ? (
                          <button
                            type="button"
                            onClick={() => onSourceClick(chunk.file_id, chunk.page!)}
                            className="mt-1 inline-flex rounded px-1 text-primary font-mono underline decoration-primary/30 underline-offset-2 hover:decoration-primary focus-ring"
                            aria-label={`Open source on page ${chunk.page}`}
                          >
                            Page {chunk.page}
                          </button>
                        ) : (
                          <span className="text-primary font-mono">Page {chunk.page}</span>
                        )
                      )}
                      {chunk.start_time != null && chunk.end_time != null && (
                        <span className="text-primary ml-2 font-mono">
                          {Math.floor(chunk.start_time / 60)}:
                          {String(Math.floor(chunk.start_time % 60)).padStart(2, '0')} –{' '}
                          {Math.floor(chunk.end_time / 60)}:
                          {String(Math.floor(chunk.end_time % 60)).padStart(2, '0')}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </details>
            )}

            {/* Timestamp refs */}
            {!isUser && message.timestamp_refs && message.timestamp_refs.length > 0 && (
              <>
                <div className="mt-3 flex flex-wrap gap-2">
                  {message.timestamp_refs.map((ts, i) => {
                    const label = `${Math.floor(ts.start_time / 60)}:${String(Math.floor(ts.start_time % 60)).padStart(2, '0')}`
                    const className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium font-mono'
                    const style = {
                      background: 'rgba(232, 98, 42, 0.1)',
                      color: '#F0845A',
                      border: '1px solid rgba(232, 98, 42, 0.2)',
                    }

                    return onTimestampClick && ts.file_id ? (
                      <button
                        key={i}
                        onClick={() => onTimestampClick(ts)}
                        className={`${className} transition-all hover:scale-105 focus-ring`}
                        style={style}
                      >
                        <Play className="w-3 h-3" />
                        {label}
                      </button>
                    ) : (
                      <span
                        key={i}
                        className={className}
                        style={style}
                        title={!ts.file_id ? 'Source media is unavailable.' : undefined}
                      >
                        {label}
                      </span>
                    )
                  })}
                </div>
                {!onTimestampClick && (
                  <p className="mt-2 text-xs text-text-muted">
                    Playback is unavailable for this timestamp.
                  </p>
                )}
              </>
            )}

            {message.error && onRetry && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border px-3 py-2"
                style={{ borderColor: 'rgba(232, 98, 42, 0.25)', background: 'rgba(232, 98, 42, 0.06)' }}>
                <span className="text-xs text-text-muted">{message.error}</span>
                <button
                  type="button"
                  onClick={onRetry}
                  className="text-xs font-medium text-primary hover:underline focus-ring"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          <p className="text-xs mt-1.5 px-1 font-mono" style={{ color: '#5A5A4E' }}>
            {format(new Date(message.created_at), 'h:mm a')}
          </p>
        </div>
      </div>

      {/* Action buttons on hover (AI messages only) */}
      {!isUser && (
        <div className="absolute right-0 top-2 flex items-center gap-1 opacity-100 transition-opacity duration-200 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <button
            onClick={handleCopy}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-white/5"
            aria-label="Copy message"
            style={{ color: '#8A8A7A' }}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleFeedback('up')}
            aria-pressed={feedback === 'up'}
            disabled={
              isSavingFeedback || message.pending || message.id.startsWith('temp-')
            }
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-white/5"
            aria-label="Thumbs up"
            style={{ color: feedback === 'up' ? '#E8622A' : '#8A8A7A' }}
          >
            <ThumbsUp className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleFeedback('down')}
            aria-pressed={feedback === 'down'}
            disabled={
              isSavingFeedback || message.pending || message.id.startsWith('temp-')
            }
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-white/5"
            aria-label="Thumbs down"
            style={{ color: feedback === 'down' ? '#E8622A' : '#8A8A7A' }}
          >
            <ThumbsDown className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </motion.div>
  )
}
