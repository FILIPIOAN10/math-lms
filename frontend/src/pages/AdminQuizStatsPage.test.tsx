import { screen, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminQuizStatsPage } from '@/pages/AdminQuizStatsPage'
import type { QuizStatsDto } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getQuizStats: vi.fn(), correctAnswerKey: vi.fn(), correctAnswerNumber: vi.fn(), getQuizStudents: vi.fn(),
  listMisconceptions: vi.fn(), getQuizMisconceptionTags: vi.fn(), tagOption: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const stats = (over: Partial<QuizStatsDto> = {}): QuizStatsDto => ({
  quizId: 3, title: 'Ecuații', gradedAttempts: 4, maxScore: 25, averageScore: 20, averagePercent: 80,
  distribution: [
    { label: 'sub 5', count: 0 }, { label: '5 – 6,99', count: 1 }, { label: '7 – 8,99', count: 2 }, { label: '9 – 10', count: 1 },
  ],
  items: [{ itemId: 1, position: 0, type: 'OPEN', statement: 'Rezolvă.', points: 10, correctRate: null, averagePoints: 7.5, options: [], suspect: null, numericAnswer: null, numbers: [], parts: [] }],
  ...over,
})

const grila = (suspect: QuizStatsDto['items'][number]['suspect'] = null): QuizStatsDto['items'][number] => ({
  itemId: 2, position: 0, type: 'SINGLE_CHOICE', statement: 'Cât face 1/2 + 1/4?', points: 5, correctRate: 0.25, averagePoints: 1.3,
  suspect, numericAnswer: null, numbers: [], parts: [],
  options: [
    { id: 20, letter: 'a', text: '2/6', correct: true, chosen: 1, mistake: null },
    { id: 21, letter: 'b', text: '3/4', correct: false, chosen: 2, mistake: null },
  ],
})

/** A problem whose b) went badly. */
const problem = (): QuizStatsDto['items'][number] => ({
  itemId: 5, position: 1, type: 'OPEN', statement: 'Un triunghi.', points: 5, correctRate: null, averagePoints: 2.7,
  options: [], suspect: null, numericAnswer: null, numbers: [],
  parts: [
    { partId: 11, label: 'a', statement: 'Arată că x = 25.', points: 2, averagePoints: 1.8, full: 3, none: 0 },
    { partId: 12, label: 'b', statement: 'Calculează aria.', points: 5, averagePoints: 0.9, full: 0, none: 3 },
  ],
})

