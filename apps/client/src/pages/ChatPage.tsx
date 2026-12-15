import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import {
  X,
  Sparkles,
  FolderOpen,
  Loader2,
  Pencil,
  Star,
  Check,
} from 'lucide-react'
import { useStore } from '@/store'
import MainLayout from '@/components/layout/MainLayout'
import ChatMessage from '@/components/chat/ChatMessage'
import ChatInput, { type ChatPanel } from '@/components/chat/ChatInput'
import TypingIndicator from '@/components/chat/TypingIndicator'
import FilePickerPanel from '@/components/chat/FilePickerPanel'
import TranslatePanel from '@/components/chat/TranslatePanel'
import FileDetailPanel from '@/components/files/FileDetailPanel'
import {
  buildAssetUrl,
  chatApi,
  extractError,
  filesApi,
  type StreamHandle,
} from '@/lib/api'
import type { Message, TimestampRef, FileMetadata } from '@/types'
import toast from 'react-hot-toast'

const TEMP_USER_PREFIX = 'temp-user-'
const TEMP_AI_PREFIX = 'temp-ai-'

function isHttpNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('response' in error)) {
    return false
  }
  const response = error.response
  return (
    typeof response === 'object' &&
    response !== null &&
    'status' in response &&
    response.status === 404
  )
}

