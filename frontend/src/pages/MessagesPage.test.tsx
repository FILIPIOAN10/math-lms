import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MessagesPage } from '@/pages/MessagesPage'
import type { ConversationSummary, ThreadMessage } from '@/lib/api'

const api = vi.hoisted(() => ({
  listConversations: vi.fn(),
  listMessageContacts: vi.fn(),
  getConversationMessages: vi.fn(),
  getConversation: vi.fn(),
  markConversationRead: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'ana@x.ro', role: 'STUDENT', fullName: 'Ana' } }) }))

const conversation: ConversationSummary = {
  id: 5, teacherId: 2, otherId: 2, studentId: 1, attemptId: null, itemId: null, subject: 'Tema', resolvedAt: null,
  lastMessageAt: '2026-12-01T10:00:00Z', otherName: 'Prof. Ion', preview: 'Salut', unreadCount: 0, resolved: false,
  questionText: null,
} as ConversationSummary
const message = (id: number, body: string): ThreadMessage => ({
  id, senderId: 2, senderName: 'Prof. Ion', body, images: [], createdAt: '2026-12-01T10:00:00Z', deletedAt: null,
  readByOther: false, mine: false,
})

function poll() {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

describe('MessagesPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    Element.prototype.scrollIntoView = vi.fn()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    api.listConversations.mockResolvedValue([conversation])
    api.listMessageContacts.mockResolvedValue([])
    api.getConversation.mockResolvedValue(conversation)
    api.markConversationRead.mockResolvedValue(undefined)
  })

  it('marks the conversation read only when a new message arrived, not on every poll', async () => {
    api.getConversationMessages
      .mockResolvedValueOnce([message(1, 'Primul mesaj')])
      .mockResolvedValueOnce([message(1, 'Primul mesaj')])
      .mockResolvedValue([message(1, 'Primul mesaj'), message(2, 'Ai terminat?')])
    render(
      <MemoryRouter initialEntries={['/mesaje/5']}>
        <Routes><Route path="/mesaje/:id" element={<MessagesPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Primul mesaj')).toBeInTheDocument()
    await waitFor(() => expect(api.markConversationRead).toHaveBeenCalledTimes(1))

    poll() // nothing new
    await waitFor(() => expect(api.getConversationMessages).toHaveBeenCalledTimes(2))
    await new Promise((r) => setTimeout(r, 0))
    expect(api.markConversationRead).toHaveBeenCalledTimes(1)

    poll() // a new message
    expect(await screen.findByText('Ai terminat?')).toBeInTheDocument()
    await waitFor(() => expect(api.markConversationRead).toHaveBeenCalledTimes(2))
  })
})
