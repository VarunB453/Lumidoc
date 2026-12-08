import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import ChatInput from '@/components/chat/ChatInput'

describe('ChatInput', () => {
  it('provides an accessible name for the message field', () => {
    render(<ChatInput onSend={vi.fn()} />)

    expect(screen.getByRole('textbox', { name: 'Message input' })).toBeInTheDocument()
  })
})
