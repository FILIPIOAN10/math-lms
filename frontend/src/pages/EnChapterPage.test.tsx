import { screen } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EnChapterPage } from '@/pages/EnChapterPage'
import { ApiError, type EnChapterPage as EnChapterPageDto, type EnChapterSummary } from '@/lib/api'
import { rememberUser, saveCopy } from '@/lib/offlineStore'
import { queryKeys } from '@/lib/queryKeys'
import { axeAfterEach } from '@/test/axe'
import { fakeIndexedDb } from '@/test/fakeIndexedDb'

axeAfterEach()

const auth = vi.hoisted(() => ({ value: { user: { role: 'STUDENT' } } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))
// Its own section with its own calls, tested on its own.
vi.mock('@/components/WrittenLessonSection', () => ({ WrittenLessonSection: () => null }))
vi.mock('@/components/LessonRunPanel', () => ({ LessonRunPanel: () => null }))

const api = vi.hoisted(() => ({
  getEnChapter: vi.fn(), getEnChapterLesson: vi.fn(), listEnChapters: vi.fn(), showEnChapterLesson: vi.fn(),
  markEnLessonPageReviewed: vi.fn(), getLessonChecks: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const chapter = (over: Partial<EnChapterPageDto> = {}): EnChapterPageDto => ({
  id: 3, code: 'A3', title: 'Procente', area: 'ALGEBRA', notes: null, parentId: null, rootId: 3, bookPage: 40,
  sections: [
    { id: 31, code: 'AIS1', title: 'Procente', parentId: 3, bookPage: 40, notes: 'Un procent este o sutime dintr-un întreg.' },
    { id: 32, code: 'AIS2', title: 'Aflarea unui număr', parentId: 3, bookPage: 41, notes: null },
  ],
  photos: [{ id: 101 }, { id: 102 }],
  examples: [{ id: 7, statement: 'Cât este 20% din 50?', solution: '10', image: null }],
  revisionTopic: null,
  ...over,
})
const summary = (id: number, code: string, title: string): EnChapterSummary => ({
  id, code, title, area: 'ALGEBRA', position: id, parentId: null, bookPage: null, photoCount: 1, exampleCount: 0,
})

function renderPage(url = '/capitole/3') {
  renderWithQuery(
    <MemoryRouter initialEntries={[url]}>
      <Routes><Route path="/capitole/:id" element={<EnChapterPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('EnChapterPage', () => {
  afterEach(() => vi.unstubAllGlobals())
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.getEnChapterLesson.mockRejectedValue(new ApiError(404, 'no lesson'))
    api.getLessonChecks.mockResolvedValue([])
    api.listEnChapters.mockResolvedValue([summary(2, 'A2', 'Fracții'), summary(3, 'A3', 'Procente'), summary(4, 'A4', 'Ecuații')])
  })

  it('shows the written theory, the worked examples and the way on to the next chapter', async () => {
    api.getEnChapter.mockResolvedValue(chapter())
    renderPage()

    expect(await screen.findByRole('heading', { name: 'A3 · Procente', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '1. Procente' })).toBeInTheDocument()
    expect(screen.getByText('Cât este 20% din 50?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Arată rezolvarea' }))
    expect(screen.getByText('10')).toBeInTheDocument()

    expect(screen.getByTestId('chapter-practice')).toHaveAttribute('href', '/capitole/3/exersare')
    expect(await screen.findByRole('link', { name: /Capitolul următor: A4 · Ecuații/ })).toHaveAttribute('href', '/capitole/4')
    expect(screen.getByRole('link', { name: /Capitolul anterior: A2 · Fracții/ })).toHaveAttribute('href', '/capitole/2')
  })

  it('without internet shows the kept text, without the photos and the practice', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb().factory)
    rememberUser({ email: 'ana@x.ro', fullName: 'Ana', role: 'STUDENT', status: 'ACTIVE' })
    await saveCopy(JSON.stringify(queryKeys.chapters.enPage(3)), chapter())
    api.getEnChapter.mockRejectedValue(new TypeError('Failed to fetch'))
    renderPage()

    expect(await screen.findByTestId('offline-strip')).toHaveTextContent('Ești offline, vezi varianta din')
    expect(screen.getByText('Un procent este o sutime dintr-un întreg.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Arată rezolvarea' })) // reading still works
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exersează capitolul' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /paginile cărții/ })).toBeDisabled()
  })

  it('keeps the pages of the book behind "Vezi mai mult"', async () => {
    api.getEnChapter.mockResolvedValue(chapter())
    renderPage()
    const more = await screen.findByRole('button', { name: 'Vezi mai mult: paginile cărții (2)' })
    expect(screen.queryByAltText('Materia, pagina 40')).not.toBeInTheDocument()
    await userEvent.click(more)
    expect(screen.getByAltText('Materia, pagina 40')).toBeInTheDocument()
  })

  it('has figures to move only on the chapters they belong to', async () => {
    api.getEnChapter.mockResolvedValue(chapter({ code: 'G4', title: 'Triunghiul dreptunghic', area: 'GEOMETRY' }))
    renderPage()
    expect(await screen.findByRole('group', { name: 'Teorema lui Pitagora' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Mișcă figura' })).toBeInTheDocument()
  })

  it('has no such section on the others', async () => {
    api.getEnChapter.mockResolvedValue(chapter())
    renderPage()
    await screen.findByRole('heading', { name: 'A3 · Procente', level: 1 })
    expect(screen.queryByRole('region', { name: 'Mișcă figura' })).not.toBeInTheDocument()
  })

  it('has the chapter’s clip and its sections’, each loaded only when asked for', async () => {
    api.getEnChapter.mockResolvedValue(chapter({
      videoId: 'aaaaaaaaaaa',
      sections: [{ id: 32, code: 'AIS2', title: 'Aflarea unui număr', parentId: 3, bookPage: 41, notes: null, videoId: 'bbbbbbbbbbb' }],
    }))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Vezi lecția video' }))
    expect(screen.getByTestId('video-frame')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/aaaaaaaaaaa')
    expect(screen.getByRole('button', { name: 'Vezi explicația video' })).toBeInTheDocument()
  })

  it('a chapter with only a clip is not an empty one', async () => {
    api.getEnChapter.mockResolvedValue(chapter({ sections: [], photos: [], examples: [], videoId: 'aaaaaaaaaaa' }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Vezi lecția video' })).toBeInTheDocument()
    expect(screen.queryByText(/n-a pus încă materia/)).toBeNull()
  })

  it('says so when the teacher has not put anything in yet', async () => {
    api.getEnChapter.mockResolvedValue(chapter({ sections: [], photos: [], examples: [] }))
    renderPage()
    expect(await screen.findByText('Profesorul n-a pus încă materia pentru acest capitol.')).toBeInTheDocument()
  })

  it('shows the error when the chapter does not load', async () => {
    api.getEnChapter.mockRejectedValue(new ApiError(500, 'Capitolul nu s-a încărcat.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Capitolul nu s-a încărcat.')
  })
})
