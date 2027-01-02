import { screen, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type ReviewToday, type StudyPlan, type StudyPlanItem } from '@/lib/api'
import { StudyPlanPage } from './StudyPlanPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getMyStudyPlan: vi.fn(), setMyEnGoal: vi.fn(), getReviewToday: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const plan = (over: Partial<StudyPlan> = {}): StudyPlan => ({
  examDate: '2027-03-02',
  daysLeft: 94,
  target: 9,
  grade: 7.4,
  low: 7.1,
  high: 7.7,
  answers: 60,
  answersNeeded: 20,
  mode: 'CATCH_UP',
  behind: false,
  expectedToday: 7.6,
  weeks: [
    {
      number: 1, start: '2026-11-28', end: '2026-12-04', finalWeek: false, items: [
        { type: 'LESSON', chapterId: 3, code: 'G5', title: 'Arii', done: false, available: true },
        { type: 'PRACTICE', chapterId: 3, code: 'G5', title: 'Arii', done: false, available: true },
        { type: 'MINI_TEST', chapterId: 3, code: 'G5', title: 'Arii', done: false, available: true },
        { type: 'PRACTICE', chapterId: 5, code: 'A3', title: 'Procente', done: false, available: true },
        { type: 'MINI_TEST', chapterId: 5, code: 'A3', title: 'Procente', done: false, available: true },
      ],
    },
    {
      number: 2, start: '2026-12-05', end: '2026-12-11', finalWeek: false, items: [
        { type: 'REVIEW', chapterId: null, code: null, title: null, done: false, available: true },
      ],
    },
    {
      number: 3, start: '2026-12-12', end: '2026-12-18', finalWeek: true, items: [
        { type: 'MOCK', chapterId: null, code: null, title: null, done: false, available: true },
        { type: 'REVIEW', chapterId: null, code: null, title: null, done: false, available: true },
      ],
    },
  ],
  history: [
    { day: '2026-11-20', grade: 7.1, low: 6.6, high: 7.6 },
    { day: '2026-11-28', grade: 7.4, low: 7.1, high: 7.7 },
  ],
  pins: [{ chapterId: 5, code: 'A3', title: 'Procente' }],
  practiceQuestions: 10,
  ...over,
})

const review = (remainingToday: number, doneToday: number): ReviewToday => ({
  limit: 10, doneToday, remainingToday, streak: 2, totalCards: 30, mastered: 4, questions: [],
})

/** The first week with the given steps of G5 (chapter 3) done. */
const withDone = (...types: StudyPlanItem['type'][]) => {
  const p = plan()
  p.weeks[0].items = p.weeks[0].items.map((i) => (i.chapterId === 3 && types.includes(i.type) ? { ...i, done: true } : i))
  return p
}

function renderPage() {
  return renderWithQuery(<MemoryRouter><StudyPlanPage /></MemoryRouter>)
}

