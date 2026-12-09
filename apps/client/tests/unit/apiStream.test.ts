import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { chatApi } from '@/lib/api/endpoints'
import { api, tokenStore } from '@/lib/api/client'

type EventListener = (event: Event) => void

class MockEventSource {
  static CONNECTING = 0
  static CLOSED = 2
  static instances: MockEventSource[] = []

  readyState = MockEventSource.CONNECTING
  listeners = new Map<string, EventListener>()

  constructor(readonly url: string) {
    MockEventSource.instances.push(this)
  }

  addEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject,
  ): void {
    this.listeners.set(
      type,
      typeof callback === 'function'
        ? callback
        : (event) => callback.handleEvent(event),
    )
  }

  close(): void {
    this.readyState = MockEventSource.CLOSED
  }

  emit(type: string, data?: string): void {
    this.listeners.get(type)?.({ data } as MessageEvent as Event)
  }
}

vi.mock('@/lib/api/client', () => ({
  API_BASE_URL: '/api/v1',
  API_ORIGIN: '',
  api: { post: vi.fn() },
  tokenStore: {
    getAccess: vi.fn(),
    getRefresh: vi.fn(),
    set: vi.fn(),
  },
}))

vi.mock('@/lib/api/interceptors', () => ({
  buildAssetUrl: (url: string) => url,
}))

function makeToken(expirationSeconds: number): string {
  return `header.${btoa(JSON.stringify({ exp: expirationSeconds }))}.signature`
}

describe('chat stream protocol', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource)
    vi.mocked(tokenStore.getAccess).mockReturnValue(
      makeToken(Math.floor(Date.now() / 1000) + 3600),
    )
    vi.mocked(tokenStore.getRefresh).mockReturnValue('refresh-token')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('rejects malformed done events instead of returning empty fields', async () => {
    const onDone = vi.fn()
    const onError = vi.fn()

    chatApi.streamMessage('conversation-1', 'question', { onDone, onError })
    await vi.waitFor(() => expect(MockEventSource.instances).toHaveLength(1))
    MockEventSource.instances[0].emit(
      'done',
      JSON.stringify({ timestamp_refs: [], content: '' }),
    )

    expect(onDone).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith(
      'Received an invalid chat response. Please try again.',
    )
  })

  it('reports expired authentication separately from connection failures', async () => {
    const onError = vi.fn()
    vi.mocked(tokenStore.getAccess).mockReturnValue(
      makeToken(Math.floor(Date.now() / 1000) - 60),
    )
    vi.mocked(tokenStore.getRefresh).mockReturnValue(null)

    chatApi.streamMessage('conversation-1', 'question', { onError })
    await vi.waitFor(() =>
      expect(onError).toHaveBeenCalledWith(
        'Your session has expired. Please sign in again.',
      ),
    )

    expect(MockEventSource.instances).toHaveLength(0)
  })
})
