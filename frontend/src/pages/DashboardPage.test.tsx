import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { clearToasts, readToasts } from '@/lib/toast'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardPage } from '@/pages/DashboardPage'
import { ApiError } from '@/lib/api'
import type {
  AdminAttemptSummary,
  AssignmentStudentStatus,
  AssignmentSummary,
  MyAttemptDto,
  ProgressPointDto,
  StudentAssignment,
  User,
} from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const auth = vi.hoisted(() => ({ value: { user: null as User | null, loading: false } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

// The role homes are lazy chunks: load them once up front, so a slow first transform never outlasts a findBy wait.
beforeAll(async () => {
  await Promise.all([
    import('@/components/home/StudentHome'),
    import('@/components/home/TeacherHome'),
    import('@/components/home/ParentHome'),
    import('@/components/home/PrincipalHome'),
  ])
})

const api = vi.hoisted(() => ({
  getMyAssignments: vi.fn(),
  getMyAttempts: vi.fn(),
  getMyProgress: vi.fn(),
  getStudentQuizzes: vi.fn(),
  getReviewToday: vi.fn(),
  getChildReview: vi.fn(),
  listAttemptsForGrading: vi.fn(),
  listPendingUsers: vi.fn(),
  listAssignments: vi.fn(),
  getAssignmentStatus: vi.fn(),
  listDifferentiated: vi.fn(),
  listMyChildren: vi.fn(),
  listClasses: vi.fn(),
  listActiveUsers: vi.fn(),
  listQuizzes: vi.fn(),
  listQuizSummaries: vi.fn(),
  getChildAttempts: vi.fn(),
  getChildProgress: vi.fn(),
  getChildAssignments: vi.fn(),
  getChildWeakSpots: vi.fn(),
  sendAssignmentReminder: vi.fn(),
  getGamification: vi.fn(),
  getMyAnnouncements: vi.fn(),
  markAnnouncementRead: vi.fn(),
  getMyEnGoal: vi.fn(),
  getMyLatestDigest: vi.fn(),
  getChildLatestDigest: vi.fn(),
  hideChecklist: vi.fn(),
  markBadgesSeen: vi.fn(),
  getMistakeNotebook: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const DAY = 86_400_000
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString()

const user = (over: Partial<User>): User => ({
  email: 'x@scoala.ro', fullName: 'Ana Student', role: 'STUDENT', status: 'ACTIVE', ...over,
})
const homework = (id: number, title: string, state: StudentAssignment['state']): StudentAssignment => ({
  assignmentId: id, quizId: id, quizTitle: title, schoolClassName: 'Clasa a 8-a', dueAt: inDays(1), state,
  late: false, overdue: false, attemptId: state === 'NOT_STARTED' ? null : 100 + id, timeLimitMinutes: null, excused: false,
})
const attempt = (over: Partial<MyAttemptDto>): MyAttemptDto => ({
  attemptId: 1, quizId: 1, quizTitle: 'Test', status: 'GRADED', startedAt: inDays(-1), submittedAt: inDays(-1),
  score: 8, mode: 'TEST', maxScore: 11, newResult: false, ...over,
})
const point = (over: Partial<ProgressPointDto>): ProgressPointDto => ({
  attemptId: 7, quizId: 3, quizTitle: 'Simulare EN', submittedAt: inDays(-1), score: 8, maxScore: 11, percent: 73, ...over,
})

/** The student's home has drawn its data (the placeholders are gone). */
async function homeLoaded() {
  await waitFor(() => expect(screen.queryAllByTestId('skeleton-card')).toHaveLength(0))
  await waitFor(() => expect(api.getReviewToday).toHaveBeenCalled())
}

function renderHome() {
  return renderWithQuery( // each visit its own query cache: a second render asks the server again
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  localStorage.clear()
  // B and C are extras the page works without: off unless a test turns them on.
  api.getGamification.mockRejectedValue(new Error('off'))
  api.getMyEnGoal.mockRejectedValue(new Error('off'))
  api.getMyLatestDigest.mockResolvedValue(null)
  api.getChildLatestDigest.mockResolvedValue(null)
  api.hideChecklist.mockResolvedValue(undefined)
  api.markBadgesSeen.mockResolvedValue(undefined)
  api.getMistakeNotebook.mockResolvedValue({ open: 0, learned: 0, chapters: [] })
  api.getMyAnnouncements.mockResolvedValue([])
  api.markAnnouncementRead.mockResolvedValue(undefined)
  api.listDifferentiated.mockResolvedValue([])
})

describe('DashboardPage — student', () => {
  beforeEach(() => {
    auth.value = { user: user({}), loading: false }
    api.getMyAssignments.mockResolvedValue([])
    api.getMyAttempts.mockResolvedValue([])
    api.getMyProgress.mockResolvedValue([])
    api.getStudentQuizzes.mockResolvedValue([])
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 0, remainingToday: 0, streak: 0, totalCards: 0, mastered: 0, questions: [] })
  })

  it('a new student gets "Primii pași" from their own data, as one line first', async () => {
    api.getGamification.mockResolvedValue({ badges: [], dailyGoal: null })
    api.getMyEnGoal.mockResolvedValue({ target: 8, examDate: null, daysLeft: null })
    renderHome()

    // One quiet line with the next step; the whole list only on "Vezi toți".
    const line = await screen.findByTestId('first-run')
    expect(line).toHaveTextContent(/Primii pași · 1 din 4 · Fă primul test/)
    expect(within(line).getByRole('link', { name: 'Începe' })).toHaveAttribute('href', '/quizzes')
    await userEvent.click(within(line).getByRole('button', { name: 'Vezi toți' }))
    const steps = screen.getByTestId('first-run')
    expect(within(steps).getByText('Fă primul test')).toBeInTheDocument()
    expect(within(steps).getByTestId('first-run-done-steps')).toHaveTextContent('Alege-ți ținta la EN')
    // The goal is chosen on Progresul meu now; Acasă has no goal card to fill in.
    expect(screen.queryByTestId('daily-goal')).not.toBeInTheDocument()
    expect(screen.queryByTestId('daily-goal-line')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ascunde' }))
    expect(api.hideChecklist).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('first-run')).not.toBeInTheDocument()
  })

  it('a new badge shows once, with the daily goal as one line', async () => {
    api.getGamification.mockResolvedValue({
      badges: [{ code: 'PERFECT_TEST', title: 'Test perfect', detail: 'Fracții', earnedAt: inDays(0), seen: false }],
      dailyGoal: { kind: 'QUESTIONS', target: 10, done: 4, reached: false },
    })
    renderHome()
    expect(await screen.findByText('Insignă nouă: Test perfect')).toBeInTheDocument()
    const goal = screen.getByTestId('daily-goal-line')
    expect(goal).toHaveTextContent('Obiectivul zilnic4 din 10 întrebări azi')
    expect(within(goal).getByRole('link')).toHaveAttribute('href', '/progress')
  })

  it('greets the student by name', async () => {
    renderHome()
    expect(screen.getByTestId('welcome')).toHaveTextContent(/^Bună (dimineața|ziua|seara), Ana Student$/)
    await screen.findByText(/Nicio temă de făcut/)
  })

  it('lists only the homework still to do, each with its next step', async () => {
    api.getMyAssignments.mockResolvedValue([
      homework(1, 'Fracții', 'IN_PROGRESS'),
      homework(2, 'Ecuații', 'NOT_STARTED'),
      homework(3, 'Predată deja', 'GRADED'),
    ])
    renderHome()

    const todo = await screen.findByRole('region', { name: 'De făcut' })
    const cards = within(todo).getAllByTestId('assignment-card')
    expect(cards).toHaveLength(2)
    expect(within(cards[0]).getByRole('link', { name: 'Continuă' })).toHaveAttribute('href', '/quizzes/1/take')
    expect(within(cards[1]).getByRole('link', { name: 'Începe' })).toHaveAttribute('href', '/quizzes/2/take')
    expect(screen.queryByText('Predată deja')).not.toBeInTheDocument()
  })

  it('says so when there is no homework left, and points to the other tests', async () => {
    api.getMyAssignments.mockResolvedValue([homework(3, 'Predată deja', 'SUBMITTED')])
    renderHome()
    expect(await screen.findByText(/Nicio temă de făcut/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Vezi toate testele' })).toHaveAttribute('href', '/quizzes')
  })

  it('offers to continue a started test that is not homework (homework already has its own button)', async () => {
    api.getMyAssignments.mockResolvedValue([homework(1, 'Fracții', 'IN_PROGRESS')])
    api.getMyAttempts.mockResolvedValue([
      attempt({ attemptId: 101, quizId: 1, quizTitle: 'Fracții', status: 'IN_PROGRESS', score: null }),
      attempt({ attemptId: 9, quizId: 9, quizTitle: 'Calcul rapid', status: 'IN_PROGRESS', score: null }),
      attempt({ attemptId: 10, quizId: 10, quizTitle: 'Exersare', status: 'IN_PROGRESS', mode: 'PRACTICE', score: null }),
    ])
    renderHome()

    const started = await screen.findByTestId('started-test')
    expect(started).toHaveTextContent('Calcul rapid')
    expect(screen.getAllByText('Fracții')).toHaveLength(1) // once, as homework
    expect(screen.queryByText('Exersare')).not.toBeInTheDocument()
    expect(within(started).getByRole('link', { name: 'Continuă' })).toHaveAttribute('href', '/quizzes/9/take')
  })

  it('shows three more things to do, the others behind "Încă N de făcut"', async () => {
    api.getMyAssignments.mockResolvedValue([1, 2, 3, 4, 5, 6].map((id) => homework(id, `Tema ${id}`, 'NOT_STARTED')))
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 0, remainingToday: 4, streak: 0, totalCards: 9, mastered: 0, questions: [] })
    renderHome()

    const todo = await screen.findByRole('region', { name: 'De făcut' })
    expect(within(todo).getAllByTestId('assignment-card')).toHaveLength(4) // the big card and three rows
    expect(await within(todo).findByTestId('home-review')).toBeInTheDocument() // the review is never folded away
    await userEvent.click(within(todo).getByRole('button', { name: 'Încă 2 de făcut' }))
    expect(within(todo).getAllByTestId('assignment-card')).toHaveLength(6)
    expect(within(todo).queryByTestId('todo-more')).not.toBeInTheDocument()
  })

  it('makes a test left unfinished the big card when there is no homework', async () => {
    api.getMyAttempts.mockResolvedValue([attempt({ attemptId: 9, quizId: 9, quizTitle: 'Calcul rapid', status: 'IN_PROGRESS', score: null })])
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 0, remainingToday: 4, streak: 0, totalCards: 9, mastered: 0, questions: [] })
    renderHome()

    const card = await screen.findByTestId('running-test')
    expect(card).toHaveTextContent('Test începutCalcul rapid')
    expect(within(card).getByRole('link', { name: 'Continuă' })).toHaveAttribute('href', '/quizzes/9/take')
    expect(await screen.findByTestId('home-review')).toHaveTextContent('Recapitularea de azi4 întrebări')
  })

  it('never offers a test whose time is up: it hands itself in', async () => {
    api.getMyAttempts.mockResolvedValue([
      attempt({ attemptId: 9, quizId: 9, quizTitle: 'Test de control', ...clockOn, deadlineAt: '2026-11-06T12:00:00Z' }),
    ])
    renderHome()

    const row = await screen.findByTestId('started-test')
    expect(row).toHaveTextContent('Timpul a expirat')
    expect(within(row).queryByRole('link')).not.toBeInTheDocument()
    expect(await screen.findByTestId('home-all-clear')).toBeInTheDocument()
  })

  // The server's clock says 95 minutes are left on the test the student walked away from.
  const clockOn = { status: 'IN_PROGRESS' as const, score: null, submittedAt: null, deadlineAt: '2026-11-06T13:45:00Z', serverNow: '2026-11-06T12:10:00Z' }

  it('makes a timed homework the student left the big card, with its clock, ahead of homework due sooner', async () => {
    api.getMyAssignments.mockResolvedValue([
      homework(1, 'Ecuații', 'NOT_STARTED'),
      { ...homework(2, 'Simulare EN', 'IN_PROGRESS'), dueAt: inDays(3), timeLimitMinutes: 120 },
    ])
    api.getMyAttempts.mockResolvedValue([attempt({ attemptId: 102, quizId: 2, quizTitle: 'Simulare EN', ...clockOn })])
    renderHome()

    const todo = await screen.findByRole('region', { name: 'De făcut' })
    const [first, second] = within(todo).getAllByTestId('assignment-card')
    expect(first).toHaveTextContent('Test început')
    expect(first).toHaveTextContent('Simulare EN')
    expect(first).toHaveTextContent('Mai ai 1 h 35 min')
    expect(first).toHaveTextContent('Cronometrul merge și cu pagina închisă')
    expect(first).not.toHaveTextContent('Termen')
    expect(within(first).getByRole('link', { name: 'Continuă' })).toHaveAttribute('href', '/quizzes/2/take')
    expect(second).toHaveTextContent('Ecuații')
    expect(second).not.toHaveTextContent('Urmează')
  })

  it('makes a timed test that is not homework the big card above the homework, with its clock', async () => {
    api.getMyAssignments.mockResolvedValue([homework(1, 'Ecuații', 'NOT_STARTED')])
    api.getMyAttempts.mockResolvedValue([
      attempt({ attemptId: 9, quizId: 9, quizTitle: 'Test de control', ...clockOn, deadlineAt: '2026-11-06T12:25:00Z' }),
    ])
    renderHome()

    const running = await screen.findByTestId('running-test')
    expect(running).toHaveTextContent('Test de control')
    expect(running).toHaveTextContent('Mai ai 15 minute')
    expect(within(running).getByRole('link', { name: 'Continuă' })).toHaveAttribute('href', '/quizzes/9/take')
    const row = screen.getByTestId('assignment-card')
    expect(row).toHaveTextContent('Ecuații')
    expect(running.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText('Urmează')).not.toBeInTheDocument() // one big card on the page, and it is the clock
  })

  it('shows the latest grade out of the maximum, and how many tests wait for the teacher', async () => {
    api.getMyProgress.mockResolvedValue([
      point({ attemptId: 5, quizTitle: 'Vechi', submittedAt: inDays(-10), score: 3, maxScore: 10, percent: 30 }),
      point({}),
    ])
    api.getMyAttempts.mockResolvedValue([
      attempt({ attemptId: 20, status: 'SUBMITTED', score: null }),
      attempt({ attemptId: 21, status: 'SUBMITTED', score: null, mode: 'PRACTICE' }),
    ])
    renderHome()

    const grade = await screen.findByTestId('latest-grade')
    expect(grade).toHaveTextContent('Ultima notă: 7,55')
    expect(grade).toHaveTextContent('Simulare EN')
    expect(within(grade).getByRole('link', { name: 'Vezi rezultatul' })).toHaveAttribute('href', '/quizzes/attempts/7/result')
    expect(screen.getByTestId('awaiting-grading')).toHaveTextContent('1')
  })

  it("shows card-shaped placeholders while the student's home loads", async () => {
    api.getMyProgress.mockReturnValue(new Promise(() => {}))
    renderHome()

    expect(await screen.findByRole('status', { busy: true })).toBeInTheDocument()
    expect(screen.getAllByTestId('skeleton-card').length).toBeGreaterThan(0)
  })

  it('leaves the mistakes, the plan and the week summary to their own pages', async () => {
    api.getMyAssignments.mockResolvedValue([homework(1, 'Fracții', 'NOT_STARTED')])
    renderHome()
    await homeLoaded()
    const glance = screen.getByRole('region', { name: 'Pe scurt' })
    expect(within(glance).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/calendar'])
    expect(api.getMistakeNotebook).not.toHaveBeenCalled()
    expect(api.getMyLatestDigest).not.toHaveBeenCalled()
  })

  it('says nothing about grades before the first one', async () => {
    renderHome()
    await homeLoaded()

    expect(screen.queryByTestId('latest-grade')).not.toBeInTheDocument()
    expect(screen.queryByText('Nicio notă încă', { exact: false })).not.toBeInTheDocument()
  })

  it('says nothing when nothing waits for the teacher, instead of a big 0', async () => {
    api.getMyProgress.mockResolvedValue([point({})])
    api.getMyAttempts.mockResolvedValue([])
    renderHome()

    await screen.findByTestId('latest-grade')
    expect(screen.queryByTestId('awaiting-grading')).not.toBeInTheDocument()
    expect(screen.queryByText('Nimic nu așteaptă corectura.')).not.toBeInTheDocument()
  })

  it('S3: collapses several new grades into one row that leads to the list', async () => {
    api.getMyAttempts.mockResolvedValue([
      attempt({ attemptId: 30, quizTitle: 'Teză', newResult: true }),
      attempt({ attemptId: 31, quizTitle: 'Fracții', newResult: true }),
      attempt({ attemptId: 32, quizTitle: 'Procente', newResult: true }),
    ])
    renderHome()

    const row = await screen.findByTestId('home-new-result')
    expect(screen.getAllByTestId('home-new-result')).toHaveLength(1)
    expect(row).toHaveTextContent('3 note noi')
    expect(row).toHaveTextContent('Teză · Fracții · Procente')
    expect(within(row).getByRole('link', { name: 'Vezi notele' })).toHaveAttribute('href', '/quizzes')
  })

  it('S3: keeps homework above new grades', async () => {
    api.getMyAssignments.mockResolvedValue([{
      assignmentId: 1, quizId: 9, quizTitle: 'Tema la fracții', schoolClassName: 'Clasa a 8-a',
      dueAt: new Date(Date.now() + 86_400_000).toISOString(), state: 'NOT_STARTED', late: false, overdue: false,
      attemptId: null, timeLimitMinutes: null,
    }])
    api.getMyAttempts.mockResolvedValue([attempt({ attemptId: 30, quizTitle: 'Teză', newResult: true })])
    renderHome()

    const row = await screen.findByTestId('home-new-result')
    expect(screen.getByText('Tema la fracții').compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('S3: makes a new grade the big card when there is nothing to do, with its result one click away', async () => {
    api.getMyAttempts.mockResolvedValue([
      attempt({ attemptId: 30, quizTitle: 'Teză', score: 8, maxScore: 11, newResult: true }),
      attempt({ attemptId: 31, quizTitle: 'Veche', newResult: false }),
    ])
    renderHome()

    const rows = await screen.findAllByTestId('home-new-result')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Notă nouăTeză')
    expect(rows[0]).toHaveTextContent('8 / 11 p · nota 7,55')
    expect(within(rows[0]).getByRole('link', { name: 'Vezi rezultatul' })).toHaveAttribute('href', '/quizzes/attempts/30/result')
    expect(screen.queryByText(/Nicio temă de făcut/)).not.toBeInTheDocument()
  })

  it("puts today's review before a new grade when nothing else waits, the grade right under it", async () => {
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 0, remainingToday: 4, streak: 0, totalCards: 9, mastered: 0, questions: [] })
    api.getMyAttempts.mockResolvedValue([attempt({ attemptId: 30, quizTitle: 'Teză', newResult: true })])
    renderHome()

    const review = await screen.findByTestId('home-review')
    expect(review).toHaveTextContent('Recapitularea de azi4 întrebări de recapitulat azi')
    expect(screen.getAllByTestId('home-review')).toHaveLength(1) // the big card, not also the side one
    const grade = screen.getByTestId('home-new-result')
    expect(review.compareDocumentPosition(grade) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('keeps homework as the big card even with a review waiting', async () => {
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 0, remainingToday: 4, streak: 0, totalCards: 9, mastered: 0, questions: [] })
    api.getMyAssignments.mockResolvedValue([homework(2, 'Ecuații', 'NOT_STARTED')])
    renderHome()

    const todo = await screen.findByRole('region', { name: 'De făcut' })
    expect(within(todo).getByText('Urmează')).toBeInTheDocument()
    expect(await screen.findByTestId('home-review')).toHaveTextContent('Recapitularea de azi4 întrebări') // a row under it
    expect(within(todo).getByTestId('home-review')).toBeInTheDocument()
  })

  it('says "Totul e la zi" when nothing waits at all, with the streak kept in sight', async () => {
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 5, remainingToday: 0, streak: 3, totalCards: 9, mastered: 0, questions: [] })
    renderHome()

    const card = await screen.findByTestId('home-all-clear')
    expect(card).toHaveTextContent('Totul e la ziNicio temă de făcut acum. 🎉')
    expect(card).toHaveTextContent('Și recapitularea de azi e gata.')
    expect(card).toHaveTextContent('seria 3 zile')
    expect(within(card).getByRole('link', { name: 'Vezi toate testele' })).toHaveAttribute('href', '/quizzes')
  })

  it('waits for the review before choosing the big card, so "Totul e la zi" never flashes first', async () => {
    let answer: (r: unknown) => void = () => undefined
    api.getReviewToday.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    renderHome()

    await waitFor(() => expect(screen.queryAllByTestId('skeleton-card')).toHaveLength(0))
    expect(screen.queryByTestId('home-all-clear')).not.toBeInTheDocument()
    answer({ limit: 10, doneToday: 0, remainingToday: 2, streak: 0, totalCards: 3, mastered: 0, questions: [] })
    expect(await screen.findByText('2 întrebări de recapitulat azi')).toBeInTheDocument()
  })

  it('shows no "new grade" section once every result was opened', async () => {
    api.getMyAttempts.mockResolvedValue([attempt({ newResult: false })])
    renderHome()

    await homeLoaded()
    expect(screen.queryByTestId('home-new-result')).not.toBeInTheDocument()
  })

  it('shows the error instead of an empty home when the data cannot be loaded', async () => {
    api.getMyAssignments.mockRejectedValue(new ApiError(503, 'Serverul nu răspunde.'))
    renderHome()
    expect(await screen.findByText('Serverul nu răspunde.')).toBeInTheDocument()
  })
})

describe('DashboardPage — teacher', () => {
  const summary = (id: number, title: string, dueInDays: number, over: Partial<AssignmentSummary> = {}): AssignmentSummary => ({
    id, quizId: id, quizTitle: title, schoolClassId: 1, schoolClassName: 'Clasa a 9-a', dueAt: inDays(dueInDays),
    overdue: dueInDays < 0, enrolled: 20, done: 12, late: 0, inProgress: 2, notStarted: 6, excused: 0, forStudents: 0, availableFrom: null, ...over,
  })
  const submitted = (id: number, studentName: string): AdminAttemptSummary => ({
    attemptId: id, quizId: 1, quizTitle: 'Simulare EN', studentId: id, studentName, status: 'SUBMITTED',
    submittedAt: inDays(-1), score: null, maxScore: 11, schoolClassName: null,
  })

  beforeEach(() => {
    auth.value = { user: user({ role: 'ADMIN', fullName: 'Prof Admin' }), loading: false }
    api.listAttemptsForGrading.mockResolvedValue([submitted(1, 'Ana'), submitted(2, 'Radu')])
    api.listPendingUsers.mockResolvedValue([{}])
    api.listAssignments.mockResolvedValue([summary(1, 'Fracții', 3), summary(2, 'Ecuații', -1), summary(3, 'Vechi', -40)])
    // A set-up teacher: the first-run checklist is complete, so it stays hidden.
    api.listClasses.mockResolvedValue([{ id: 1, name: 'Clasa a 9-a', description: null }])
    api.listActiveUsers.mockResolvedValue([{ id: 4 }])
    api.listQuizzes.mockResolvedValue([{ id: 1 }])
    api.listQuizSummaries.mockResolvedValue([])
  })

  it('puts a test whose marked answer looks wrong first, with a link to its statistics', async () => {
    api.listQuizzes.mockResolvedValue([{ id: 1, title: 'Fracții' }, { id: 2, title: 'Ecuații' }])
    api.listQuizSummaries.mockResolvedValue([
      { quizId: 1, questions: 3, papers: 6, average: 5, dueAt: null, toCheck: 2 },
      { quizId: 2, questions: 3, papers: 9, average: 8, dueAt: null, toCheck: 0 },
    ])
    renderHome()

    const toCheck = await screen.findByRole('region', { name: 'De verificat' })
    const rows = within(toCheck).getAllByRole('link')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Fracții')
    expect(rows[0]).toHaveTextContent('2 întrebări cu răspunsul marcat de verificat')
    expect(rows[0]).toHaveAttribute('href', '/admin/quizzes/1/stats')
  })

  it('shows nothing to check when every answer key looks right', async () => {
    renderHome()

    await screen.findByTestId('tile-grading')
    await waitFor(() => expect(api.listQuizSummaries).toHaveBeenCalled())
    expect(screen.queryByRole('region', { name: 'De verificat' })).not.toBeInTheDocument()
  })

  it('walks a brand-new teacher through the first steps, the next one with a button', async () => {
    api.listAttemptsForGrading.mockResolvedValue([])
    api.listPendingUsers.mockResolvedValue([])
    api.listAssignments.mockResolvedValue([])
    api.listClasses.mockResolvedValue([{ id: 1, name: 'Clasa a 9-a', description: null }])
    api.listActiveUsers.mockResolvedValue([])
    api.listQuizzes.mockResolvedValue([])
    renderHome()

    const checklist = await screen.findByRole('region', { name: 'Primii pași' })
    expect(within(checklist).getByRole('progressbar', { name: 'Primii pași' })).toHaveAttribute('aria-valuetext', '1 din 4')
    // The step done folds into one green line; only the steps left are listed.
    expect(within(checklist).getByTestId('first-run-done-steps')).toHaveTextContent('Creează o clasă')
    expect(within(checklist).queryByTestId('first-run-class')).not.toBeInTheDocument()
    const next = within(checklist).getByTestId('first-run-students')
    expect(next).toHaveTextContent('2') // keeps its number in the whole list
    expect(next).toHaveTextContent('Invită elevii')
    expect(within(next).getByRole('link', { name: 'Începe' })).toHaveAttribute('href', '/admin/content')
    expect(within(checklist).getAllByRole('link', { name: 'Începe' })).toHaveLength(1)
  })

  it('hides the checklist once everything is set up', async () => {
    renderHome()
    await screen.findByTestId('tile-grading')
    await waitFor(() => expect(api.listQuizzes).toHaveBeenCalled())
    expect(screen.queryByTestId('first-run')).not.toBeInTheDocument()
  })

  it('counts what is waiting, each count linking to where it is handled', async () => {
    renderHome()

    const grading = await screen.findByTestId('tile-grading')
    expect(grading).toHaveTextContent('2')
    expect(grading).toHaveAttribute('href', '/admin/grading')
    expect(screen.getByTestId('tile-pending')).toHaveTextContent('1')
    expect(screen.getByTestId('tile-pending')).toHaveAttribute('href', '/admin/students')
    expect(screen.getByTestId('tile-assignments')).toHaveTextContent('1') // only Fracții is still open
    expect(api.listAttemptsForGrading).toHaveBeenCalledWith('SUBMITTED')
  })

  it('says so in words when nothing waits, instead of a bare zero', async () => {
    api.listAttemptsForGrading.mockResolvedValue([])
    api.listPendingUsers.mockResolvedValue([])
    renderHome()

    // Same shape as any tile (the number and its label), plus the good news as a chip and in words for a screen reader.
    const grading = await screen.findByTestId('tile-grading')
    expect(grading).toHaveTextContent('0Lucrări de corectat')
    expect(grading).toHaveTextContent('Totul la zi')
    expect(grading).toHaveTextContent('Totul corectat')
    expect(grading).toHaveAttribute('data-done', 'true')
    expect(screen.getByTestId('tile-pending')).toHaveTextContent('Niciun cont în așteptare')
  })

  it('offers an admin the shortcuts to the chapters and the journal', async () => {
    renderHome()

    const shortcuts = await screen.findByRole('region', { name: 'Scurtături' })
    expect(within(shortcuts).getByRole('link', { name: /Capitole EN/ })).toHaveAttribute('href', '/admin/en-chapters')
    expect(within(shortcuts).getByRole('link', { name: /Jurnal/ })).toHaveAttribute('href', '/admin/journal')
  })

  it('shows a teacher no shortcuts to the pages only admins open', async () => {
    auth.value = { user: user({ role: 'TEACHER' }), loading: false }
    renderHome()

    await screen.findByTestId('tile-grading')
    expect(screen.queryByRole('region', { name: 'Scurtături' })).not.toBeInTheDocument()
  })

  it('puts the papers to grade first in the main column, the deadlines under them', async () => {
    renderHome()

    const main = await screen.findByTestId('home-main')
    const queue = within(main).getByRole('region', { name: 'De corectat' })
    const deadlines = within(main).getByRole('region', { name: 'Termene' })
    expect(queue.compareDocumentPosition(deadlines) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('puts the counts first, in one row, with no side column left empty on a wide screen', async () => {
    auth.value = { user: user({ role: 'TEACHER' }), loading: false }
    api.listAttemptsForGrading.mockResolvedValue([])
    renderHome()

    const tile = await screen.findByTestId('tile-grading')
    expect(tile.compareDocumentPosition(screen.getByTestId('home-columns')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByTestId('home-side')).not.toBeInTheDocument()
  })

  it('lets the teacher hide the first steps, and remembers it', async () => {
    api.listAttemptsForGrading.mockResolvedValue([])
    api.listPendingUsers.mockResolvedValue([])
    api.listAssignments.mockResolvedValue([])
    api.listClasses.mockResolvedValue([])
    api.listActiveUsers.mockResolvedValue([])
    api.listQuizzes.mockResolvedValue([])
    const { unmount } = renderHome()

    const checklist = await screen.findByRole('region', { name: 'Primii pași' })
    await userEvent.click(within(checklist).getByRole('button', { name: 'Ascunde' }))
    expect(screen.queryByTestId('first-run')).not.toBeInTheDocument()
    unmount()

    renderHome()
    await screen.findByTestId('tile-grading')
    expect(screen.queryByTestId('first-run')).not.toBeInTheDocument()
  })

  it('says "Gata!" once when the last first step gets done', async () => {
    localStorage.setItem('firstRunSeen', '1')
    const { unmount } = renderHome()
    expect(await screen.findByTestId('first-run-done')).toHaveTextContent('Gata! Totul e pregătit')
    unmount()

    renderHome()
    await screen.findByTestId('tile-grading')
    expect(screen.queryByTestId('first-run-done')).not.toBeInTheDocument()
  })

  it('lists the deadlines that need attention with how many students handed in', async () => {
    renderHome()

    const deadlines = await screen.findByRole('region', { name: 'Termene' })
    const rows = within(deadlines).getAllByTestId('deadline-row')
    expect(rows.map((r) => within(r).getByTestId('deadline-title').textContent)).toEqual(['Ecuații', 'Fracții'])
    expect(rows[0]).toHaveTextContent('Termen depășit')
    expect(rows[1]).toHaveTextContent('12 / 20 predate')
  })

  it('marks a deadline due tomorrow and shows how much is handed in as a bar, amber while under half', async () => {
    api.listAssignments.mockResolvedValue([summary(1, 'Logaritmi', 1, { done: 3 }), summary(2, 'Funcții', 5)])
    renderHome()
    const rows = await screen.findAllByTestId('deadline-row')
    expect(within(rows[0]).getByTestId('deadline-soon')).toHaveTextContent('mâine')
    const bar = within(rows[0]).getByRole('progressbar', { name: 'Predate la Logaritmi' })
    expect(bar).toHaveAttribute('aria-valuetext', '3 din 20')
    expect(bar.firstElementChild).toHaveClass('bg-warning')
    expect(within(rows[1]).queryByTestId('deadline-soon')).not.toBeInTheDocument()
    expect(within(rows[1]).getByRole('progressbar').firstElementChild).toHaveClass('bg-primary')
  })

  it('puts homework everybody handed in last, with no "mâine" and no reminder: nothing is left to chase', async () => {
    api.listAssignments.mockResolvedValue([
      summary(1, 'Toți au predat', 1, { done: 20, inProgress: 0, notStarted: 0 }),
      summary(2, 'Funcții', 5),
    ])
    renderHome()
    const rows = await screen.findAllByTestId('deadline-row')
    expect(rows.map((r) => within(r).getByTestId('deadline-title').textContent)).toEqual(['Funcții', 'Toți au predat'])
    expect(rows[1]).toHaveTextContent('20 / 20 predate')
    expect(within(rows[1]).queryByTestId('deadline-soon')).not.toBeInTheDocument()
    expect(within(rows[1]).queryByTestId('send-reminder')).not.toBeInTheDocument()
  })

  describe('a differentiated homework (one homework per student)', () => {
    afterEach(() => clearToasts())

    const status = (studentId: number, fullName: string, state: AssignmentStudentStatus['state']): AssignmentStudentStatus => ({
      studentId, fullName, state, submittedAt: null, late: false, score: null, attemptId: null, ownDueAt: null, excused: false,
    })
    const one = (over: Partial<AssignmentSummary>) => ({ enrolled: 1, done: 0, inProgress: 0, notStarted: 1, forStudents: 1, ...over })

    beforeEach(() => {
      api.listAssignments.mockResolvedValue([
        summary(1, 'Funcții', 5),
        summary(11, 'Temă pe A3', 1, one({ done: 1, notStarted: 0 })),
        summary(12, 'Temă pe A3', 1, one({})),
        summary(13, 'Temă pe A3', 1, one({ inProgress: 1, notStarted: 0 })),
      ])
      api.listDifferentiated.mockResolvedValue([{ id: 7, title: 'Temă pe A3', classId: 1, className: 'Clasa a 9-a',
        dueAt: inDays(1), students: 3, handedIn: 1, assignmentIds: [11, 12, 13], quizIds: [21, 22, 23] }])
      api.getAssignmentStatus.mockImplementation(async (id: number) =>
        id === 11 ? [status(1, 'Ana', 'GRADED')] : id === 12 ? [status(2, 'Radu Marin', 'NOT_STARTED')] : [status(3, 'Ioana', 'IN_PROGRESS')])
    })

    it('is one deadline, which opens its results by level and names who is still missing', async () => {
      renderHome()

      const rows = await screen.findAllByTestId('deadline-row')
      expect(rows.map((r) => within(r).getByTestId('deadline-title').textContent)).toEqual(['Temă pe A3', 'Funcții'])
      expect(rows[0]).toHaveTextContent('1 / 3 predate')
      expect(within(rows[0]).getByTestId('deadline-differentiated')).toHaveTextContent('Diferențiată · 3 elevi')
      expect(within(rows[0]).getByRole('link', { name: 'Temă pe A3' })).toHaveAttribute('href', '/admin/teme-diferentiate/7')
      await waitFor(() => expect(rows[0]).toHaveTextContent('Lipsesc: Radu Marin, Ioana'))
      expect(screen.getByTestId('tile-assignments')).toHaveTextContent('2')
    })

    it('sends its reminder to each student still missing a paper', async () => {
      api.sendAssignmentReminder.mockResolvedValue({ students: 1, parents: 0, sentAt: new Date().toISOString() })
      renderHome()

      const row = (await screen.findAllByTestId('deadline-row'))[0]
      await userEvent.click(within(row).getByRole('button', { name: 'Trimite reminder' }))
      const ask = await screen.findByRole('dialog', { name: 'Trimiți un reminder pentru „Temă pe A3”?' })
      expect(ask).toHaveTextContent('2 elevi din Clasa a 9-a nu au predat încă.')
      await userEvent.click(within(ask).getByRole('button', { name: 'Trimite' }))

      await waitFor(() => expect(readToasts().map((t) => t.message)).toEqual(['Reminder trimis: 2 elevi.']))
      expect(api.sendAssignmentReminder.mock.calls.map(([id]) => id)).toEqual([12, 13])
      expect(await within(row).findByTestId('reminder-sent')).toHaveTextContent('Reminder trimis')
    })

    it('stays one row per student when the list of differentiated homework cannot be loaded', async () => {
      api.listDifferentiated.mockRejectedValue(new Error('down'))
      renderHome()

      expect(await screen.findAllByTestId('deadline-row')).toHaveLength(4)
    })
  })

  describe('"Trimite reminder"', () => {
    afterEach(() => clearToasts())

    it('emails the students who have not handed in, after a yes, and says how many got it', async () => {
      api.listAssignments.mockResolvedValue([summary(1, 'Logaritmi', 1, { done: 3 })])
      api.sendAssignmentReminder.mockResolvedValue({ students: 17, parents: 2, sentAt: new Date().toISOString() })
      renderHome()

      const row = await screen.findByTestId('deadline-row')
      await userEvent.click(within(row).getByRole('button', { name: 'Trimite reminder' }))
      const ask = await screen.findByRole('dialog', { name: 'Trimiți un reminder pentru „Logaritmi”?' })
      expect(ask).toHaveTextContent('17 elevi din Clasa a 9-a nu au predat încă.')
      expect(api.sendAssignmentReminder).not.toHaveBeenCalled()

      await userEvent.click(within(ask).getByRole('button', { name: 'Trimite' }))
      await waitFor(() => expect(api.sendAssignmentReminder).toHaveBeenCalledWith(1))
      expect(await within(row).findByTestId('reminder-sent')).toHaveTextContent('Reminder trimis')
      expect(within(row).queryByRole('button', { name: 'Trimite reminder' })).not.toBeInTheDocument()
      expect(readToasts().map((t) => [t.tone, t.message])).toEqual([['success', 'Reminder trimis: 17 elevi și 2 părinți.']])
    })

    it('sends nothing when the teacher says no', async () => {
      api.listAssignments.mockResolvedValue([summary(1, 'Logaritmi', 1, { done: 3 })])
      renderHome()
      await userEvent.click(await screen.findByRole('button', { name: 'Trimite reminder' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Anulează' }))
      expect(api.sendAssignmentReminder).not.toHaveBeenCalled()
    })

    it('is offered only near the deadline, and not again within 12 hours', async () => {
      api.listAssignments.mockResolvedValue([
        summary(1, 'Trimis deja', 1, { done: 3, manualReminderAt: new Date(Date.now() - 3_600_000).toISOString() }),
        summary(2, 'Mai e timp', 5, { done: 3 }),
        summary(3, 'Toți au predat', 1, { done: 20 }),
      ])
      renderHome()
      const rows = await screen.findAllByTestId('deadline-row')
      expect(within(rows[0]).getByTestId('reminder-sent')).toBeInTheDocument()
      expect(within(rows[0]).queryByTestId('send-reminder')).not.toBeInTheDocument()
      expect(screen.queryAllByTestId('send-reminder')).toHaveLength(0)
    })

    it("tells the teacher why the server refused it", async () => {
      api.listAssignments.mockResolvedValue([summary(1, 'Logaritmi', 1, { done: 3 })])
      api.sendAssignmentReminder.mockRejectedValue(new ApiError(409, 'Nu e nimeni de anunțat: toți elevii au predat tema sau au o excepție.'))
      renderHome()
      await userEvent.click(await screen.findByRole('button', { name: 'Trimite reminder' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Trimite' }))
      await waitFor(() => expect(readToasts()).toHaveLength(1))
      expect(readToasts()[0]).toMatchObject({ tone: 'danger', message: expect.stringContaining('Nu e nimeni de anunțat') })
      expect(screen.getByRole('button', { name: 'Trimite reminder' })).toBeEnabled()
    })
  })

  it('says a class has no students instead of "0 / 0 predate"', async () => {
    api.listAssignments.mockResolvedValue([summary(1, 'Logaritmi', 1, { enrolled: 0, done: 0, notStarted: 0, inProgress: 0 })])
    renderHome()
    const row = await screen.findByTestId('deadline-row')
    expect(row).toHaveTextContent('Niciun elev în clasă')
    expect(row).not.toHaveTextContent('0 / 0')
  })

  it('names the students whose work waits for grading', async () => {
    renderHome()
    const queue = await screen.findByRole('region', { name: 'De corectat' })
    expect(within(queue).getByText('Ana')).toBeInTheDocument()
    expect(within(queue).getByText('Radu')).toBeInTheDocument()
  })

  it('opens each waiting paper straight from the home page', async () => {
    renderHome()
    const queue = await screen.findByRole('region', { name: 'De corectat' })
    expect(within(queue).getByRole('link', { name: /Ana/ })).toHaveAttribute('href', '/admin/grading?attempt=1')
    expect(within(queue).getByRole('link', { name: /Radu/ })).toHaveAttribute('href', '/admin/grading?attempt=2')
  })

  it('opens who handed in from each deadline', async () => {
    renderHome()
    const deadlines = await screen.findByRole('region', { name: 'Termene' })
    expect(within(deadlines).getByRole('link', { name: /Fracții/ })).toHaveAttribute('href', '/admin/assignments?open=1')
    expect(within(deadlines).getByRole('link', { name: /Ecuații/ })).toHaveAttribute('href', '/admin/assignments?open=2')
  })

  it('names who is still missing when only a few students are left', async () => {
    const status = (studentId: number, fullName: string, state: AssignmentStudentStatus['state']): AssignmentStudentStatus => ({
      studentId, fullName, state, submittedAt: null, late: false, score: null, attemptId: null, ownDueAt: null, excused: false,
    })
    api.listAssignments.mockResolvedValue([
      summary(1, 'Fracții', 3, { enrolled: 6, done: 4, inProgress: 1, notStarted: 1 }),
      summary(2, 'Ecuații', 5, { enrolled: 6, done: 5, inProgress: 0, notStarted: 1 }),
    ])
    api.getAssignmentStatus.mockImplementation(async (id: number) =>
      id === 1
        ? [status(1, 'Ana', 'GRADED'), status(2, 'Radu Marin', 'IN_PROGRESS'), status(3, 'Mihai Stan', 'NOT_STARTED')]
        : [status(1, 'Ana', 'SUBMITTED'), status(4, 'Ioana', 'NOT_STARTED')],
    )
    renderHome()

    const rows = await screen.findAllByTestId('deadline-row')
    await waitFor(() => expect(rows[0]).toHaveTextContent('Lipsesc: Radu Marin, Mihai Stan'))
    expect(rows[1]).toHaveTextContent('Lipsește: Ioana')
  })

  it('does not count an excused student as missing: the homework is not theirs to hand in', async () => {
    api.listAssignments.mockResolvedValue([
      summary(1, 'Fracții', 3, { enrolled: 2, done: 1, inProgress: 0, notStarted: 1, excused: 1 }),
    ])
    api.getAssignmentStatus.mockResolvedValue([
      { studentId: 1, fullName: 'Ana', state: 'GRADED', submittedAt: null, late: false, score: 9, attemptId: 7, ownDueAt: null, excused: false },
      { studentId: 2, fullName: 'Radu Marin', state: 'NOT_STARTED', submittedAt: null, late: false, score: null, attemptId: null, ownDueAt: null, excused: false },
      { studentId: 3, fullName: 'Mihai Stan', state: 'NOT_STARTED', submittedAt: null, late: false, score: null, attemptId: null, ownDueAt: null, excused: true },
    ] satisfies AssignmentStudentStatus[])
    renderHome()

    const row = await screen.findByTestId('deadline-row')
    await waitFor(() => expect(row).toHaveTextContent('Lipsește: Radu Marin'))
    expect(row).toHaveTextContent('1 / 2 predate')
    expect(row).not.toHaveTextContent('Mihai Stan')
  })

  it('does not look up the names when many students are still missing', async () => {
    renderHome() // 12 / 20 handed in on both deadlines
    await screen.findAllByTestId('deadline-row')
    await waitFor(() => expect(api.listQuizzes).toHaveBeenCalled())
    expect(api.getAssignmentStatus).not.toHaveBeenCalled()
  })

  it('still shows the deadline when the names cannot be loaded', async () => {
    api.listAssignments.mockResolvedValue([summary(1, 'Fracții', 3, { enrolled: 6, done: 5, inProgress: 1, notStarted: 0 })])
    api.getAssignmentStatus.mockRejectedValue(new Error('down'))
    renderHome()
    const row = await screen.findByTestId('deadline-row')
    await waitFor(() => expect(api.getAssignmentStatus).toHaveBeenCalled())
    expect(row).toHaveTextContent('5 / 6 predate')
    expect(row).not.toHaveTextContent('Lips')
  })

  it('F8: sends an admin who must set up two-step sign-in to Contul meu, without asking for the teacher data', () => {
    auth.value = { user: user({ role: 'ADMIN', fullName: 'Prof Admin', twoFactorSetupRequired: true }), loading: false }
    renderHome()

    expect(screen.getByTestId('welcome')).toHaveTextContent(/Prof Admin$/)
    expect(screen.getByTestId('two-factor-required')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mergi la Contul meu' })).toHaveAttribute('href', '/account')
    expect(screen.queryByText(/TWO_FACTOR/)).not.toBeInTheDocument()
    expect(api.listAttemptsForGrading).not.toHaveBeenCalled()
    expect(api.listAssignments).not.toHaveBeenCalled()
  })

  it('suggests giving homework when no deadline is coming up', async () => {
    api.listAssignments.mockResolvedValue([])
    api.listAttemptsForGrading.mockResolvedValue([])
    renderHome()
    expect(await screen.findByText(/Nicio temă cu termen apropiat/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dă o temă' })).toHaveAttribute('href', '/admin/assignments')
    expect(screen.queryByRole('region', { name: 'De corectat' })).not.toBeInTheDocument()
  })
})

describe('DashboardPage — parent', () => {
  beforeEach(() => {
    auth.value = { user: user({ role: 'PARENT', fullName: 'Maria Parinte' }), loading: false }
    api.getChildAssignments.mockResolvedValue([])
    api.getChildReview.mockResolvedValue({ doneToday: 0, remainingToday: 0, streak: 0, totalCards: 0, mastered: 0, lastReviewOn: null })
    api.getChildWeakSpots.mockResolvedValue([])
  })

  it("says whether each child did today's review, with their streak", async () => {
    api.listMyChildren.mockResolvedValue([
      { id: 4, fullName: 'Ana Student', email: 'ana@x.ro' },
      { id: 5, fullName: 'Radu Nou', email: 'radu@x.ro' },
    ])
    api.getChildProgress.mockResolvedValue([])
    api.getChildAttempts.mockResolvedValue([])
    api.getChildReview.mockImplementation(async (id: number) =>
      id === 4
        ? { doneToday: 5, remainingToday: 0, streak: 4, totalCards: 9, mastered: 2, lastReviewOn: '2026-10-11' }
        : { doneToday: 0, remainingToday: 6, streak: 0, totalCards: 6, mastered: 0, lastReviewOn: null },
    )
    renderHome()

    const cards = await screen.findAllByTestId('child-card')
    expect(within(cards[0]).getByTestId('child-review')).toHaveTextContent('Recapitularea de azi: făcută ✓ · seria 4 zile')
    expect(within(cards[1]).getByTestId('child-review')).toHaveTextContent('Recapitularea de azi: mai are 6 întrebări')
  })

  it("says how much homework each child still has to hand in, and what is overdue", async () => {
    api.listMyChildren.mockResolvedValue([
      { id: 4, fullName: 'Ana Student', email: 'ana@x.ro' },
      { id: 5, fullName: 'Radu Nou', email: 'radu@x.ro' },
    ])
    api.getChildProgress.mockResolvedValue([])
    api.getChildAttempts.mockResolvedValue([])
    api.getChildAssignments.mockImplementation(async (id: number) =>
      id === 4
        ? [
            { ...homework(1, 'Fracții', 'NOT_STARTED'), overdue: true },
            homework(2, 'Ecuații', 'IN_PROGRESS'),
            homework(3, 'Predată', 'GRADED'),
          ]
        : [],
    )
    renderHome()

    const cards = await screen.findAllByTestId('child-card')
    expect(within(cards[0]).getByTestId('child-homework')).toHaveTextContent('2 teme de predat')
    expect(within(cards[0]).getByTestId('child-homework')).toHaveTextContent('1 cu termenul depășit')
    expect(within(cards[1]).getByTestId('child-homework')).toHaveTextContent('Nicio temă de predat')
    expect(api.getChildAssignments).toHaveBeenCalledWith(4)
  })

  it('shows each child with their latest grade and what waits for the teacher', async () => {
    api.listMyChildren.mockResolvedValue([
      { id: 4, fullName: 'Ana Student', email: 'ana@x.ro' },
      { id: 5, fullName: 'Radu Nou', email: 'radu@x.ro' },
    ])
    api.getChildProgress.mockImplementation(async (id: number) => (id === 4 ? [point({})] : []))
    api.getChildAttempts.mockImplementation(async (id: number) =>
      id === 4 ? [attempt({ status: 'SUBMITTED', score: null })] : [],
    )
    renderHome()

    const cards = await screen.findAllByTestId('child-card')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveTextContent('Ana Student')
    expect(cards[0]).toHaveTextContent(/Nota\s*7,55\s*8 \/ 11 puncte/)
    expect(cards[0]).toHaveTextContent('1 test în corectare')
    expect(within(cards[0]).getByRole('link', { name: 'Vezi detalii' })).toHaveAttribute('href', '/parent/children/4')
    expect(cards[1]).toHaveTextContent('Nicio notă încă')
  })

  it("sums up each child's week in plain words: homework handed in, late ones, the chapter to revise first", async () => {
    api.listMyChildren.mockResolvedValue([{ id: 4, fullName: 'Ana Student', email: 'ana@x.ro' }])
    api.getChildProgress.mockResolvedValue([])
    api.getChildAttempts.mockResolvedValue([
      attempt({ attemptId: 11, submittedAt: inDays(-2) }),
      attempt({ attemptId: 12, submittedAt: inDays(-1) }),
    ])
    api.getChildAssignments.mockResolvedValue([
      { ...homework(1, 'Fracții', 'GRADED'), attemptId: 11 },
      { ...homework(2, 'Ecuații', 'SUBMITTED'), attemptId: 12, late: true },
    ])
    api.getChildWeakSpots.mockResolvedValue([
      { chapterId: 1, code: 'A1', title: 'Numere reale', percent: 30, questions: 4, recentWrong: 0, recentAnswered: 0, sureWrong: 0,
        lastAnsweredAt: null, lessonChapterId: 1, lessonSectionId: null, ready: true, gradeGain: 0.6 },
    ])
    renderHome()

    const week = await screen.findByTestId('child-week')
    expect(week).toHaveTextContent('2 teme predate, 1 cu întârziere.')
    expect(week).toHaveTextContent('De recapitulat întâi: Numere reale (30% corect)')
  })

  it("says a quiet week plainly, and leaves the chapter out when the map cannot be loaded", async () => {
    api.listMyChildren.mockResolvedValue([{ id: 4, fullName: 'Ana Student', email: 'ana@x.ro' }])
    api.getChildProgress.mockResolvedValue([])
    api.getChildAttempts.mockResolvedValue([])
    api.getChildWeakSpots.mockRejectedValue(new Error('down'))
    renderHome()

    const week = await screen.findByTestId('child-week')
    expect(week).toHaveTextContent('Nicio temă predată în ultimele 7 zile.')
    expect(week).not.toHaveTextContent('De recapitulat')
  })

  it('tells the parent when part of the child data failed to load, and retries on click', async () => {
    api.listMyChildren.mockResolvedValue([{ id: 4, fullName: 'Ana Student', email: 'ana@x.ro' }])
    api.getChildProgress.mockResolvedValue([])
    api.getChildAttempts.mockResolvedValue([])
    api.getChildWeakSpots.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([])
    renderHome()

    expect(await screen.findByText(/O parte din date nu s-a încărcat/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }))
    await waitFor(() => expect(api.getChildWeakSpots).toHaveBeenCalledTimes(2))
    expect(screen.queryByText(/O parte din date nu s-a încărcat/)).not.toBeInTheDocument()
  })

  it('explains what to do when no child is linked yet', async () => {
    api.listMyChildren.mockResolvedValue([])
    renderHome()
    expect(await screen.findByText(/Cere profesorului să te lege de copilul tău/)).toBeInTheDocument()
  })
})

describe('DashboardPage — student review', () => {
  beforeEach(() => {
    auth.value = { user: user({}), loading: false }
    api.getMyAssignments.mockResolvedValue([])
    api.getMyAttempts.mockResolvedValue([])
    api.getMyProgress.mockResolvedValue([])
  })

  it("invites the student to today's review", async () => {
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 0, remainingToday: 6, streak: 2, totalCards: 9, mastered: 0, questions: [] })
    renderHome()

    const card = await screen.findByTestId('home-review')
    expect(card).toHaveTextContent('6 întrebări de recapitulat azi')
    expect(card).toHaveTextContent('seria 2 zile')
    expect(within(card).getByRole('link', { name: 'Începe recapitularea' })).toHaveAttribute('href', '/review')
  })

  it('shows no review card once today is done', async () => {
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 4, remainingToday: 0, streak: 5, totalCards: 9, mastered: 0, questions: [] })
    renderHome()
    await homeLoaded()
    expect(screen.queryByTestId('home-review')).not.toBeInTheDocument()
    expect(screen.queryByText('Gata pe azi ✓')).not.toBeInTheDocument()
  })

  it('shows nothing before the student has any question to review', async () => {
    api.getReviewToday.mockResolvedValue({ limit: 10, doneToday: 0, remainingToday: 0, streak: 0, totalCards: 0, mastered: 0, questions: [] })
    renderHome()
    await screen.findByText(/Nicio temă de făcut/)
    expect(screen.queryByTestId('home-review')).not.toBeInTheDocument()
  })
})
