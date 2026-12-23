import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type AiImport, type ChapterOption, type EnChapterSummary, type SchoolClass } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({
  createQuizFromAiImport: vi.fn(), publishAndAssign: vi.fn(), getAiGradingSettings: vi.fn(), getEarlierQuestions: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { Review } from '@/components/aiImport/ImportReview'

const grila = () => ({
  page: 1, section: 'SUBIECTUL I', type: 'SINGLE_CHOICE', statement: 'Cât face $2+3$?', options: ['4', '5'],
  points: 5, hasFigure: false, warnings: [],
})
// An open problem has no answer to mark: homework can be given straight away.
const problem = () => ({
  page: 1, section: 'SUBIECTUL al III-lea', type: 'OPEN', statement: 'Calculează aria.', options: [],
  points: 10, hasFigure: false, warnings: [],
})
const ai = (over: Partial<AiImport> = {}): AiImport => ({
  id: 9, status: 'DONE', pageCount: 1, pagesAvailable: false, itemCount: 1, error: null, schoolClassId: null,
  chapterId: null, quizId: null, createdAt: '2026-10-12T08:00:00Z', finishedAt: '2026-10-12T08:00:20Z',
  items: [grila()] as AiImport['items'], ...over,
})
const classes = [{ id: 8, name: '8A' }, { id: 7, name: '7B' }] as SchoolClass[]
const chapters = [
  { id: 1, title: 'Fracții', schoolClassId: 8, schoolClassName: '8A' },
  { id: 2, title: 'Ecuații', schoolClassId: 7, schoolClassName: '7B' },
] as ChapterOption[]
const enChapters = [{ id: 51, code: 'A1' }, { id: 52, code: 'A2' }] as EnChapterSummary[]

function Where() {
  const location = useLocation()
  return <p data-testid="where">{location.pathname}</p>
}

function renderReview(data: AiImport) {
  const onDiscard = vi.fn()
  renderWithQuery(
    <MemoryRouter initialEntries={['/review']}>
      <Routes>
        <Route path="/review" element={<Review ai={data} classes={classes} chapters={chapters} enChapters={enChapters} onDiscard={onDiscard} />} />
        <Route path="/admin/quizzes/:id" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
  return onDiscard
}

describe('Review (AI import)', () => {
  beforeEach(() => {
    localStorage.clear()
    api.getAiGradingSettings.mockResolvedValue({ enabled: false })
    api.getEarlierQuestions.mockResolvedValue({ timed: false, questions: [] })
  })
  afterEach(() => vi.resetAllMocks())

  it('titles the test with the day the pages were photographed', () => {
    renderReview(ai())
    expect(screen.getByLabelText('Titlul testului')).toHaveValue('Test din manual — 12 octombrie 2026')
  })

  it('homework needs the test\'s class first', () => {
    renderReview(ai())
    expect(screen.getByRole('checkbox', { name: /Dă-l și ca temă/ })).toBeDisabled()
    expect(screen.getByText('Alege clasa testului (sus) ca să-l poți da direct ca temă.')).toBeInTheDocument()
  })

  it('with a class, a grilă without its answer still keeps the homework away, and says how many', async () => {
    renderReview(ai({ schoolClassId: 8 }))
    expect(screen.getByRole('checkbox', { name: 'Dă-l și ca temă clasei 8A' })).toBeDisabled()
    expect(screen.getByText(/1 grilă fără răspuns/)).toBeInTheDocument()
  })

  it('the chapter list follows the class chosen', async () => {
    renderReview(ai())
    const chapter = screen.getByLabelText('Capitolul')
    expect(chapter.querySelectorAll('option')).toHaveLength(3)
    await userEvent.selectOptions(screen.getByLabelText('Clasa'), '7')
    expect([...chapter.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Fără capitol', '7B · Ecuații'])
  })

  it('an empty title cannot make a test', async () => {
    renderReview(ai())
    await userEvent.clear(screen.getByLabelText('Titlul testului'))
    expect(screen.getByRole('button', { name: /Creează testul/ })).toBeDisabled()
  })

  it('a refused test shows why and stays on the review', async () => {
    api.createQuizFromAiImport.mockRejectedValue(new ApiError(400, ''))
    renderReview(ai())
    await userEvent.click(screen.getByRole('button', { name: 'Creează testul (1 întrebare)' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByTestId('where')).toBeNull()
    expect(screen.getByRole('button', { name: /Creează testul/ })).toBeEnabled()
  })

  it('a made test opens in its editor', async () => {
    api.createQuizFromAiImport.mockResolvedValue(44)
    renderReview(ai())
    await userEvent.click(screen.getByRole('button', { name: /Creează testul/ }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin/quizzes/44'))
    expect(api.createQuizFromAiImport).toHaveBeenCalledWith(9, expect.objectContaining({ title: 'Test din manual — 12 octombrie 2026', schoolClassId: null }))
    expect(api.publishAndAssign).not.toHaveBeenCalled()
  })

  it('a homework deadline in the past is refused before anything is made', async () => {
    renderReview(ai({ schoolClassId: 8, items: [problem()] as AiImport['items'] }))
    const assign = screen.getByRole('checkbox', { name: 'Dă-l și ca temă clasei 8A' })
    expect(assign).toBeEnabled()
    await userEvent.click(assign)
    const due = screen.getByLabelText('Termen')
    await userEvent.clear(due)
    await userEvent.type(due, '2020-01-01T10:00')
    await userEvent.click(screen.getByRole('button', { name: /Creează și dă ca temă/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Termenul trebuie să fie în viitor.')
    expect(api.createQuizFromAiImport).not.toHaveBeenCalled()
  })

  it('offers older questions with the homework, away from the chapters the test is about', async () => {
    api.getEarlierQuestions.mockResolvedValue({ timed: false, questions: [{
      itemId: 31, statement: 'Cât face $2+3$?', image: null, chapter: 'A3 · Puteri', metAt: '2026-08-12T10:00:00Z', knew: 1, students: 4,
    }] })
    api.createQuizFromAiImport.mockResolvedValue(44)
    api.publishAndAssign.mockResolvedValue({ schoolClassName: '8A', dueAt: '2030-01-10T18:00:00Z' })
    const items = [{ ...problem(), section: '', enChapter: 'A2' }, { ...problem(), section: '', enChapter: 'A2' }]
    renderReview(ai({ schoolClassId: 8, chapterId: 1, items: items as AiImport['items'] }))
    expect(api.getEarlierQuestions).not.toHaveBeenCalled() // not homework yet
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dă-l și ca temă clasei 8A' }))

    expect(await screen.findByRole('checkbox', { name: 'Adaugă la final 1 întrebare din capitole mai vechi' })).toBeChecked()
    expect(api.getEarlierQuestions).toHaveBeenCalledExactlyOnceWith({ classId: 8, quizId: null, enChapterIds: [52], chapterId: 1 })
    await userEvent.click(screen.getByRole('button', { name: /Creează și dă ca temă/ }))
    await waitFor(() => expect(api.publishAndAssign).toHaveBeenCalledWith(44,
      expect.objectContaining({ schoolClassId: 8, earlierItemIds: [31] })))
  })

  it('an EN paper keeps its own parts: no older questions', async () => {
    renderReview(ai({ schoolClassId: 8, items: [problem()] as AiImport['items'] }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dă-l și ca temă clasei 8A' }))

    expect(screen.getByLabelText('Termen')).toBeInTheDocument()
    expect(api.getEarlierQuestions).not.toHaveBeenCalled()
  })

  it('"Renunță" forgets the saved corrections and leaves', async () => {
    const onDiscard = renderReview(ai())
    await userEvent.type(screen.getByLabelText('Titlul testului'), ' (corectat)')
    expect(Object.keys(localStorage).length).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('button', { name: 'Renunță' }))
    expect(onDiscard).toHaveBeenCalled()
    expect(Object.keys(localStorage).filter((k) => k.includes('9'))).toEqual([])
  })
})