describe('StudyPlanPage', () => {
  beforeEach(() => {
    api.getMyStudyPlan.mockReset()
    api.setMyEnGoal.mockReset()
    api.getReviewToday.mockReset()
    api.getReviewToday.mockResolvedValue(review(4, 0))
  })

  it('names only the target to a student far under it: the day\'s step says more than the distance', async () => {
    api.getMyStudyPlan.mockResolvedValue({ ...plan(), grade: 1.78, target: 9.5, behind: true, expectedToday: 3.13 })
    renderPage()
    expect(await screen.findByTestId('study-plan-goal-line')).toHaveTextContent(/^Ținta 9,50 · mai ai 94 de zile$/)
    expect(screen.getByTestId('study-plan-behind')).toHaveTextContent(
      /^Ești puțin în urmă față de ritmul spre țintă\. Un capitol în plus săptămâna asta te aduce înapoi\.$/)
  })

  it('shows where the student stands, what to do today and the weeks up to the exam', async () => {
    api.getMyStudyPlan.mockResolvedValue(plan())

    renderPage()

    expect(await screen.findByTestId('study-plan-goal-line')).toHaveTextContent('Acum ~7,40 → ținta 9,00 · mai ai 94 de zile')
    const today = screen.getByTestId('study-plan-today')
    expect(within(today).getByRole('link', { name: 'Citește lecția G5 · Arii' })).toHaveAttribute('href', '/capitole/3?test=%2Fplan')
    expect(await within(today).findByRole('link', { name: 'Recapitularea zilnică · 4 întrebări' })).toHaveAttribute('href', '/review')

    const weeks = screen.getAllByTestId('study-plan-week')
    expect(weeks).toHaveLength(3)
    expect(weeks[0]).toHaveTextContent('Următoarele 7 zile')
    expect(within(weeks[0]).getByRole('link', { name: 'Citește lecția' })).toHaveAttribute('href', '/capitole/3?test=%2Fplan')
    expect(within(weeks[0]).getByRole('link', { name: 'Citește lecția' })).toHaveAttribute('aria-current', 'step')
    expect(within(weeks[0]).getAllByRole('link', { name: 'Exersează 10 întrebări' })[0])
      .toHaveAttribute('href', '/capitole/3/exersare?test=%2Fplan')
    // A chapter the teacher pinned says so.
    expect(within(weeks[0]).getByText('pus de profesor')).toBeInTheDocument()
    expect(weeks[2]).toHaveTextContent('Simulări')
    expect(within(weeks[2]).getByRole('link', { name: 'Rezolvă un test complet de EN' })).toHaveAttribute('href', '/quizzes')

    expect(screen.getByTestId('en-goal-chart')).toBeInTheDocument()
    expect(screen.getAllByTestId('en-goal-chart-point')).toHaveLength(2)
  })

  it('ticks the steps done and moves today\'s block on to the next one', async () => {
    api.getMyStudyPlan.mockResolvedValue(withDone('LESSON', 'PRACTICE'))

    renderPage()

    const today = await screen.findByTestId('study-plan-today')
    expect(within(today).getByRole('link', { name: 'Mini-test G5 · Arii' }))
      .toHaveAttribute('href', '/capitole/3/exersare?pas=mini-test&test=%2Fplan')
    const week = screen.getAllByTestId('study-plan-week')[0]
    expect(within(week).getByRole('link', { name: 'Citește lecția (făcut)' })).not.toHaveAttribute('aria-current')
    expect(within(week).getAllByRole('link', { name: 'Exersează 10 întrebări (făcut)' })).toHaveLength(1)
    expect(within(week).getAllByRole('link', { name: /^Mini-test/ })[0]).toHaveAttribute('aria-current', 'step')
  })

  it('does not offer the review again once it is done for today, and says so', async () => {
    api.getMyStudyPlan.mockResolvedValue(plan())
    api.getReviewToday.mockResolvedValue(review(0, 6))

    renderPage()

    const today = await screen.findByTestId('study-plan-today')
    expect(await within(today).findByText('Recapitularea de azi e gata.')).toBeInTheDocument()
    expect(within(today).queryByRole('link', { name: /Recapitularea zilnică/ })).not.toBeInTheDocument()
    expect(within(today).getByRole('link', { name: 'Citește lecția G5 · Arii' })).toBeInTheDocument()
  })

  it('still offers the review when it could not be read', async () => {
    api.getMyStudyPlan.mockResolvedValue(plan())
    api.getReviewToday.mockRejectedValue({ status: 500, body: '' })

    renderPage()

    const today = await screen.findByTestId('study-plan-today')
    expect(await within(today).findByRole('link', { name: 'Recapitularea zilnică' })).toHaveAttribute('href', '/review')
  })

  it('says when every step of the plan is done for now', async () => {
    const p = withDone('MINI_TEST')
    p.weeks[0].items = p.weeks[0].items.map((i) => ({ ...i, done: true }))
    api.getMyStudyPlan.mockResolvedValue(p)
    api.getReviewToday.mockResolvedValue(review(0, 6))

    renderPage()

    expect(await screen.findByTestId('study-plan-all-done')).toHaveTextContent('Ai făcut toți pașii planului pentru acum.')
  })

  it('shows a practice with no grile yet as waiting, not as a link to an empty page', async () => {
    const p = withDone('LESSON')
    p.weeks[0].items = p.weeks[0].items.map((i) =>
      i.chapterId === 3 && i.type !== 'LESSON' ? { ...i, available: false } : i)
    api.getMyStudyPlan.mockResolvedValue(p)

    renderPage()

    const week = (await screen.findAllByTestId('study-plan-week'))[0]
    expect(within(week).getAllByText('· fără grile încă')).toHaveLength(2)
    // G5 waits, so today's step is the next chapter's practice.
    expect(within(screen.getByTestId('study-plan-today')).getByRole('link', { name: 'Exersează A3 · Procente' }))
      .toBeInTheDocument()
    expect(within(week).getAllByRole('link', { name: 'Exersează 10 întrebări' })).toHaveLength(1)
  })

  it('marks the current target and changes it with one tap', async () => {
    api.getMyStudyPlan.mockResolvedValue(plan())
    api.setMyEnGoal.mockResolvedValue(plan({ target: 9.5 }))

    renderPage()

    expect(await screen.findByRole('button', { name: '9,00' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: '9,50' }))

    expect(api.setMyEnGoal).toHaveBeenCalledWith(9.5)
    expect(await screen.findByTestId('study-plan-goal-line')).toHaveTextContent('ținta 9,50')
    expect(screen.getByRole('button', { name: '9,50' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('a new target is still there when the student comes back to the plan', async () => {
    api.getMyStudyPlan.mockResolvedValue(plan()) // the server's plan from before the change
    api.setMyEnGoal.mockResolvedValue(plan({ target: 9.5 }))
    const { client, unmount } = renderPage()
    await userEvent.click(await screen.findByRole('button', { name: '9,50' }))
    expect(await screen.findByTestId('study-plan-goal-line')).toHaveTextContent('ținta 9,50')
    unmount()

    renderWithQuery(<MemoryRouter><StudyPlanPage /></MemoryRouter>, { client })
    expect(await screen.findByTestId('study-plan-goal-line')).toHaveTextContent('ținta 9,50')
    expect(screen.getByRole('button', { name: '9,50' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('takes a target typed by hand and refuses one off the scale', async () => {
    api.getMyStudyPlan.mockResolvedValue(plan({ target: null, mode: 'NO_TARGET', weeks: [] }))
    api.setMyEnGoal.mockResolvedValue(plan({ target: 8.75 }))

    renderPage()

    expect(await screen.findByText(/Alege nota pe care o vrei/)).toBeInTheDocument()
    const input = screen.getByLabelText('Altă notă')
    await userEvent.type(input, '10,5')
    await userEvent.click(screen.getByRole('button', { name: 'Salvează ținta' }))
    expect(screen.getByRole('alert')).toHaveTextContent('o notă de la 1 la 10')
    expect(api.setMyEnGoal).not.toHaveBeenCalled()

    await userEvent.clear(input)
    await userEvent.type(input, '8,75')
    await userEvent.click(screen.getByRole('button', { name: 'Salvează ținta' }))
    expect(api.setMyEnGoal).toHaveBeenCalledWith(8.75)
  })

  it('tells a student who is falling behind, gently', async () => {
    api.getMyStudyPlan.mockResolvedValue(plan({ behind: true, expectedToday: 8.1 }))

    renderPage()

    expect(await screen.findByTestId('study-plan-behind')).toHaveTextContent('~8,10')
  })

  it('says why there is no plan yet when the exam date is missing', async () => {
    api.getMyStudyPlan.mockResolvedValue(plan({ mode: 'NO_EXAM_DATE', examDate: null, daysLeft: null, weeks: [] }))

    renderPage()

    expect(await screen.findByText(/nu a stabilit încă data EN/)).toBeInTheDocument()
    expect(screen.queryByTestId('study-plan-today')).not.toBeInTheDocument()
  })

  it('shows the error when the plan cannot be read', async () => {
    api.getMyStudyPlan.mockRejectedValue({ status: 500, body: 'Planul nu a putut fi citit.' })

    renderPage()

    expect(await screen.findByTestId('error-state')).toHaveTextContent('Planul nu a putut fi citit.')
  })
})
