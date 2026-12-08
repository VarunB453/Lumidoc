import { describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import TranslatePanel from '@/components/chat/TranslatePanel'

const { translate } = vi.hoisted(() => ({ translate: vi.fn() }))

vi.mock('@/lib/api', () => ({
  miscApi: { translate },
  extractError: (error: unknown) =>
    error instanceof Error ? error.message : 'Something went wrong',
}))

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

import toast from 'react-hot-toast'

describe('TranslatePanel', () => {
  it('reports clipboard failures to the user', async () => {
    translate.mockResolvedValue({ translated_text: 'Hola' })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('Clipboard denied')) },
    })

    render(<TranslatePanel onClose={vi.fn()} onUseInChat={vi.fn()} />)
    await act(async () => {
      await userEvent.type(screen.getByPlaceholderText('Type or paste text to translate…'), 'Hello')
      await userEvent.click(screen.getByRole('button', { name: 'Translate' }))
    })
    await screen.findByText('Hola')
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Copy' }))
    })

    expect(toast.error).toHaveBeenCalledWith('Unable to copy translation')
  })
})