export default function ChatPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const {
    conversations,
    setActiveConversation,
    loadConversations,
    upsertConversation,
    updateConversation,
    files,
    loadFiles,
  } = useStore()
  const [messages, setMessages] = useState<Message[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [conversationNotFound, setConversationNotFound] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [isStreaming, setIsStreaming] = useState(false)
  const [openPanel, setOpenPanel] = useState<ChatPanel>(null)
  const [draftFromTranslate, setDraftFromTranslate] = useState<string>('')
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([])
  const [activeMediaFileId, setActiveMediaFileId] = useState<string | null>(null)
  const [retryRequest, setRetryRequest] = useState<{
    content: string
    attachmentIds?: string[]
    userMessageId?: string
  } | null>(null)
  const [isRenaming, setIsRenaming] = useState(false)
  const [renameTitle, setRenameTitle] = useState('')
  const [isSavingTitle, setIsSavingTitle] = useState(false)
  const [isUpdatingFavorite, setIsUpdatingFavorite] = useState(false)
  const [previewedPdf, setPreviewedPdf] = useState<{
    file: FileMetadata
    page: number
  } | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const streamHandleRef = useRef<StreamHandle | null>(null)
  const conversation = conversations.find((c) => c.id === id)

  // ---------- Bootstrapping ----------
  useEffect(() => {
    if (!id) return
    setActiveConversation(id)
    setIsLoading(true)
    setLoadError(null)
    setConversationNotFound(false)
    let cancelled = false
    Promise.all([
      chatApi.getConversation(id),
      chatApi.listMessages(id),
      loadFiles(),
    ])
      .then(([conv, list]) => {
        if (cancelled) return
        upsertConversation(conv)
        setMessages(list)
        setSelectedFileIds(conv.file_ids || [])
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(extractError(err))
          setConversationNotFound(isHttpNotFound(err))
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
      streamHandleRef.current?.close()
      streamHandleRef.current = null
    }
  }, [id, loadAttempt, setActiveConversation, upsertConversation, loadFiles])

  useEffect(() => {
    if (conversations.length === 0) loadConversations().catch(() => {})
  }, [conversations.length, loadConversations])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isStreaming])

  // ---------- Streaming send ----------
  const handleSend = useCallback(
    async (
      content: string,
      attachmentIds?: string[],
      retryUserMessageId?: string,
    ) => {
      if (!id || isStreaming) return
      setRetryRequest({ content, attachmentIds, userMessageId: retryUserMessageId })

      // Sync attachments with the conversation if they changed.
      const activeFileIds = attachmentIds ?? selectedFileIds
      const attachments = activeFileIds.flatMap((fileId) => {
        const file = files.find((item) => item.id === fileId)
        return file
          ? [{
              id: file.id,
              name: file.original_name,
              type: file.file_type,
              size: file.size_bytes,
            }]
          : []
      })
      if (activeFileIds.length > 0 && conversation) {
        const same =
          activeFileIds.length === (conversation.file_ids?.length || 0) &&
          activeFileIds.every((f) => conversation.file_ids.includes(f))
        if (!same) {
          try {
            await updateConversation(id, { file_ids: activeFileIds })
          } catch (err) {
            toast.error(extractError(err))
          }
        }
      }

      const now = new Date().toISOString()
      const tempUserId = `${TEMP_USER_PREFIX}${Date.now()}`
      const tempAiId = `${TEMP_AI_PREFIX}${Date.now()}`

      const optimisticUser: Message = {
        id: tempUserId,
        conversation_id: id,
        user_id: 'me',
        role: 'user',
        content,
        source_chunks: [],
        timestamp_refs: [],
        attachments,
        created_at: now,
      }
      const pendingAssistant: Message = {
        id: tempAiId,
        conversation_id: id,
        user_id: 'ai',
        role: 'assistant',
        content: '',
        source_chunks: [],
        timestamp_refs: [],
        created_at: now,
        pending: true,
      }

      // Reuse the failed turn's persisted user message when retrying.
      setMessages((prev) =>
        retryUserMessageId
          ? [...prev, pendingAssistant]
          : [...prev, optimisticUser, pendingAssistant],
      )
      setIsStreaming(true)

      const handle = chatApi.streamMessage(id, content, {
        onUserMessage: (uid) => {
          if (retryUserMessageId) return
          setMessages((prev) =>
            prev.map((m) => (m.id === tempUserId ? { ...m, id: uid } : m)),
          )
          setRetryRequest((prev) =>
            prev ? { ...prev, userMessageId: uid } : prev,
          )
        },
        onSources: (chunks) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId ? { ...m, source_chunks: chunks } : m,
            ),
          )
        },
        onToken: (text) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId
                ? { ...m, content: m.content + text, pending: false }
                : m,
            ),
          )
        },
        onDone: ({ message_id, timestamp_refs, content: full }) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId
                ? {
                    ...m,
                    id: message_id,
                    content: full || m.content,
                    timestamp_refs,
                    pending: false,
                    error: undefined,
                  }
                : m,
            ),
          )
          // Refresh conversation summary (message_count / updated_at).
          chatApi.getConversation(id).then(upsertConversation).catch(() => {})
        },
        onError: (msg) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId
                ? { ...m, pending: false, error: msg || 'Streaming failed' }
                : m,
            ),
          )
          toast.error(msg || 'Streaming failed')
        },
        onClose: () => {
          setIsStreaming(false)
          streamHandleRef.current = null
        },
      }, retryUserMessageId)
      streamHandleRef.current = handle
    },
    [id, isStreaming, conversation, updateConversation, upsertConversation, selectedFileIds, files],
  )

  // ---------- Misc handlers ----------
  const handleStop = useCallback(() => {
    streamHandleRef.current?.close()
    streamHandleRef.current = null
    setIsStreaming(false)
    setMessages((prev) =>
      prev.map((m) =>
        m.pending
          ? { ...m, content: m.content || 'Response stopped.', pending: false }
          : m,
      ),
    )
  }, [])

  const toggleFile = (fid: string) =>
    setSelectedFileIds((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid],
    )

  // ---------- Media player surface ----------
  // For audio/video files attached to the conversation, render a deep-linkable
  // player so timestamp pills can seek inside it.
  const playableFile = useMemo<FileMetadata | null>(() => {
    const ids = conversation?.file_ids || []
    const mediaFiles = files.filter(
      (file) =>
        ids.includes(file.id) &&
        (file.file_type === 'audio' || file.file_type === 'video'),
    )
    return (
      mediaFiles.find((file) => file.id === activeMediaFileId) ??
      mediaFiles[0] ??
      null
    )
  }, [activeMediaFileId, conversation?.file_ids, files])

  const playerRef = useRef<HTMLAudioElement | HTMLVideoElement>(null)
  const pendingTimestampRef = useRef<TimestampRef | null>(null)
  const [mediaUrl, setMediaUrl] = useState<string>('')
  const [mediaUrlFileId, setMediaUrlFileId] = useState<string | null>(null)
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [mediaAttempt, setMediaAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    if (!playableFile) {
      setMediaUrl('')
      setMediaUrlFileId(null)
      setMediaError(null)
      return
    }
    setMediaUrl('')
    setMediaUrlFileId(null)
    setMediaError(null)
    filesApi
      .downloadUrl(playableFile.id)
      .then((url) => {
        if (!cancelled) {
          setMediaUrl(buildAssetUrl(url))
          setMediaUrlFileId(playableFile.id)
        }
      })
      .catch((err) => {
        if (!cancelled) setMediaError(extractError(err))
      })
    return () => {
      cancelled = true
    }
  }, [playableFile, mediaAttempt])

  const handleTimestampClick = (ref: TimestampRef) => {
    const sourceFile = files.find(
      (file) =>
        file.id === ref.file_id &&
        conversation?.file_ids.includes(file.id) &&
        (file.file_type === 'audio' || file.file_type === 'video'),
    )
    if (!sourceFile) {
      toast.error('Source media is unavailable.')
      return
    }
    if (sourceFile.id !== playableFile?.id) {
      pendingTimestampRef.current = ref
      setActiveMediaFileId(sourceFile.id)
      return
    }
    if (playerRef.current) {
      playerRef.current.currentTime = ref.start_time
      playerRef.current.play().catch(() => {})
    }
  }

  const handleMediaLoadedMetadata = () => {
    const pending = pendingTimestampRef.current
    if (!pending || pending.file_id !== playableFile?.id || !playerRef.current) {
      return
    }
    playerRef.current.currentTime = pending.start_time
    pendingTimestampRef.current = null
    playerRef.current.play().catch(() => {})
  }

  const handleRename = async (event: React.FormEvent) => {
    event.preventDefault()
    const title = renameTitle.trim()
    if (!id || !title || !conversation || title === conversation.title) {
      setIsRenaming(false)
      return
    }
    setIsSavingTitle(true)
    try {
      await updateConversation(id, { title })
      setIsRenaming(false)
      toast.success('Conversation renamed')
    } catch (err) {
      toast.error(extractError(err))
    } finally {
      setIsSavingTitle(false)
    }
  }

  const handleToggleFavorite = async () => {
    if (!id || !conversation || isUpdatingFavorite) return
    setIsUpdatingFavorite(true)
    try {
      const isFavorite = !conversation.is_favorite
      await updateConversation(id, { is_favorite: isFavorite })
      toast.success(isFavorite ? 'Added to favorites' : 'Removed from favorites')
    } catch (err) {
      toast.error(extractError(err))
    } finally {
      setIsUpdatingFavorite(false)
    }
  }

  if ((loadError || conversationNotFound) && !isLoading) {
    return (
      <MainLayout>
        <div className="flex items-center justify-center h-screen px-6">
          <div className="text-center max-w-md">
            <h2 className="text-xl font-semibold text-text-primary mb-2">
              {conversationNotFound ? 'Chat not found' : 'Unable to load this conversation'}
            </h2>
            <p className="text-sm text-text-muted mb-5">
              {conversationNotFound
                ? 'This conversation may have been deleted or the link may be incorrect.'
                : loadError}
            </p>
            <div className="flex items-center justify-center gap-4">
              {!conversationNotFound && (
                <button
                  onClick={() => {
                    setIsLoading(true)
                    setLoadError(null)
                    setConversationNotFound(false)
                    setLoadAttempt((attempt) => attempt + 1)
                  }}
                  className="text-primary hover:underline"
                >
                  Try again
                </button>
              )}
              <button
                onClick={() => navigate('/dashboard')}
                className="text-text-muted hover:text-text-primary"
              >
                Back to dashboard
              </button>
            </div>
          </div>
        </div>
      </MainLayout>
    )
  }

  if (!id || (!conversation && !isLoading)) {
    return (
      <MainLayout>
        <div className="flex items-center justify-center h-screen">
          <div className="text-center">
            <h2 className="text-xl font-semibold text-text-primary mb-2">Chat not found</h2>
            <button
              onClick={() => navigate('/dashboard')}
              className="text-primary hover:underline"
            >
              Go back to dashboard
            </button>
          </div>
        </div>
      </MainLayout>
    )
  }

  return (
    <MainLayout className="flex min-h-[calc(100dvh-68px)] flex-col md:h-screen">
      <div className="flex min-h-[72px] items-center justify-between gap-3 border-b border-white/[0.07] bg-[#17191C]/95 px-4 py-3 backdrop-blur-sm sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/[0.12]">
            <Sparkles className="w-5 h-5" style={{ color: '#E8622A' }} />
          </div>
          <div>
            {isRenaming ? (
              <form onSubmit={handleRename} className="flex items-center gap-1">
                <input
                  autoFocus
                  value={renameTitle}
                  onChange={(event) => setRenameTitle(event.target.value)}
                  maxLength={200}
                  aria-label="Conversation title"
                  className="w-48 rounded-md bg-white/5 px-2 py-1 text-sm text-text-primary outline-none focus:ring-1 focus:ring-primary"
                />
                <button
                  type="submit"
                  disabled={isSavingTitle || !renameTitle.trim()}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-primary hover:bg-white/5 disabled:opacity-40"
                  aria-label="Save conversation title"
                >
                  {isSavingTitle ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setIsRenaming(false)}
                  disabled={isSavingTitle}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-text-muted hover:bg-white/5"
                  aria-label="Cancel renaming"
                >
                  <X className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-1">
                <h2 className="max-w-[45vw] truncate font-semibold text-text-primary sm:max-w-[480px]">
                  {conversation?.title || 'Conversation'}
                </h2>
                <button
                  onClick={() => {
                    setRenameTitle(conversation?.title || '')
                    setIsRenaming(true)
                  }}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-white/5"
                  aria-label="Rename conversation"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleToggleFavorite}
                  disabled={isUpdatingFavorite}
                  className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white/5 disabled:opacity-50"
                  style={{ color: conversation?.is_favorite ? '#E8622A' : '#8A8A7A' }}
                  aria-label={conversation?.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-pressed={conversation?.is_favorite ?? false}
                >
                  <Star className="w-4 h-4" fill={conversation?.is_favorite ? 'currentColor' : 'none'} />
                </button>
              </div>
            )}
            <p className="text-xs text-text-muted">
              {(conversation?.message_count ?? messages.length)} messages
              {isStreaming && (
                <span className="ml-2 inline-flex items-center gap-1" style={{ color: '#E8622A' }}>
                  <Loader2 className="w-3 h-3 animate-spin" /> streaming
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            onClick={() => navigate('/files')}
            className="w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-white/5"
            style={{ color: '#8A8A7A' }}
            aria-label="Open files"
            title="Open files"
          >
            <FolderOpen className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate('/dashboard')}
            className="w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-white/5"
            style={{ color: '#8A8A7A' }}
            aria-label="Close chat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Media player surface (when audio/video attached) */}
      {playableFile && mediaUrl && mediaUrlFileId === playableFile.id && (
        <div className="border-b border-white/[0.07] bg-[#17191C] px-4 py-3 sm:px-6">
          <p className="mb-2 truncate text-xs font-medium text-text-muted">{playableFile.original_name}</p>
          {playableFile.file_type === 'video' ? (
            <video
              key={playableFile.id}
              ref={playerRef as React.RefObject<HTMLVideoElement>}
              src={mediaUrl}
              controls
              onLoadedMetadata={handleMediaLoadedMetadata}
              className="max-h-56 w-full rounded-xl bg-black sm:max-h-72"
            />
          ) : (
            <audio
              key={playableFile.id}
              ref={playerRef as React.RefObject<HTMLAudioElement>}
              src={mediaUrl}
              controls
              onLoadedMetadata={handleMediaLoadedMetadata}
              className="w-full"
            />
          )}
        </div>
      )}
      {playableFile && mediaError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 px-6 py-3 text-sm"
          style={{ backgroundColor: 'rgba(23, 25, 28, 0.95)', borderBottom: '1px solid rgba(255,255,255,0.07)', color: '#F4F3EF' }}
        >
          <span>Unable to load {playableFile.original_name}: {mediaError}</span>
          <button
            onClick={() => setMediaAttempt((attempt) => attempt + 1)}
            className="flex-shrink-0 text-primary hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-4 scrollbar-thin sm:p-6">
        {isLoading ? (
          <div className="flex items-center justify-center h-full">
            <TypingIndicator />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/[0.1]">
                <Sparkles className="w-8 h-8" style={{ color: '#E8622A' }} />
              </div>
              <h3 className="mb-2 text-lg font-semibold text-text-primary">
                Start a conversation
              </h3>
              <p className="max-w-sm text-sm text-text-muted">
                Ask questions about your uploaded files or start a new topic.
              </p>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto">
            {messages.map((message, index) => (
              <ChatMessage
                key={message.id}
                message={message}
                index={index}
                onSourceClick={(fileId, page) => {
                  const sourceFile = files.find(
                    (file) => file.id === fileId && file.file_type === 'pdf',
                  )
                  if (sourceFile) setPreviewedPdf({ file: sourceFile, page })
                  else toast.error('The cited document is unavailable.')
                }}
                onTimestampClick={
                  playableFile && mediaUrlFileId === playableFile.id
                    ? handleTimestampClick
                    : undefined
                }
                onRetry={
                  message.error && retryRequest
                    ? () =>
                        handleSend(
                          retryRequest.content,
                          retryRequest.attachmentIds,
                          retryRequest.userMessageId,
                        )
                    : undefined
                }
              />
            ))}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      <div className="border-t border-white/[0.07] bg-[#17191C]/95 px-4 py-3 backdrop-blur-sm sm:px-6 sm:py-4">
        <div className="max-w-3xl mx-auto">
          <AnimatePresence>
            {openPanel === 'files' && (
              <FilePickerPanel
                key="files"
                selectedIds={selectedFileIds}
                onToggle={toggleFile}
                onClose={() => setOpenPanel(null)}
              />
            )}
            {openPanel === 'audio' && (
              <FilePickerPanel
                key="audio"
                selectedIds={selectedFileIds}
                onToggle={toggleFile}
                onClose={() => setOpenPanel(null)}
                fileTypes={['audio', 'video']}
                title="Attach audio or video"
              />
            )}
            {openPanel === 'translate' && (
              <TranslatePanel
                key="translate"
                onClose={() => setOpenPanel(null)}
                onUseInChat={(text) => {
                  setDraftFromTranslate(text)
                  setOpenPanel(null)
                }}
              />
            )}
          </AnimatePresence>
          <ChatInput
            onSend={handleSend}
            isLoading={isStreaming}
            onStop={handleStop}
            onOpenPanel={(p) => setOpenPanel(openPanel === p ? null : p)}
            selectedFileIds={selectedFileIds}
            onClearAttachments={() => setSelectedFileIds([])}
            draft={draftFromTranslate}
          />
        </div>
      </div>
      <AnimatePresence>
        {previewedPdf && (
          <FileDetailPanel
            file={previewedPdf.file}
            initialPage={previewedPdf.page}
            onClose={() => setPreviewedPdf(null)}
          />
        )}
      </AnimatePresence>
    </MainLayout>
  )
}
