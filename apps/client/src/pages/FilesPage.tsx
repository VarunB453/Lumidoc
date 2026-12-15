import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search,
  Grid3X3,
  List,
  FileText,
  Music,
  Video,
  MessageSquare,
  Sparkles,
  Trash2,
  Eye,
  ArrowUpDown,
  Upload,
  X,
} from 'lucide-react'
import { useStore } from '@/store'
import MainLayout from '@/components/layout/MainLayout'
import Card from '@/components/ui/Card'
import Badge from '@/components/ui/Badge'
import { cn, formatFileSize } from '@/lib/utils'
import { extractError } from '@/lib/api'
import type { FileMetadata, FileType } from '@/types'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import FileDetailPanel from '@/components/files/FileDetailPanel'

type ViewMode = 'grid' | 'list'
type FilterType = 'all' | FileType
type StatusFilter = 'all' | 'ready' | 'processing' | 'pending' | 'failed'
type SortMode = 'newest' | 'oldest' | 'name' | 'size'

const fileIcons: Record<FileType, typeof FileText> = {
  pdf: FileText,
  audio: Music,
  video: Video,
}

function getFileColor(type: FileType) {
  switch (type) {
    case 'pdf': return { icon: 'text-red-400', bg: 'bg-red-500/10' }
    case 'audio': return { icon: 'text-blue-400', bg: 'bg-blue-500/10' }
    case 'video': return { icon: 'text-green-400', bg: 'bg-green-500/10' }
  }
}

