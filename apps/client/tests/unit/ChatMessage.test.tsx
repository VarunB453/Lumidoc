import { describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import ChatMessage from '@/components/chat/ChatMessage/ChatMessage'
import { chatApi } from '@/lib/api'
import type { Message } from '@/types'

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/lib/api', () => ({
  chatApi: {
    setMessageFeedback: vi.fn(async (_convId, messageId, feedback) => ({
      message_id: messageId,
      feedback,
    })),
  },
  extractError: vi.fn(() => 'Feedback failed'),
}))

const message: Message = {
  id: 'ai-1',
  conversation_id: 'conversation-1',
  user_id: 'ai',
  role: 'assistant',
  content: 'A useful answer',
  source_chunks: [],
  timestamp_refs: [],
  created_at: '2026-12-08T12:00:00.000Z',
}

describe('ChatMessage actions', () => {
  it('copies assistant message content', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(<ChatMessage message={message} index={0} />)
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Copy message' }))
    })

    expect(writeText).toHaveBeenCalledWith('A useful answer')
  })

  it('allows mutually exclusive feedback selection', async () => {
    render(<ChatMessage message={message} index={0} />)
    vi.mocked(chatApi.setMessageFeedback).mockImplementation(
      async (_convId, messageId, feedback) => ({
        message_id: messageId,
        feedback,
      }),
    )

    const thumbsUp = screen.getByRole('button', { name: 'Thumbs up' })
    const thumbsDown = screen.getByRole('button', { name: 'Thumbs down' })

    await act(async () => {
      await userEvent.click(thumbsUp)
    })
    await waitFor(() => expect(thumbsUp).toHaveAttribute('aria-pressed', 'true'))

    await act(async () => {
      await userEvent.click(thumbsDown)
    })
    await waitFor(() => {
      expect(thumbsUp).toHaveAttribute('aria-pressed', 'false')
      expect(thumbsDown).toHaveAttribute('aria-pressed', 'true')
    })

    await act(async () => {
      await userEvent.click(thumbsDown)
    })
    await waitFor(() => expect(thumbsDown).toHaveAttribute('aria-pressed', 'false'))
    expect(chatApi.setMessageFeedback).toHaveBeenNthCalledWith(
      1,
      message.conversation_id,
      message.id,
      'up',
    )
    expect(chatApi.setMessageFeedback).toHaveBeenLastCalledWith(
      message.conversation_id,
      message.id,
      null,
    )
  })

  it('restores persisted feedback selection', () => {
    render(
      <ChatMessage
        message={{ ...message, feedback: 'down' }}
        index={0}
      />,
    )

    expect(screen.getByRole('button', { name: 'Thumbs down' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('renders a retry action for streaming errors', async () => {
    const onRetry = vi.fn()
    render(
      <ChatMessage
        message={{ ...message, pending: false, error: 'LLM response timed out' }}
        index={0}
        onRetry={onRetry}
      />,
    )

    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    })

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('shows timestamp references as non-interactive when playback is unavailable', () => {
    render(
      <ChatMessage
        message={{
          ...message,
          timestamp_refs: [
            { file_id: 'audio-1', start_time: 65, end_time: 80 },
          ],
        }}
        index={0}
      />,
    )

    expect(screen.getByText('1:05')).toBeInTheDocument()
    expect(screen.getByText('Playback is unavailable for this timestamp.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /1:05/ })).not.toBeInTheDocument()
  })

  it('keeps timestamps without a source file non-interactive', () => {
    render(
      <ChatMessage
        message={{
          ...message,
          timestamp_refs: [
            { file_id: '', start_time: 65, end_time: 80 },
          ],
        }}
        index={0}
        onTimestampClick={vi.fn()}
      />,
    )

    expect(screen.getByText('1:05')).toHaveAttribute(
      'title',
      'Source media is unavailable.',
    )
    expect(screen.queryByRole('button', { name: /1:05/ })).not.toBeInTheDocument()
  })
})
