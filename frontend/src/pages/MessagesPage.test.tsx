import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MessagesPage } from '@/pages/MessagesPage'
import type { ConversationSummary, ThreadMessage } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  listConversations: vi.fn(),
  listMessageContacts: vi.fn(),
  getConversationMessages: vi.fn(),
  getConversation: vi.fn(),
  markConversationRead: vi.fn(),
  deleteConversation: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
const who = vi.hoisted(() => ({ role: 'STUDENT' }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'ana@x.ro', role: who.role, fullName: 'Ana' } }) }))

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
    who.role = 'STUDENT'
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

  it('keeps the open question on a paper in the list, named by its question, before anyone wrote in it', async () => {
    const onPaper = { ...conversation, id: 9, attemptId: 30, itemId: 40, subject: null, preview: null, questionText: 'Calculează aria triunghiului.' }
    api.getConversation.mockResolvedValue(onPaper)
    api.getConversationMessages.mockResolvedValue([])
    render(
      <MemoryRouter initialEntries={['/mesaje/9']}>
        <Routes><Route path="/mesaje/:id" element={<MessagesPage />} /></Routes>
      </MemoryRouter>,
    )
    const open = await screen.findByRole('button', { current: 'page' })
    expect(open).toHaveTextContent('Prof. Ion')
    expect(open).toHaveTextContent('Despre lucrare: Calculează aria triunghiului.')
    expect(screen.getAllByRole('button', { name: /Prof\. Ion/ })).toHaveLength(2)
  })

  it('opens an attached picture large when it is clicked', async () => {
    api.getConversationMessages.mockResolvedValue([{ ...message(1, 'bine tu?'), images: ['a.png', 'b.png'] }])
    render(
      <MemoryRouter initialEntries={['/mesaje/5']}>
        <Routes><Route path="/mesaje/:id" element={<MessagesPage />} /></Routes>
      </MemoryRouter>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Deschide imaginea 2 atașată la mesaj' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Imaginea 2 din 2')
  })

  it('shows the last conversation list at once when coming back while the refresh is still in flight', async () => {
    const at = () => render(
      <MemoryRouter initialEntries={['/mesaje']}>
        <Routes><Route path="/mesaje" element={<MessagesPage />} /></Routes>
      </MemoryRouter>,
    )
    const first = at()
    expect(await screen.findByText('Prof. Ion')).toBeInTheDocument()
    first.unmount()

    api.listConversations.mockImplementationOnce(() => new Promise(() => undefined))
    at()
    expect(screen.getByText('Prof. Ion')).toBeInTheDocument()
    expect(screen.queryByTestId('skeleton-row')).not.toBeInTheDocument()
  })

  it('lets a teacher tick conversations and delete them, after one question', async () => {
    who.role = 'TEACHER'
    const other = { ...conversation, id: 6, otherName: 'Maria Pop', preview: 'Mulțumesc' }
    api.listConversations.mockResolvedValueOnce([conversation, other]).mockResolvedValue([])
    api.deleteConversation.mockResolvedValue(undefined)
    render(
      <MemoryRouter initialEntries={['/mesaje']}>
        <Routes><Route path="/mesaje" element={<MessagesPage />} /></Routes>
      </MemoryRouter>,
    )
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Selectează conversația cu Maria Pop' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ștergi 2 conversații?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Șterge' }))
    await waitFor(() => expect(api.deleteConversation).toHaveBeenCalledTimes(2))
    expect(api.deleteConversation).toHaveBeenCalledWith(5)
    expect(api.deleteConversation).toHaveBeenCalledWith(6)
    await waitFor(() => expect(screen.queryByText('Maria Pop')).not.toBeInTheDocument())
  })

  it('shows no delete checkboxes to a student', async () => {
    render(
      <MemoryRouter initialEntries={['/mesaje']}>
        <Routes><Route path="/mesaje" element={<MessagesPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Prof. Ion')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
})
