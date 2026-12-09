import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentHome } from '@/components/home/StudentHome'
import type { ReviewToday, StudentAssignment, User } from '@/lib/api'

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
