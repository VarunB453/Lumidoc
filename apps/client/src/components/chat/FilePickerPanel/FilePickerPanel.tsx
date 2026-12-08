import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { FileText, Music, Video, Check, Upload, Loader2, AlertCircle } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '@/store'
import { cn, formatFileSize } from '@/lib/utils'
import { extractError } from '@/lib/api'
import type { FileType } from '@/types'

const ICONS: Record<FileType, typeof FileText> = {
  pdf: FileText,
  audio: Music,
  video: Video,
}

const COLORS: Record<FileType, { icon: string; bg: string }> = {
  pdf: { icon: 'text-red-500', bg: 'bg-red-50 dark:bg-red-900/30' },
  audio: { icon: 'text-blue-500', bg: 'bg-blue-50 dark:bg-blue-900/30' },
  video: { icon: 'text-green-500', bg: 'bg-green-50 dark:bg-green-900/30' },
}

interface Props {
  selectedIds: string[]
  onToggle: (id: string) => void
  onClose: () => void
  fileTypes?: FileType[]
  title?: string
}

export default function FilePickerPanel({
  selectedIds,
  onToggle,
  onClose,
  fileTypes,
  title = 'Attach files from your library',
}: Props) {
  const navigate = useNavigate()
  const { files, loadFiles } = useStore()
  const [loadError, setLoadError] = useState<string | null>(null)

  const refreshFiles = useCallback(async () => {
    setLoadError(null)
    try {
      await loadFiles()
    } catch (error) {
      setLoadError(extractError(error))
    }
  }, [loadFiles])

  useEffect(() => {
    void refreshFiles()
  }, [refreshFiles])

  const matchingFiles = files.filter(
    (file) => !fileTypes || fileTypes.includes(file.file_type),
  )
  const ready = matchingFiles.filter((file) => file.status === 'ready')
  const processing = matchingFiles.filter((file) => file.status !== 'ready')

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      className="surface rounded-2xl shadow-soft-lg border border-primary-50 dark:border-primary-900 p-4 mb-3 max-h-72 overflow-y-auto scrollbar-thin"
    >
      <div className="flex items-center justify-between mb-3">
        <h4 className="font-semibold text-sm text-text-primary">{title}</h4>
        <button
          onClick={onClose}
          className="text-xs text-text-muted hover:text-text-primary"
        >
          Done
        </button>
      </div>
      {loadError ? (
        <div role="alert" className="text-center py-6">
          <p className="text-sm text-red-500 mb-3">{loadError}</p>
          <button
            onClick={() => void refreshFiles()}
            className="text-sm text-primary font-medium hover:underline"
          >
            Try again
          </button>
        </div>
      ) : matchingFiles.length === 0 ? (
        <div className="text-center py-6">
          <Upload className="w-6 h-6 text-text-muted mx-auto mb-2" />
          <p className="text-sm text-text-muted mb-3">
            {fileTypes
              ? 'You haven\'t uploaded any matching files yet.'
              : 'You haven\'t uploaded any files yet.'}
          </p>
          <button
            onClick={() => navigate('/upload')}
            className="text-sm text-primary font-medium hover:underline"
          >
            Upload a file
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {ready.map((file) => {
            const Icon = ICONS[file.file_type]
            const c = COLORS[file.file_type]
            const selected = selectedIds.includes(file.id)
            return (
              <button
                key={file.id}
                onClick={() => onToggle(file.id)}
                className={cn(
                  'w-full flex items-center gap-3 p-2 rounded-xl transition-colors text-left focus-ring',
                  selected
                    ? 'bg-primary-50 dark:bg-primary-900/30 ring-1 ring-primary'
                    : 'hover:bg-primary-50/60 dark:hover:bg-primary-900/20',
                )}
              >
                <div
                  className={cn(
                    'w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0',
                    c.bg,
                  )}
                >
                  <Icon className={cn('w-4 h-4', c.icon)} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-text-primary truncate">
                    {file.original_name}
                  </p>
                  <p className="text-xs text-text-muted">
                    {formatFileSize(file.size_bytes)}
                  </p>
                </div>
                {selected && <Check className="w-4 h-4 text-primary" />}
              </button>
            )
          })}
          {processing.map((file) => (
            <div
              key={file.id}
              className="flex items-center gap-3 p-2 rounded-xl"
              aria-label={`${file.original_name}: ${file.status}`}
            >
              {file.status === 'failed' ? (
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-500" />
              ) : (
                <Loader2 className="w-4 h-4 flex-shrink-0 animate-spin text-text-muted" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-text-primary truncate">
                  {file.original_name}
                </p>
                <p className={cn('text-xs', file.status === 'failed' ? 'text-red-500' : 'text-text-muted')}>
                  {file.status === 'failed' ? 'Processing failed' : `Status: ${file.status}`}
                  {file.status === 'failed' && file.error_message ? ` — ${file.error_message}` : ''}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  )
}
