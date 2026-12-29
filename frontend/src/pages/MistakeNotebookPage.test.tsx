import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MistakeNotebookPage } from '@/pages/MistakeNotebookPage'
import { type MistakeEntry, type MistakeNotebook } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getMistakeNotebook: vi.fn(),
  retryMistake: vi.fn(),
  answerMistake: vi.fn(),
  saveMistakeNote: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const entry = (over: Partial<MistakeEntry> = {}): MistakeEntry => ({
  id: 1, itemId: 10, source: 'TEST', quizTitle: 'Simulare', type: 'SINGLE_CHOICE', statement: 'Cât face 2+2?', image: null,
  points: 5,
  options: [
    { id: 100, position: 0, text: '3', correct: false },
    { id: 101, position: 1, text: '4', correct: true },
  ],
  selectedOptionId: 100, numericAnswer: null, attemptId: 7, photoIds: [], awardedPoints: 0, keyHidden: false,
  solution: '2+2=4', correctNumeric: null, parts: [], teacherComment: 'Atenție la adunare', mistakeNote: null,
  studentNote: null, chapter: { id: 3, code: 'A3', title: 'Fracții', ready: true, revisionTopic: null },
  learned: false, correctStreak: 0, firstWrongAt: '2026-12-01T10:00:00Z', lastWrongAt: '2026-12-01T10:00:00Z',
  ...over,
})

const notebook = (entries: MistakeEntry[]): MistakeNotebook => ({
  open: entries.length, learned: 0,
  chapters: [{ chapterId: 3, code: 'A3', title: 'Fracții', open: entries.length, learned: 0, entries }],
})

function BackButton() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(-1)}>Înapoi</button>
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/caiet-greseli']}>
      <Routes>
        <Route path="/caiet-greseli" element={<MistakeNotebookPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MistakeNotebookPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('groups the mistakes by EN chapter, with the answer, the solution and the teacher comment', async () => {
    api.getMistakeNotebook.mockResolvedValue(notebook([entry()]))
    renderPage()

    expect(await screen.findByRole('heading', { name: 'A3 Fracții · 1 de lucrat' })).toBeInTheDocument()
    expect(screen.getByText('răspunsul tău')).toBeInTheDocument()
    expect(screen.getByTestId('mistake-solution')).toHaveTextContent('2+2=4')
    expect(screen.getByText('Atenție la adunare')).toBeInTheDocument()
    expect(api.getMistakeNotebook).toHaveBeenCalledWith('open')
  })

  it('shows the first mistakes of a long notebook, more when asked, and as many again after Back', async () => {
    api.getMistakeNotebook.mockResolvedValue({
      open: 20, learned: 0,
      chapters: ['A1', 'A2'].map((code, c) => ({
        chapterId: c + 1, code, title: 'Capitol', open: 10, learned: 0,
        entries: Array.from({ length: 10 }, (_, i) => entry({ id: c * 10 + i, statement: `Greșeala ${c * 10 + i}` })),
      })),
    })
    render(
      <MemoryRouter initialEntries={['/caiet-greseli']}>
        <Routes>
          <Route path="/caiet-greseli" element={<><MistakeNotebookPage /><Link to="/alta">Altă pagină</Link></>} />
          <Route path="/alta" element={<BackButton />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findAllByTestId('mistake-card')).toHaveLength(5)
    expect(screen.queryByRole('heading', { name: /A2/ })).not.toBeInTheDocument() // none of its mistakes is shown yet

    await userEvent.click(screen.getByRole('button', { name: 'Arată încă (mai sunt 15)' }))
    expect(screen.getAllByTestId('mistake-card')).toHaveLength(15)
    expect(screen.getByRole('heading', { name: 'A2 Capitol · 10 de lucrat' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: 'Altă pagină' }))
    await userEvent.click(screen.getByRole('button', { name: 'Înapoi' }))
    expect(await screen.findAllByTestId('mistake-card')).toHaveLength(15)

    await userEvent.selectOptions(screen.getByLabelText('Sursa'), 'TEST') // another list: from its top
    expect(screen.getAllByTestId('mistake-card')).toHaveLength(5)
  })

  it('a slow answer for the tab just left never replaces the tab now open', async () => {
    let finishOpen: (n: MistakeNotebook) => void = () => {}
    api.getMistakeNotebook
      .mockReturnValueOnce(new Promise((resolve) => { finishOpen = resolve }))
      .mockResolvedValueOnce(notebook([entry({ id: 2, statement: 'Învățată deja' })]))
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Învățate' }))
    expect(await screen.findByText('Învățată deja')).toBeInTheDocument()
    finishOpen(notebook([entry({ statement: 'Din tabul vechi' })]))
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByText('Din tabul vechi')).not.toBeInTheDocument()
    expect(screen.getByText('Învățată deja')).toBeInTheDocument()
  })

  it('hides the solution and the retry while the test has a retake left', async () => {
    api.getMistakeNotebook.mockResolvedValue(notebook([entry({ keyHidden: true, solution: null })]))
    renderPage()

    expect(await screen.findByTestId('key-hidden')).toHaveTextContent('Rezolvarea apare după ultima încercare')
    expect(screen.queryByTestId('mistake-retry')).not.toBeInTheDocument()
  })

  it('retries a grilă and says how far it is from learned', async () => {
    const user = userEvent.setup()
    api.getMistakeNotebook.mockResolvedValue(notebook([entry()]))
    api.retryMistake.mockResolvedValue({
      id: 1, itemId: 10, type: 'SINGLE_CHOICE', statement: 'Cât face 2+2?', image: null, solution: null, parts: [],
      options: [{ id: 100, position: 0, text: '3', correct: null }, { id: 101, position: 1, text: '4', correct: null }],
    })
    api.answerMistake.mockResolvedValue({
      correct: true, correctOptionId: 101, correctNumeric: null, solution: '2+2=4', learned: false, correctStreak: 1,
    })
    renderPage()

    await user.click(await screen.findByTestId('mistake-retry'))
    const panel = await screen.findByTestId('retry-panel')
    await user.click(panel.querySelectorAll('[role="radio"]')[1] as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Verifică' }))

    expect(api.answerMistake).toHaveBeenCalledWith(1, { optionId: 101 })
    expect(await screen.findByTestId('retry-result')).toHaveTextContent('1 din 2')
  })

  it('says so when nothing is left to work on', async () => {
    api.getMistakeNotebook.mockResolvedValue({ open: 0, learned: 0, chapters: [] })
    renderPage()
    expect(await screen.findByTestId('mistakes-empty')).toBeInTheDocument()
  })

  it('shows the last notebook at once when coming back while the refresh is still in flight', async () => {
    api.getMistakeNotebook.mockResolvedValueOnce(notebook([entry()]))
    const first = renderPage()
    expect(await screen.findByText('Atenție la adunare')).toBeInTheDocument()
    first.unmount()

    api.getMistakeNotebook.mockImplementationOnce(() => new Promise(() => undefined))
    renderPage()
    expect(screen.getByText('Atenție la adunare')).toBeInTheDocument()
    expect(screen.queryByTestId('skeleton-card')).not.toBeInTheDocument()
  })
})