export default function FilesPage() {
  const navigate = useNavigate()
  const { files, loadFiles, removeFile, createConversation } = useStore()
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const [filter, setFilter] = useState<FilterType>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sortMode, setSortMode] = useState<SortMode>('newest')
  const [searchQuery, setSearchQuery] = useState('')
  const [hoveredFile, setHoveredFile] = useState<string | null>(null)
  const [previewFile, setPreviewFile] = useState<FileMetadata | null>(null)

  useEffect(() => {
    loadFiles().catch((err) => toast.error(extractError(err)))
  }, [loadFiles])

  const filteredFiles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return files
      .filter((file) => {
        const matchesType = filter === 'all' || file.file_type === filter
        const matchesStatus = statusFilter === 'all' || file.status === statusFilter
        const matchesSearch = !query || file.original_name.toLowerCase().includes(query)
        return matchesType && matchesStatus && matchesSearch
      })
      .sort((a, b) => {
        if (sortMode === 'name') return a.original_name.localeCompare(b.original_name)
        if (sortMode === 'size') return b.size_bytes - a.size_bytes
        const difference = new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        return sortMode === 'oldest' ? -difference : difference
      })
  }, [files, filter, statusFilter, searchQuery, sortMode])

  const handleChat = async (fileId: string) => {
    try {
      const conv = await createConversation({ title: 'File chat', file_ids: [fileId] })
      navigate(`/chat/${conv.id}`)
    } catch (err) {
      toast.error(extractError(err))
    }
  }

  const handleDelete = async (fileId: string) => {
    try {
      await removeFile(fileId)
      toast.success('File deleted')
    } catch (err) {
      toast.error(extractError(err))
    }
  }

  const filters: { value: FilterType; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'pdf', label: 'PDFs' },
    { value: 'audio', label: 'Audio' },
    { value: 'video', label: 'Video' },
  ]

  const renderFileCard = (file: FileMetadata, index: number) => {
    const Icon = fileIcons[file.file_type]
    const colors = getFileColor(file.file_type)
    return (
      <motion.div
        key={file.id}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: index * 0.05 }}
        onMouseEnter={() => setHoveredFile(file.id)}
        onMouseLeave={() => setHoveredFile(null)}
      >
        <Card
          hover
          className={cn('group p-5 relative overflow-hidden', hoveredFile === file.id && 'ring-2 ring-primary/20')}
        >
          <div className="flex items-start justify-between mb-4">
            <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center', colors.bg)}>
              <Icon className={cn('w-6 h-6', colors.icon)} />
            </div>
            <Badge variant={file.status === 'ready' ? 'success' : 'warning'}>
              {file.status}
            </Badge>
          </div>
          <h3 className="font-medium truncate mb-1" style={{ color: '#F2F0E8' }}>{file.original_name}</h3>
          <p className="text-xs mb-3" style={{ color: '#8A8A7A' }}>
            {formatFileSize(file.size_bytes)} • {format(new Date(file.created_at), 'MMM d, yyyy')}
          </p>
          <div
            className="mt-3 flex items-center gap-2 border-t border-white/[0.06] pt-3 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
          >
                <button
                  onClick={() => handleChat(file.id)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors focus-ring"
                  style={{ backgroundColor: 'rgba(232, 98, 42, 0.1)', color: '#E8622A' }}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Chat
                </button>
                <button
                  onClick={() => setPreviewFile(file)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors focus-ring"
                  style={{ backgroundColor: 'rgba(75, 123, 245, 0.1)', color: '#4B7BF5' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Insights
                </button>
                <button
                  onClick={() => handleDelete(file.id)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors focus-ring"
                  aria-label="Delete file"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
          </div>
        </Card>
      </motion.div>
    )
  }

  return (
    <MainLayout hideGhostCursor>
      <div className="min-h-screen p-5 sm:p-6 lg:p-8" style={{ backgroundColor: 'var(--app-bg)' }}>
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-7"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="mb-2 text-sm text-text-muted">Your workspace</p>
              <h1 className="text-3xl font-semibold tracking-tight text-text-primary">
                Document library
              </h1>
              <p className="mt-2 text-sm text-text-muted">
                Search, organize, and explore your documents and recordings.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/upload')}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-600 focus-ring"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload
              </button>
              <button
                onClick={() => setViewMode('grid')}
                className={cn('w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-200 focus-ring border', viewMode === 'grid' ? 'border-primary/30 bg-primary/[0.12]' : 'border-white/[0.08] hover:bg-white/5')}
                style={{
                  color: viewMode === 'grid' ? '#F0845A' : '#A2A3A6',
                }}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
              >
                <Grid3X3 className="w-5 h-5" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={cn('w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-200 focus-ring border', viewMode === 'list' ? 'border-primary/30 bg-primary/[0.12]' : 'border-white/[0.08] hover:bg-white/5')}
                style={{
                  color: viewMode === 'list' ? '#F0845A' : '#A2A3A6',
                }}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
              >
                <List className="w-5 h-5" />
              </button>
            </div>
          </div>
        </motion.div>

        <div className="mb-5 rounded-2xl border border-white/[0.07] bg-[#17191C] p-3 sm:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div role="group" aria-label="Filter by file type" className="flex items-center gap-2 overflow-x-auto pb-1">
            {filters.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                aria-pressed={filter === f.value}
                className={cn('px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 focus-ring whitespace-nowrap border')}
                style={{
                  backgroundColor: filter === f.value ? 'rgba(232, 98, 42, 0.13)' : 'transparent',
                  color: filter === f.value ? '#F0845A' : '#A2A3A6',
                  borderColor: filter === f.value ? 'rgba(232, 98, 42, 0.3)' : 'rgba(255,255,255,0.08)',
                }}
              >
                {f.label}
              </button>
            ))}
            </div>
            <div className="flex flex-1 flex-col gap-2 sm:flex-row lg:justify-end">
              <div className="relative min-w-0 flex-1 sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-light" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search files"
                  placeholder="Search files..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#111315] py-2.5 pl-9 pr-10 text-sm text-text-primary placeholder:text-text-light focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-text-muted hover:bg-white/[0.06] hover:text-text-primary focus-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <label className="flex min-h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#111315] px-3 text-sm text-text-muted sm:w-auto">
                <ArrowUpDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sr-only">Sort files</span>
                <select
                  value={sortMode}
                  onChange={(event) => setSortMode(event.target.value as SortMode)}
                  className="w-full border-0 bg-transparent py-2 pr-7 text-sm text-text-primary focus:ring-0 sm:w-auto"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="name">Name A–Z</option>
                  <option value="size">Largest first</option>
                </select>
              </label>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
            <span className="mr-1 text-xs text-text-light">Status</span>
            {([
              ['all', 'Any status'],
              ['ready', 'Ready'],
              ['processing', 'Processing'],
              ['pending', 'Pending'],
              ['failed', 'Failed'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                aria-pressed={statusFilter === value}
                className={cn(
                  'rounded-full px-3 py-1 text-xs transition-colors focus-ring',
                  statusFilter === value
                    ? 'bg-white/[0.1] text-text-primary'
                    : 'text-text-muted hover:bg-white/[0.05] hover:text-text-primary',
                )}
              >
                {label}
              </button>
            ))}
            <span className="ml-auto text-xs text-text-light" aria-live="polite">
              {filteredFiles.length} {filteredFiles.length === 1 ? 'file' : 'files'}
            </span>
          </div>
        </div>

        {filteredFiles.length > 0 ? (
          <AnimatePresence mode="wait">
            {viewMode === 'grid' ? (
              <motion.div
                key="grid"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
              >
                {filteredFiles.map(renderFileCard)}
              </motion.div>
            ) : (
              <motion.div
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-2"
              >
                {filteredFiles.map((file, index) => {
                  const Icon = fileIcons[file.file_type]
                  const colors = getFileColor(file.file_type)
                  return (
                    <motion.div
                      key={file.id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.05 }}
                    >
                      <Card hover className="p-4">
                        <div className="flex items-center gap-4">
                          <div className={cn('w-10 h-10 rounded-lg flex items-center justify-center', colors.bg)}>
                            <Icon className={cn('w-5 h-5', colors.icon)} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="font-medium truncate" style={{ color: '#F2F0E8' }}>{file.original_name}</h3>
                            <p className="text-xs" style={{ color: '#8A8A7A' }}>
                              {formatFileSize(file.size_bytes)} • {format(new Date(file.created_at), 'MMM d, yyyy')}
                            </p>
                          </div>
                          <Badge variant={file.status === 'ready' ? 'success' : 'warning'}>
                            {file.status}
                          </Badge>
                          <div className="flex items-center gap-1">
                            <button onClick={() => handleChat(file.id)} className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-white/5 focus-ring" style={{ color: '#8A8A7A' }} aria-label="Chat with file">
                              <MessageSquare className="w-4 h-4" />
                            </button>
                            <button onClick={() => setPreviewFile(file)} className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-white/5 focus-ring" style={{ color: '#8A8A7A' }} aria-label="Open insights">
                              <Eye className="w-4 h-4" />
                            </button>
                            <button onClick={() => handleDelete(file.id)} className="w-8 h-8 rounded-lg flex items-center justify-center text-red-400 hover:bg-red-500/10 transition-colors focus-ring" aria-label="Delete file">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </Card>
                    </motion.div>
                  )
                })}
              </motion.div>
            )}
          </AnimatePresence>
        ) : (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-16">
            <div className="w-20 h-20 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: 'rgba(232, 98, 42, 0.1)' }}>
              <Search className="w-10 h-10" style={{ color: '#E8622A' }} />
            </div>
            <h3 className="text-lg font-semibold mb-2 text-text-primary">
              {files.length ? 'No matching files' : 'Your library is empty'}
            </h3>
            <p className="text-sm max-w-sm mx-auto text-text-muted">
              {files.length
                ? 'Try adjusting your search or filters to find what you need.'
                : 'Upload your first document or recording to get started.'}
            </p>
            {files.length ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setFilter('all')
                  setStatusFilter('all')
                }}
                className="mt-4 rounded-lg px-3 py-2 text-sm font-medium text-[#F0845A] hover:bg-white/[0.05] focus-ring"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/upload')}
                className="mt-4 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-600 focus-ring"
              >
                Upload a file
              </button>
            )}
          </motion.div>
        )}
      </div>
      <AnimatePresence>
        {previewFile && (
          <FileDetailPanel
            file={previewFile}
            onClose={() => setPreviewFile(null)}
          />
        )}
      </AnimatePresence>
    </MainLayout>
  )
}
