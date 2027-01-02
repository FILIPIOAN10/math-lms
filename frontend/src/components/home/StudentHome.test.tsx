import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentHome } from '@/components/home/StudentHome'
import type { OfferedQuiz, ReviewToday, StudentAssignment, StudyPlan, StudyPlanItem, User } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const auth = vi.hoisted(() => ({ value: { user: null as User | null, loading: false } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

const api = vi.hoisted(() => ({
  getMyAssignments: vi.fn(),
  getMyAttempts: vi.fn(),
  getMyProgress: vi.fn(),
  getReviewToday: vi.fn(),
  getGamification: vi.fn(),
  getMyEnGoal: vi.fn(),
  getMyLatestDigest: vi.fn(),
  getMistakeNotebook: vi.fn(),
  getMyAnnouncements: vi.fn(),
  getCalendarEvents: vi.fn(),
  hideChecklist: vi.fn(),
  getMyStudyPlan: vi.fn(),
  getStudentQuizzes: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const DAY = 86_400_000
const review = (over: Partial<ReviewToday> = {}): ReviewToday => ({
  limit: 10, doneToday: 0, remainingToday: 0, streak: 0, totalCards: 0, mastered: 0, questions: [], ...over,
})
const homework = (id: number, title: string): StudentAssignment => ({
  assignmentId: id, quizId: id, quizTitle: title, schoolClassName: 'Clasa a 8-a',
  dueAt: new Date(Date.now() + DAY).toISOString(), state: 'NOT_STARTED', late: false, overdue: false, attemptId: null,
  timeLimitMinutes: null, excused: false,
})

const step = (type: StudyPlanItem['type'], chapterId: number, code: string, title: string, done = false): StudyPlanItem => ({
  type, chapterId, code, title, done, available: true,
})
/** G5's lesson is done, so the next step is its practice. */
const studyPlan: StudyPlan = {
  examDate: '2027-06-20', daysLeft: 190, target: 9, grade: 7.4, low: 7.1, high: 7.7, answers: 60, answersNeeded: 20,
  mode: 'CATCH_UP', behind: false, expectedToday: null, history: [], pins: [], practiceQuestions: 10,
  weeks: [{
    number: 1, start: '2026-12-09', end: '2026-12-15', finalWeek: false,
    items: [step('LESSON', 3, 'G5', 'Arii', true), step('PRACTICE', 3, 'G5', 'Arii'), step('MINI_TEST', 3, 'G5', 'Arii')],
  }],
}

function renderHome() {
  return render(
    <MemoryRouter>
      <StudentHome />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  localStorage.clear()
  auth.value = { user: { email: 'ana@scoala.ro', fullName: 'Ana Pop', role: 'STUDENT', status: 'ACTIVE' }, loading: false }
  api.getMyAssignments.mockResolvedValue([])
  api.getMyAttempts.mockResolvedValue([])
  api.getMyProgress.mockResolvedValue([])
  api.getStudentQuizzes.mockResolvedValue([])
  api.getReviewToday.mockResolvedValue(review())
  // The extras the page works without: off unless a test turns them on.
  api.getGamification.mockRejectedValue(new Error('off'))
  api.getMyEnGoal.mockRejectedValue(new Error('off'))
  api.getMyLatestDigest.mockResolvedValue(null)
  api.getMistakeNotebook.mockResolvedValue({ open: 0, learned: 0, chapters: [] })
  api.getMyAnnouncements.mockResolvedValue([])
  api.getCalendarEvents.mockResolvedValue([])
  api.hideChecklist.mockResolvedValue(undefined)
})

describe('StudentHome when the daily review cannot be loaded', () => {
  it('does not call everything done, says the review is missing, and brings it in with "Încearcă din nou"', async () => {
    api.getReviewToday
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(review({ remainingToday: 3, totalCards: 5 }))
    renderHome()

    const note = await screen.findByTestId('home-review-failed')
    expect(note).toHaveTextContent('Recapitularea de azi nu s-a putut încărca')
    const card = screen.getByTestId('home-all-clear')
    expect(card).toHaveTextContent('Nicio temă de făcut acum') // the homework did load: that much is known
    expect(card).not.toHaveTextContent('Totul e la zi')
    expect(card).not.toHaveTextContent('recapitularea de azi e gata')

    await userEvent.click(within(note).getByRole('button', { name: 'Încearcă din nou' }))
    expect(await screen.findByText('3 întrebări de recapitulat azi')).toBeInTheDocument()
    expect(screen.queryByTestId('home-review-failed')).not.toBeInTheDocument()
    expect(screen.queryByTestId('home-all-clear')).not.toBeInTheDocument()
  })

  it('keeps the homework first and still says the review is missing', async () => {
    api.getMyAssignments.mockResolvedValue([homework(1, 'Fracții')])
    api.getReviewToday.mockRejectedValue(new Error('offline'))
    renderHome()

    expect(await screen.findByRole('region', { name: 'De făcut' })).toHaveTextContent('Fracții')
    expect(await screen.findByTestId('home-review-failed')).toBeInTheDocument()
    expect(screen.queryByTestId('home-all-clear')).not.toBeInTheDocument()
  })

  it('a retry that fails again keeps the note, with the button ready for another go', async () => {
    api.getReviewToday.mockRejectedValue(new Error('offline'))
    renderHome()

    const note = await screen.findByTestId('home-review-failed')
    await userEvent.click(within(note).getByRole('button', { name: 'Încearcă din nou' }))
    await waitFor(() => expect(api.getReviewToday).toHaveBeenCalledTimes(2))
    expect(within(screen.getByTestId('home-review-failed')).getByRole('button', { name: 'Încearcă din nou' })).toBeEnabled()
  })

  it('with the review loaded and nothing waiting, it is still "Totul e la zi"', async () => {
    api.getReviewToday.mockResolvedValue(review({ doneToday: 4, totalCards: 6, streak: 2 }))
    renderHome()

    const card = await screen.findByTestId('home-all-clear')
    expect(card).toHaveTextContent('Totul e la zi')
    expect(card).toHaveTextContent('Și recapitularea de azi e gata.')
    expect(screen.queryByTestId('home-review-failed')).not.toBeInTheDocument()
  })
})

describe('StudentHome and the tests without a deadline', () => {
  const test = (id: number, title: string, over: Partial<OfferedQuiz> = {}) => ({
    id, title, description: null, status: 'PUBLISHED', timeLimitMinutes: null, practiceAllowed: false, maxAttempts: 1,
    attemptsUsed: 0, blockedBy: null, ...over,
  } as OfferedQuiz)

  it('never says "Totul e la zi" while Teste lists one: the test is the big card', async () => {
    api.getStudentQuizzes.mockResolvedValue([test(21, 'Testul 21', { timeLimitMinutes: 120 })])
    renderHome()

    const card = await screen.findByTestId('home-free-tests')
    expect(card).toHaveTextContent('Testul 21')
    expect(card).toHaveTextContent('Fără termen · 120 de minute')
    expect(within(card).getByRole('link', { name: 'Începe' })).toHaveAttribute('href', '/quizzes/21/take')
    expect(screen.queryByTestId('home-all-clear')).not.toBeInTheDocument()
  })

  it('keeps many of them one line that leads to the list, in the order of their numbers', async () => {
    api.getStudentQuizzes.mockResolvedValue([10, 2, 1, 3].map((n) => test(n, `Testul ${n}`)))
    renderHome()

    const card = await screen.findByTestId('home-free-tests')
    expect(card).toHaveTextContent('4 teste fără termen')
    expect(card).toHaveTextContent('Testul 1 · Testul 2 · Testul 3')
    expect(card).not.toHaveTextContent('Testul 10')
    expect(within(card).getByRole('link', { name: 'Vezi testele' })).toHaveAttribute('href', '/quizzes')
  })

  it('leaves the big card to the review, and is a row of "De făcut" under it', async () => {
    api.getStudentQuizzes.mockResolvedValue([test(21, 'Testul 21')])
    api.getReviewToday.mockResolvedValue(review({ remainingToday: 3, totalCards: 5 }))
    renderHome()
    expect(await screen.findByText('3 întrebări de recapitulat azi')).toBeInTheDocument()
    expect(await within(await screen.findByRole('region', { name: 'De făcut' })).findByText('Testul 21')).toBeInTheDocument()
  })

  it('comes after the homework in "De făcut"', async () => {
    api.getStudentQuizzes.mockResolvedValue([test(21, 'Testul 21')])
    api.getMyAssignments.mockResolvedValue([homework(1, 'Fracții')])
    renderHome()
    const todo = await screen.findByRole('region', { name: 'De făcut' })
    expect(todo).toHaveTextContent('Fracții')
    expect(await within(todo).findByText('Testul 21')).toBeInTheDocument()
  })

  it('lists homework once, not again as a free test', async () => {
    api.getMyAssignments.mockResolvedValue([homework(1, 'Fracții')])
    api.getStudentQuizzes.mockResolvedValue([test(1, 'Fracții')])
    renderHome()

    await waitFor(() => expect(api.getStudentQuizzes).toHaveBeenCalled())
    expect(await screen.findAllByText('Fracții')).toHaveLength(1)
    expect(screen.queryByTestId('home-free-tests')).not.toBeInTheDocument()
  })

  it('says only what it knows when the tests could not be read', async () => {
    api.getStudentQuizzes.mockRejectedValue(new Error('offline'))
    renderHome()

    const card = await screen.findByTestId('home-all-clear')
    expect(card).toHaveTextContent('Nicio temă de făcut acum')
    expect(card).not.toHaveTextContent('Totul e la zi')
  })
})

describe('StudentHome and the EN plan', () => {
  beforeEach(() => {
    api.getMyEnGoal.mockResolvedValue({ target: 9, examDate: '2027-06-20', daysLeft: 190 })
    api.getMyStudyPlan.mockResolvedValue(studyPlan)
  })

  it('makes the next step of the plan the way on when nothing else waits', async () => {
    api.getReviewToday.mockResolvedValue(review({ doneToday: 4, totalCards: 6 }))
    renderHome()

    const card = await screen.findByTestId('home-all-clear')
    await waitFor(() => expect(card).toHaveTextContent('Pasul următor din planul EN: Exersează G5 · Arii'))
    expect(within(card).getByRole('link', { name: 'Continuă planul' })).toHaveAttribute('href', '/capitole/3/exersare?test=%2Fplan')
  })

  it('leaves the plan for later while homework waits: one next step at a time', async () => {
    api.getMyAssignments.mockResolvedValue([homework(1, 'Fracții')])
    renderHome()

    expect(await screen.findByRole('region', { name: 'De făcut' })).toHaveTextContent('Fracții')
    await waitFor(() => expect(api.getMyStudyPlan).toHaveBeenCalled())
    expect(screen.queryByText(/plan/i)).not.toBeInTheDocument()
  })

  it('does not work out a plan the student does not have', async () => {
    api.getMyEnGoal.mockResolvedValue({ target: null, examDate: '2027-06-20', daysLeft: 190 })
    renderHome()

    const card = await screen.findByTestId('home-all-clear')
    expect(within(card).getByRole('link', { name: 'Vezi toate testele' })).toHaveAttribute('href', '/quizzes')
    expect(api.getMyStudyPlan).not.toHaveBeenCalled()
  })
})
