import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import FilePickerPanel from '@/components/chat/FilePickerPanel'

vi.mock('@/store', () => ({
  useStore: () => ({
    files: [
      {
        id: 'processing-file',
        user_id: 'user-1',
        filename: 'report.pdf',
        original_name: 'report.pdf',
        file_type: 'pdf',
        s3_key: 'report.pdf',
        size_bytes: 1024,
        status: 'processing',
        created_at: '2026-12-08T12:00:00.000Z',
      },
      {
        id: 'failed-file',
        user_id: 'user-1',
        filename: 'notes.pdf',
        original_name: 'notes.pdf',
        file_type: 'pdf',
        s3_key: 'notes.pdf',
        size_bytes: 2048,
        status: 'failed',
        error_message: 'Could not extract text',
        created_at: '2026-12-08T12:00:00.000Z',
      },
    ],
    loadFiles: vi.fn().mockResolvedValue(undefined),
  }),
}))

describe('FilePickerPanel', () => {
  it('shows processing and failed files instead of an empty-library state', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <FilePickerPanel
          selectedIds={[]}
          onToggle={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Status: processing')).toBeInTheDocument()
    expect(screen.getByText('Processing failed — Could not extract text')).toBeInTheDocument()
    expect(screen.queryByText("You haven't uploaded any files yet.")).not.toBeInTheDocument()
  })
})
