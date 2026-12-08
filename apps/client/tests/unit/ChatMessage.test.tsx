import { describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import ChatMessage from '@/components/chat/ChatMessage/ChatMessage'
import type { Message } from '@/types'

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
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

    const thumbsUp = screen.getByRole('button', { name: 'Thumbs up' })
    const thumbsDown = screen.getByRole('button', { name: 'Thumbs down' })

    await act(async () => {
      await userEvent.click(thumbsUp)
    })
    expect(thumbsUp).toHaveAttribute('aria-pressed', 'true')

    await act(async () => {
      await userEvent.click(thumbsDown)
    })
    expect(thumbsUp).toHaveAttribute('aria-pressed', 'false')
    expect(thumbsDown).toHaveAttribute('aria-pressed', 'true')

    await act(async () => {
      await userEvent.click(thumbsDown)
    })
    expect(thumbsDown).toHaveAttribute('aria-pressed', 'false')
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
})
