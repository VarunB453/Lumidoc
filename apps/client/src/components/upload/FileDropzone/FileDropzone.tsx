import { useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import { motion } from 'framer-motion'
import { Upload, FileText, Music, Video } from 'lucide-react'
import { cn } from '@/lib/utils'
import toast from 'react-hot-toast'

const acceptedTypes = {
  'application/pdf': ['.pdf'],
  'audio/*': ['.mp3', '.wav', '.m4a', '.ogg', '.flac'],
  'video/*': ['.mp4', '.mov', '.webm', '.mkv'],
}

interface FileDropzoneProps {
  onFilesDrop: (files: File[]) => void
}

export default function FileDropzone({ onFilesDrop }: FileDropzoneProps) {
  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      onFilesDrop(acceptedFiles)
      toast.success(`${acceptedFiles.length} file(s) added to upload queue`)
    },
    [onFilesDrop]
  )

  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    onDrop,
    onDropRejected: (rejectedFiles) => {
      rejectedFiles.forEach(({ file, errors }) => {
        const reason = errors.map((error) => error.message).join(', ')
        toast.error(`${file.name}: ${reason}`)
      })
    },
    accept: acceptedTypes,
    multiple: true,
  })

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full"
    >
      <div
        {...getRootProps()}
        className={cn(
          'relative cursor-pointer rounded-3xl border-2 border-dashed p-7 text-center transition-all duration-300 sm:p-12',
          'hover:border-primary/50',
          isDragActive && 'scale-[1.01]',
          isDragReject && 'border-red-400',
          'focus-ring'
        )}
        style={{
          backgroundColor: isDragActive ? 'rgba(232, 98, 42, 0.06)' : 'rgba(23, 25, 28, 0.65)',
          borderColor: isDragActive ? '#E8622A' : isDragReject ? '#ef4444' : 'rgba(255,255,255,0.1)',
        }}
      >
        <input {...getInputProps()} />

        <motion.div
          animate={isDragActive ? { y: [0, -10, 0] } : {}}
          transition={{ duration: 0.6, repeat: isDragActive ? Infinity : 0 }}
        >
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/[0.12] sm:mb-6 sm:h-20 sm:w-20">
            <Upload className="h-8 w-8 text-[#F0845A] sm:h-10 sm:w-10" aria-hidden="true" />
          </div>
        </motion.div>

        <h3 className="mb-2 text-lg font-semibold text-text-primary sm:text-xl">
          {isDragActive ? 'Drop files here' : 'Drop files here or click to browse'}
        </h3>
        <p className="mb-6 text-sm text-text-muted">
          PDF, MP3, WAV, M4A, OGG, FLAC, MP4, MOV, WEBM, MKV
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 rounded-xl bg-red-500/[0.08] px-3 py-2 sm:px-4">
            <FileText className="w-5 h-5 text-red-400" />
            <span className="text-xs font-medium text-red-400">PDF</span>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-blue-500/[0.08] px-3 py-2 sm:px-4">
            <Music className="w-5 h-5 text-blue-400" />
            <span className="text-xs font-medium text-blue-400">Audio</span>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-green-500/[0.08] px-3 py-2 sm:px-4">
            <Video className="w-5 h-5 text-green-400" />
            <span className="text-xs font-medium text-green-400">Video</span>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
