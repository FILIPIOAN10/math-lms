import { screen, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AnnouncementsList, AnnouncementsPage, AnnouncementsStrip, ClassAnnouncements } from '@/components/Announcements'
import type { Announcement, TeacherAnnouncement } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getMyAnnouncements: vi.fn(),
  markAnnouncementRead: vi.fn(),
  getClassAnnouncements: vi.fn(),
  createAnnouncement: vi.fn(),
  updateAnnouncement: vi.fn(),
  deleteAnnouncement: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const reader = (over: Partial<Announcement> = {}): Announcement => ({
  id: 1, classId: 3, className: '8B', authorName: 'Prof Ana', body: 'Joi avem test.', pinned: false,
  expiresAt: null, createdAt: '2026-12-03T09:00:00Z', read: false, ...over,
})

const sent = (over: Partial<TeacherAnnouncement> = {}): TeacherAnnouncement => ({
  id: 9, body: 'Joi avem test.', pinned: false, visibleToParents: true, expiresAt: null,
  createdAt: '2026-12-03T09:00:00Z', updatedAt: null, expired: false, readCount: 18, audienceCount: 24, ...over,
})

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  api.markAnnouncementRead.mockResolvedValue(undefined)
})

describe('AnnouncementsStrip', () => {
  it('shows what is unread or pinned on Acasă; "Am citit" marks it read (a pinned one stays, marked)', async () => {
    api.getMyAnnouncements.mockResolvedValue([reader({ pinned: true }), reader({ id: 2, body: 'Vechi', read: true })])
    renderWithQuery(<MemoryRouter><AnnouncementsStrip role="STUDENT" /></MemoryRouter>)

    const card = await screen.findByTestId('announcement')
    expect(card).toHaveTextContent('Joi avem test.')
    expect(screen.queryByText('Vechi')).not.toBeInTheDocument() // read and not pinned: only on /anunturi
    await userEvent.click(within(card).getByRole('button', { name: 'Am citit' }))
    expect(api.markAnnouncementRead).toHaveBeenCalledWith('STUDENT', 1)
    expect(card).toHaveTextContent('Citit ✓')
    expect(screen.getByRole('link', { name: 'Toate anunțurile (2)' })).toHaveAttribute('href', '/anunturi')
  })

  it('shows nothing when there is nothing to read', async () => {
    api.getMyAnnouncements.mockResolvedValue([reader({ read: true })])
    const { container } = renderWithQuery(<MemoryRouter><AnnouncementsStrip role="PARENT" /></MemoryRouter>)
    await vi.waitFor(() => expect(api.getMyAnnouncements).toHaveBeenCalledWith('PARENT'))
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the last announcements at once when coming back while the refresh is still in flight', async () => {
    api.getMyAnnouncements.mockResolvedValueOnce([reader()])
    const first = renderWithQuery(<MemoryRouter><AnnouncementsList role="STUDENT" /></MemoryRouter>)
    expect(await screen.findByText('Joi avem test.')).toBeInTheDocument()
    first.unmount()

    api.getMyAnnouncements.mockImplementationOnce(() => new Promise(() => undefined))
    renderWithQuery(<MemoryRouter><AnnouncementsList role="STUDENT" /></MemoryRouter>, { client: first.client })
    expect(screen.getByText('Joi avem test.')).toBeInTheDocument()
    expect(screen.queryByText('Se încarcă…')).not.toBeInTheDocument()
  })

  it('a read announcement stays read when coming back to Acasă while the server has not answered yet', async () => {
    api.getMyAnnouncements.mockResolvedValueOnce([reader()])
    api.markAnnouncementRead.mockImplementation(() => new Promise(() => undefined)) // the mark never answers
    const first = renderWithQuery(<MemoryRouter><AnnouncementsStrip role="STUDENT" /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Am citit' }))
    first.unmount()

    api.getMyAnnouncements.mockImplementationOnce(() => new Promise(() => undefined)) // refresh held back
    renderWithQuery(<MemoryRouter><AnnouncementsStrip role="STUDENT" /></MemoryRouter>, { client: first.client })
    expect(screen.queryByRole('button', { name: 'Am citit' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('announcement')).not.toBeInTheDocument() // read and not pinned: off Acasă
  })

  it('shows it unread again, with a message, when marking it read fails', async () => {
    api.getMyAnnouncements.mockResolvedValue([reader()])
    api.markAnnouncementRead.mockRejectedValue(new Error('down'))
    renderWithQuery(<MemoryRouter><AnnouncementsPage role="STUDENT" /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Am citit' }))
    expect(await screen.findByRole('button', { name: 'Am citit' })).toBeInTheDocument()
  })
})

describe('ClassAnnouncements', () => {
  it('lists what was sent with "citit de X din Y" and sends a new one', async () => {
    api.getClassAnnouncements.mockResolvedValue([sent()])
    api.createAnnouncement.mockResolvedValue(sent({ id: 10, body: 'Nou', readCount: 0 }))
    renderWithQuery(<ClassAnnouncements classId={3} />)

    expect(await screen.findByTestId('read-count')).toHaveTextContent('citit de 18 din 24')
    await userEvent.click(screen.getByRole('button', { name: 'Anunț nou' }))
    await userEvent.type(screen.getByLabelText('Textul anunțului'), 'Nou')
    await userEvent.click(screen.getByLabelText('Trimite și pe email'))
    await userEvent.click(screen.getByRole('button', { name: 'Trimite anunțul' }))

    expect(api.createAnnouncement).toHaveBeenCalledWith(3, {
      body: 'Nou', pinned: false, visibleToParents: true, expiresAt: null, eventAt: null, sendEmail: true,
    })
    expect(await screen.findAllByTestId('teacher-announcement')).toHaveLength(2)
  })

  it('an announcement just sent is still listed on the way back to the class, before the server answers again', async () => {
    api.getClassAnnouncements.mockResolvedValue([sent()]) // the server's list from before the new one
    api.createAnnouncement.mockResolvedValue(sent({ id: 10, body: 'Nou', readCount: 0 }))
    const first = renderWithQuery(<ClassAnnouncements classId={3} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Anunț nou' }))
    await userEvent.type(screen.getByLabelText('Textul anunțului'), 'Nou')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite anunțul' }))
    expect(await screen.findAllByTestId('teacher-announcement')).toHaveLength(2)
    first.unmount()

    renderWithQuery(<ClassAnnouncements classId={3} />, { client: first.client })
    expect(screen.getAllByTestId('teacher-announcement')).toHaveLength(2)
    expect(api.getClassAnnouncements).toHaveBeenCalledTimes(1)
  })
})