/** Most tests read the questions; `tab` null opens the page as a teacher does, on „Pe elevi”. */
function renderPage(tab: string | null = 'intrebari') {
  return renderWithQuery(
    <MemoryRouter initialEntries={[tab ? `/admin/quizzes/3/stats?vezi=${tab}` : '/admin/quizzes/3/stats']}>
      <Routes>
        <Route path="/admin/quizzes/:quizId/stats" element={<AdminQuizStatsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('AdminQuizStatsPage', () => {
  beforeEach(() => {
    api.getQuizStats.mockReset()
    api.getQuizStats.mockResolvedValue(stats())
    api.listMisconceptions.mockReset()
    api.listMisconceptions.mockResolvedValue([])
    api.getQuizMisconceptionTags.mockReset()
    api.getQuizMisconceptionTags.mockResolvedValue([])
    api.tagOption.mockReset()
    api.tagOption.mockResolvedValue(undefined)
    api.getQuizStudents.mockReset()
    api.getQuizStudents.mockResolvedValue({
      quizId: 3, maxScore: 25, classFocus: [],
      students: [{ studentId: 8, fullName: 'Bogdan Pop', attemptId: 80, score: 10, missed: ['1'], focus: [] }],
    })
  })

  it('opens on „Pe elevi”, with each student and what to work on', async () => {
    renderPage(null)

    expect(await screen.findByRole('tab', { name: 'Pe elevi', selected: true })).toBeInTheDocument()
    expect(await screen.findByTestId('student-focus')).toHaveTextContent('Bogdan Pop')
    expect(api.getQuizStudents).toHaveBeenCalledWith(3)
    expect(screen.queryByTestId('stats-item')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Pe întrebări' }))

    expect(await screen.findByTestId('stats-item')).toBeInTheDocument()
  })

  it('switches to the questions from the warning at the top', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    api.getQuizStats.mockResolvedValue(stats({ items: [grila({ letter: 'b', chosen: 3, strong: 3 })] }))
    renderPage(null)

    await userEvent.click(within(await screen.findByTestId('stats-suspects')).getByRole('button', { name: 'întrebarea 1' }))

    expect(await screen.findByTestId('stats-suggested-fix')).toBeInTheDocument()
    expect(document.activeElement).toHaveTextContent('Întrebarea 1')
  })

  it('leads with the grade, the points under it, with Romanian decimals', async () => {
    renderPage()

    expect(await screen.findByTestId('stats-average')).toHaveTextContent('nota 8,20')
    expect(screen.getByTestId('stats-average-points')).toHaveTextContent('20 / 25 p · 80%')
  })

  it('a link to one question (flagged by students) opens it with its answers ready to change', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    api.getQuizStats.mockResolvedValue(stats({ items: [grila()] }))
    renderPage('intrebari&intrebare=2')

    expect(await screen.findByRole('button', { name: /Schimbă răspunsul corect/, expanded: true })).toBeInTheDocument()
    await vi.waitFor(() => expect(document.activeElement).toHaveTextContent('Întrebarea 1'))
  })

  it('writes a fraction of a point with a comma', async () => {
    api.getQuizStats.mockResolvedValue(stats({ averageScore: 7.25, averagePercent: 29 }))
    renderPage()

    expect(await screen.findByTestId('stats-average-points')).toHaveTextContent('7,3 / 25 p · 29%')
    expect(within(screen.getByTestId('stats-item')).getByText(/în medie/)).toHaveTextContent('în medie 7,5 / 10 p')
  })

  it('groups the distribution by grades', async () => {
    renderPage()

    expect(await screen.findByText('sub 5')).toBeInTheDocument()
    expect(screen.getByText('9 – 10')).toBeInTheDocument()
  })

  it('counts students, each once', async () => {
    renderPage()

    expect(await screen.findByTestId('stats-graded')).toHaveTextContent('4')
    expect(screen.getByText('Elevi cu notă')).toBeInTheDocument()
    expect(screen.getByText(/fiecare elev o dată/)).toBeInTheDocument()
  })

  it('shows how many students chose each option, and who left it blank', async () => {
    api.getQuizStats.mockResolvedValue(stats({ items: [grila()] }))
    renderPage()

    const rows = await screen.findAllByTestId('stats-option')
    expect(rows[0]).toHaveTextContent('1 elev')
    expect(rows[1]).toHaveTextContent('2 elevi')
    expect(screen.getByTestId('stats-blank')).toHaveTextContent('Fără răspuns: 1 elev')
    expect(screen.queryByTestId('stats-suspect')).not.toBeInTheDocument()
  })

  it('says how sure the students who chose each option were, and when the right answers were mostly guesses', async () => {
    const item = grila()
    api.getQuizStats.mockResolvedValue(stats({ items: [{
      ...item,
      options: [
        { ...item.options[0], rated: 4, sure: 1, guessed: 3 },
        { ...item.options[1], rated: 2, sure: 2, guessed: 0 },
      ],
      guessedRight: { guessed: 3, rated: 4 },
    }] }))
    renderPage()

    const notes = await screen.findAllByTestId('stats-option-confidence')
    expect(notes[0]).toHaveTextContent('3 din 4 au zis „Am ghicit”.')
    expect(notes[1]).toHaveTextContent('2 din 2 au zis „Știu sigur”: o confuzie de lămurit, nu o ghicire.')
    expect(screen.getByTestId('stats-guessed-right')).toHaveTextContent('Procentul spune prea mult: 3 din 4 elevi')
  })

  it('says nothing about how sure when nobody said', async () => {
    api.getQuizStats.mockResolvedValue(stats({ items: [grila()] })) // a timed test, or statistics from before V117
    renderPage()

    await screen.findAllByTestId('stats-option')
    expect(screen.queryByTestId('stats-option-confidence')).not.toBeInTheDocument()
    expect(screen.queryByTestId('stats-guessed-right')).not.toBeInTheDocument()
  })

  it('warns about a marked answer the strongest students disagree with', async () => {
    api.getQuizStats.mockResolvedValue(stats({ items: [grila({ letter: 'b', chosen: 3, strong: 3 })] }))
    renderPage()

    expect(await screen.findByTestId('stats-suspects')).toHaveTextContent('De verificat întrebarea 1')
    expect(screen.getByTestId('stats-suspect')).toHaveTextContent('3 din 3 elevi buni au ales varianta b)')
  })

  it('takes the teacher from the warning to the question, where the suggested fix is the main button', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    api.getQuizStats.mockResolvedValue(stats({ items: [grila({ letter: 'b', chosen: 3, strong: 3 })] }))
    renderPage()

    await userEvent.click(within(await screen.findByTestId('stats-suspects')).getByRole('button', { name: 'întrebarea 1' }))

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    expect(document.activeElement).toHaveTextContent('Întrebarea 1')
    const fix = screen.getByTestId('stats-suggested-fix')
    expect(fix).toHaveTextContent('Asta e varianta corectă')
    expect(within(screen.getAllByTestId('stats-option')[1]).getByTestId('stats-suggested-fix')).toBe(fix)
  })

  it('does not list the answer the strongest students chose as a frequent mistake', async () => {
    const item = grila({ letter: 'b', chosen: 3, strong: 3 })
    item.options[1].chosen = 3
    api.getQuizStats.mockResolvedValue(stats({ items: [item] }))
    renderPage()

    await screen.findByTestId('stats-suspects')
    expect(screen.queryByTestId('stats-common')).not.toBeInTheDocument()
  })

  it('corrects the answer after asking, then shows the new numbers', async () => {
    api.getQuizStats.mockResolvedValueOnce(stats({ items: [grila()] }))
    api.getQuizStats.mockResolvedValueOnce(stats({ averageScore: 15 }))
    api.correctAnswerKey.mockResolvedValue({ changedGrades: 3 })
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Schimbă răspunsul corect' }))
    await userEvent.click(screen.getByRole('button', { name: 'Asta e varianta corectă' }))
    expect(screen.getByText('Schimbi răspunsul corect la întrebarea 1?')).toBeInTheDocument()
    expect(api.correctAnswerKey).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Schimbă și recalculează' }))

    expect(await screen.findByTestId('stats-notice')).toHaveTextContent('Răspunsul corect e acum b). S-au schimbat 3 note.')
    expect(api.correctAnswerKey).toHaveBeenCalledWith(2, 21)
    expect(screen.getByTestId('stats-average-points')).toHaveTextContent('15 / 25 p')
  })

  it('keeps the answer-key buttons folded on a question nobody flagged: one "Schimbă răspunsul corect" per question', async () => {
    api.getQuizStats.mockResolvedValue(stats({ items: [grila()] }))
    renderPage()

    const toggle = await screen.findByRole('button', { name: 'Schimbă răspunsul corect' })
    expect(screen.queryByRole('button', { name: 'Asta e varianta corectă' })).not.toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('button', { name: 'Asta e varianta corectă' })).toHaveLength(1) // the one wrong option
  })

  it('offers to explain a wrong option only when someone chose it, and keeps an explanation already written', async () => {
    const item = grila()
    item.options.push(
      { id: 22, letter: 'c', text: '1/8', correct: false, chosen: 0, mistake: null },
      { id: 23, letter: 'd', text: '2/8', correct: false, chosen: 0, mistake: 'Ai înmulțit.' },
    )
    api.getQuizStats.mockResolvedValue(stats({ items: [item] }))
    renderPage()

    await screen.findByTestId('stats-options')
    const [, b, c, d] = screen.getAllByTestId('stats-option')
    expect(within(b).getByRole('button', { name: 'Ce greșeală ascunde?' })).toBeInTheDocument()
    expect(within(c).queryByRole('button', { name: 'Ce greșeală ascunde?' })).not.toBeInTheDocument()
    expect(within(d).getByTestId('option-mistake')).toHaveTextContent('Ai înmulțit.')
  })

  it('lists the wrong options most students chose, with what the teacher wrote about them', async () => {
    const item = grila()
    item.options[1].mistake = 'Ai adunat numitorii.'
    api.getQuizStats.mockResolvedValue(stats({ items: [item] }))
    renderPage()

    const common = await screen.findByTestId('stats-common')
    expect(common).toHaveTextContent('Întrebarea 1, varianta b): 2 elevi')
    expect(common).toHaveTextContent('Ai adunat numitorii.')
  })

  it('says at which requirement of a problem the class lost points, the hardest of the test marked', async () => {
    api.getQuizStats.mockResolvedValue(stats({ items: [grila(), problem()] }))
    renderPage()

    const [first, second] = await screen.findAllByTestId('stats-item')
    expect(within(first).queryByTestId('stats-parts')).not.toBeInTheDocument()
    expect(within(first).queryByText('cel mai greu')).not.toBeInTheDocument() // 25%, and b) of the problem has 18%
    const [a, b] = within(second).getAllByTestId('stats-part')
    expect(a).toHaveTextContent('3 din 4 cu punctaj maxim')
    expect(within(b).getByText('cel mai greu')).toBeInTheDocument()
    expect(within(second).getAllByText('cel mai greu')).toHaveLength(1)
  })

  it('leads with the requirements where most points were lost; each opens its question', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    api.getQuizStats.mockResolvedValue(stats({ items: [grila(), problem()] }))
    renderPage()

    const lost = await screen.findByTestId('stats-lost')
    expect(within(lost).getAllByRole('listitem')).toHaveLength(1) // a) went well
    expect(lost).toHaveTextContent('Întrebarea 2, cerința b): în medie 0,9 / 5 p · 3 din 4 cu 0 puncte')

    await userEvent.click(within(lost).getByRole('button', { name: 'Întrebarea 2, cerința b)' }))

    expect(document.activeElement).toHaveTextContent('Întrebarea 2')
  })

  it('says nothing about lost points when the problems went well', async () => {
    const good = problem()
    good.parts[1] = { ...good.parts[1], averagePoints: 4.5, none: 0 }
    api.getQuizStats.mockResolvedValue(stats({ items: [good] }))
    renderPage()

    expect(await screen.findAllByTestId('stats-part')).toHaveLength(2)
    expect(screen.queryByTestId('stats-lost')).not.toBeInTheDocument()
  })

  it('shows the numbers typed for a numeric question and can correct its answer', async () => {
    api.correctAnswerNumber.mockResolvedValue({ changedGrades: 1 })
    api.getQuizStats.mockResolvedValue(stats({ items: [{
      itemId: 3, position: 0, type: 'NUMERIC', statement: 'Cât face 1/2 + 1/4?', points: 5, correctRate: 0.75, averagePoints: 3.8,
      options: [], suspect: null, numericAnswer: '3/4', parts: [],
      numbers: [
        { value: '3/4', chosen: 3, correct: true },
        { value: '1', chosen: 1, correct: false },
        { value: 'nu știu', chosen: 1, correct: false },
      ],
    }] }))
    renderPage()

    const numbers = await screen.findByTestId('stats-numbers')
    expect(numbers).toHaveTextContent('Răspuns corect: 3/4')
    expect(screen.getAllByTestId('stats-number')[0]).toHaveTextContent('3 elevi')
    expect(screen.getByText(/Răspuns numeric/)).toBeInTheDocument()

    // Only one button: "nu știu" is not a number that could be the answer.
    await userEvent.click(screen.getByRole('button', { name: 'Schimbă răspunsul corect' }))
    await userEvent.click(screen.getByRole('button', { name: 'Asta e răspunsul corect' }))
    await userEvent.click(screen.getByRole('button', { name: 'Schimbă și recalculează' }))

    expect(await screen.findByTestId('stats-notice')).toHaveTextContent('Răspunsul corect e acum 1. S-au schimbat 1 notă.')
    expect(api.correctAnswerNumber).toHaveBeenCalledWith(3, '1')
  })

  it('tags a wrong option with a typical mistake of the catalogue (V118)', async () => {
    api.getQuizStats.mockResolvedValue(stats({ items: [grila()] }))
    api.listMisconceptions.mockResolvedValue([
      { id: 4, name: 'Adună numitorii', explanation: null, chapter: null, options: 0, editable: true },
    ])
    renderPage()

    const select = await screen.findByLabelText('Greșeala tipică')
    expect(screen.getAllByTestId('misconception-tag')).toHaveLength(1) // the right answer gives no mistake away
    await userEvent.selectOptions(select, '4')

    expect(api.tagOption).toHaveBeenCalledWith(21, 4)
    expect(api.getQuizMisconceptionTags).toHaveBeenCalledWith(3)
    await vi.waitFor(() => expect(select).toHaveValue('4'))
  })

  it('says so before anyone has a grade', async () => {
    api.getQuizStats.mockResolvedValue(stats({ gradedAttempts: 0, averageScore: null, averagePercent: null }))
    renderPage()

    expect(await screen.findByTestId('stats-empty')).toBeInTheDocument()
    expect(screen.queryByTestId('stats-average')).not.toBeInTheDocument()
  })
})
