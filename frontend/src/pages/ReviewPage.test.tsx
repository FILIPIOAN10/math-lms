import { act, screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import { focusManager } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReviewPage } from '@/pages/ReviewPage'
import { ApiError, type ReviewToday } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getReviewToday: vi.fn(), answerReview: vi.fn(), getReviewExtra: vi.fn(), answerReviewExtra: vi.fn(),
  getGamification: vi.fn(), getDailyProblem: vi.fn(), finishDailyProblem: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const question = (itemId: number, statement: string, box = 1) => ({
  itemId, quizTitle: 'Fracții — exersare', statement, box,
  options: [{ id: itemId * 10, position: 0, text: 'corect' }, { id: itemId * 10 + 1, position: 1, text: 'greșit' }],
})
const today = (over: Partial<ReviewToday> = {}): ReviewToday => ({
  limit: 10, doneToday: 0, remainingToday: 2, streak: 3, totalCards: 8, mastered: 1,
  questions: [question(1, 'Cât face 1+1?'), question(2, 'Cât face 2+2?', 2)], ...over,
})

const problem = {
  id: 7, itemId: null, again: false, chapter: null, statement: 'Un preț crește cu 10%.', image: null, points: null,
  solution: 'Calculăm $20$\nRăspuns: 220 lei', parts: [], hints: [],
}

function renderPage() {
  return renderWithQuery(
    <MemoryRouter>
      <ReviewPage />
    </MemoryRouter>,
  )
}

describe('ReviewPage', () => {
  beforeEach(() => {
    api.getReviewToday.mockReset().mockResolvedValue(today())
    api.answerReview.mockReset()
    api.getReviewExtra.mockReset()
    api.answerReviewExtra.mockReset()
    api.getGamification.mockReset().mockRejectedValue(new Error('off'))
    api.getDailyProblem.mockReset().mockResolvedValue({ doneToday: false, problem: null })
    api.finishDailyProblem.mockReset().mockResolvedValue(undefined)
  })

  describe('„Problema zilei”', () => {
    const noGrile = { doneToday: 2, remainingToday: 0, questions: [] }

    it('is asked for only once the grile of the day are done', async () => {
      renderPage()
      expect(await screen.findByText('Cât face 1+1?')).toBeInTheDocument()
      expect(api.getDailyProblem).not.toHaveBeenCalled()
    })

    it('ends the day: the page says it waits, then that everything is done, and reads the goal again', async () => {
      api.getReviewToday.mockResolvedValue(today(noGrile))
      api.getDailyProblem.mockResolvedValue({ doneToday: false, problem })
      renderPage()

      const card = await screen.findByTestId('daily-problem')
      expect(screen.getByText(/Grilele de azi sunt gata! 🎉 Mai ai problema de mai sus\./)).toBeInTheDocument()
      expect(screen.queryByText(/Gata pe azi!/)).not.toBeInTheDocument()
      const goalReads = api.getGamification.mock.calls.length
      await userEvent.click(within(card).getByRole('button', { name: 'Arată baremul' }))
      await userEvent.click(within(card).getByRole('button', { name: 'Bifează tot' }))
      await userEvent.click(within(card).getByRole('button', { name: 'Gata, mi-a ieșit toată' }))

      expect(await screen.findByText('Gata pe azi! 🎉 Revino mâine pentru următoarele.')).toBeInTheDocument()
      expect(api.finishDailyProblem).toHaveBeenCalledWith(7, 'CORRECT')
      expect(api.getGamification.mock.calls.length).toBeGreaterThan(goalReads)
    })

    it('keeps its ticks while "Încă 5" is on screen', async () => {
      api.getReviewToday.mockResolvedValue(today(noGrile))
      api.getDailyProblem.mockResolvedValue({ doneToday: false, problem })
      api.getReviewExtra.mockResolvedValue([question(3, 'Cât face 3+3?')])
      api.answerReviewExtra.mockResolvedValue({
        correct: true, correctOptionId: 30, solution: null, boxBefore: 1, boxAfter: 1, nextDueOn: '2026-10-14',
      })
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Arată baremul' }))
      await userEvent.click(screen.getByRole('checkbox', { name: 'Răspuns: 220 lei' }))

      await userEvent.click(screen.getByRole('button', { name: 'Încă 5 întrebări' }))
      expect(await screen.findByText('Cât face 3+3?')).toBeInTheDocument()
      expect(screen.getByTestId('daily-problem')).not.toBeVisible()
      await userEvent.click(screen.getByLabelText('a) corect'))
      await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Termină' }))

      expect(screen.getByTestId('daily-problem')).toBeVisible()
      expect(screen.getByRole('checkbox', { name: 'Răspuns: 220 lei' })).toBeChecked()
    })

    it('done earlier today, the day is done even without any grilă', async () => {
      api.getReviewToday.mockResolvedValue(today({ ...noGrile, doneToday: 0 }))
      api.getDailyProblem.mockResolvedValue({ doneToday: true, problem: null })
      renderPage()
      expect(await screen.findByText(/Gata pe azi!/)).toBeInTheDocument()
    })

    it('that cannot be loaded takes nothing else away, and can be tried again', async () => {
      api.getReviewToday.mockResolvedValue(today(noGrile))
      api.getDailyProblem.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ doneToday: false, problem })
      renderPage()

      const note = await screen.findByTestId('daily-problem-failed')
      expect(screen.getByText(/Gata pe azi!/)).toBeInTheDocument()
      await userEvent.click(within(note).getByRole('button', { name: 'Încearcă din nou' }))
      expect(await screen.findByTestId('daily-problem')).toBeInTheDocument()
      expect(screen.queryByTestId('daily-problem-failed')).not.toBeInTheDocument()
    })
  })

  it('with a daily goal shows its bar and reads it again after a stored answer', async () => {
    api.getGamification
      .mockResolvedValueOnce({ badges: [], dailyGoal: { kind: 'QUESTIONS', target: 10, done: 4, reached: false } })
      .mockResolvedValue({ badges: [], dailyGoal: { kind: 'QUESTIONS', target: 10, done: 5, reached: false } })
    api.answerReview.mockResolvedValue({
      correct: true, correctOptionId: 10, solution: null, boxBefore: 1, boxAfter: 2, nextDueOn: '2026-10-14',
    })
    renderPage()

    expect(await screen.findByTestId('goal-bar')).toHaveTextContent('4 din 10 întrebări azi')
    await userEvent.click(await screen.findByLabelText('a) corect'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
    await waitFor(() => expect(screen.getByTestId('goal-bar')).toHaveTextContent('5 din 10 întrebări azi'))
  })

  it('keeps the queue on screen after an answer and a return to the tab: the question is not swapped under the student', async () => {
    api.answerReview.mockResolvedValue({
      correct: true, correctOptionId: 10, solution: null, boxBefore: 1, boxAfter: 2, nextDueOn: '2026-10-14',
    })
    const { client } = renderPage()
    await userEvent.click(await screen.findByLabelText('a) corect'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
    expect(await screen.findByTestId('review-feedback')).toHaveTextContent('Revine pe 14 oct.')

    // what a save does to the cache, then the student comes back to the tab
    await act(async () => {
      await client.invalidateQueries({ refetchType: 'none' })
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    focusManager.setFocused(undefined)

    expect(api.getReviewToday).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('review-feedback')).toBeInTheDocument()
    expect(screen.getByText('Cât face 1+1?')).toBeInTheDocument()
  })

  it('shows today, the streak and the first question with where it is in the boxes', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { level: 1, name: 'Recapitulare' })).toBeInTheDocument()
    expect(await screen.findByTestId('review-stats')).toHaveTextContent('Azi: 0 / 2')
    expect(screen.getByTestId('review-stats')).toHaveTextContent('Seria: 3 zile')
    expect(screen.getByTestId('review-stats')).toHaveTextContent('Stăpânite: 1 din 8')
    expect(screen.getByText('Cât face 1+1?')).toBeInTheDocument()
    expect(screen.getByText('Întrebarea 1 din 2')).toBeInTheDocument()
  })

  it('checks an answer, explains it, says where the question goes next, then moves on', async () => {
    api.answerReview.mockResolvedValue({
      correct: false, correctOptionId: 10, solution: 'Doi.', boxBefore: 1, boxAfter: 1, nextDueOn: '2026-10-12',
    })
    renderPage()

    await userEvent.click(await screen.findByLabelText('b) greșit'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))

    await waitFor(() => expect(api.answerReview).toHaveBeenCalledWith(1, 11, null))
    // A second try is offered first; giving up shows the answer at once.
    await userEvent.click(await screen.findByRole('button', { name: 'Arată răspunsul' }))
    const feedback = await screen.findByTestId('review-feedback')
    expect(feedback).toHaveTextContent('Greșit')
    expect(feedback).toHaveTextContent('Doi.')
    expect(feedback).toHaveTextContent('Revine pe 12 oct.')
    expect(screen.getByText('corect').closest('label')).toHaveTextContent('(răspunsul corect)')

    await userEvent.click(screen.getByRole('button', { name: 'Următoarea' }))
    expect(screen.getByText('Cât face 2+2?')).toBeInTheDocument()
  })

  it('keeps the test title back until the answer is shown, so it cannot name the method', async () => {
    api.answerReview.mockResolvedValue({
      correct: true, correctOptionId: 10, solution: null, boxBefore: 1, boxAfter: 2, nextDueOn: '2026-10-14',
    })
    renderPage()

    await userEvent.click(await screen.findByLabelText('a) corect'))
    expect(screen.queryByText('Fracții — exersare')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
    expect(await screen.findByText('Fracții — exersare')).toBeInTheDocument()
  })

  it('after a wrong answer says what to revise and opens the lesson in another tab', async () => {
    api.answerReview.mockResolvedValue({
      correct: false, correctOptionId: 10, solution: 'Doi.', boxBefore: 1, boxAfter: 1, nextDueOn: '2026-10-12',
      enChapter: { id: 16, code: 'G1', title: 'Segmente', ready: true, revisionTopic: 'simetrie și segmente' },
    })
    renderPage()

    await userEvent.click(await screen.findByLabelText('b) greșit'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Arată răspunsul' }))

    expect(await screen.findByTestId('revision-note')).toHaveTextContent('Dacă vrei să recapitulezi noțiunile despre simetrie și segmente:')
    const lesson = screen.getByRole('link', { name: /Vezi lecția: G1 Segmente/ })
    expect(lesson).toHaveAttribute('href', '/capitole/16?test=%2F&fila=noua')
    expect(lesson).toHaveAttribute('target', '_blank')
  })

  it('reveals the teacher hints one at a time, and none once the answer is shown', async () => {
    api.getReviewToday.mockResolvedValue(today({
      questions: [{ ...question(1, 'Cât face 1+1?'), hints: ['Numără pe degete.', 'Unu și încă unu.'] }],
    }))
    api.answerReview.mockResolvedValue({
      correct: true, correctOptionId: 10, solution: null, boxBefore: 1, boxAfter: 2, nextDueOn: '2026-10-14',
    })
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Arată indiciul 1 din 2' }))
    expect(screen.getByText('Numără pe degete.')).toBeInTheDocument()
    expect(screen.queryByText('Unu și încă unu.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Arată indiciul 2 din 2' }))
    expect(screen.getByText('Unu și încă unu.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Arată indiciul/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByLabelText('a) corect'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
    expect(await screen.findByTestId('review-feedback')).toHaveTextContent('Corect!')
    expect(screen.queryByTestId('review-hints')).not.toBeInTheDocument()
  })

    it('celebrates when today is done', async () => {
    api.getReviewToday
      .mockResolvedValueOnce(today({ questions: [question(1, 'Cât face 1+1?')], remainingToday: 1 }))
      .mockResolvedValueOnce(today({ questions: [], remainingToday: 0, doneToday: 1, streak: 4 }))
    api.answerReview.mockResolvedValue({
      correct: true, correctOptionId: 10, solution: null, boxBefore: 1, boxAfter: 2, nextDueOn: '2026-10-14',
    })
    renderPage()

    await userEvent.click(await screen.findByLabelText('a) corect'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
    expect(await screen.findByTestId('review-feedback')).toHaveTextContent('Revine pe')
    await userEvent.click(screen.getByRole('button', { name: 'Termină' }))

    expect(await screen.findByText(/Gata pe azi/)).toBeInTheDocument()
    expect(screen.getByTestId('review-stats')).toHaveTextContent('Seria: 4 zile')
  })

  it('offers five more once today is done, answered without moving anything, until none are left', async () => {
    api.getReviewToday.mockResolvedValue(today({ questions: [], remainingToday: 0, doneToday: 10 }))
    api.getReviewExtra
      .mockResolvedValueOnce([question(7, 'Cât face 3+3?', 2)])
      .mockResolvedValueOnce([])
    api.answerReviewExtra.mockResolvedValue({
      correct: true, correctOptionId: 70, solution: null, boxBefore: 2, boxAfter: 2, nextDueOn: '2026-10-14',
    })
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Încă 5 întrebări' }))
    expect(api.getReviewExtra).toHaveBeenCalledWith([])
    expect(await screen.findByText('Cât face 3+3?')).toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('a) corect'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))

    expect(api.answerReviewExtra).toHaveBeenCalledWith(7, 70)
    expect(api.answerReview).not.toHaveBeenCalled()
    expect(await screen.findByTestId('review-feedback')).toHaveTextContent('Exersare în plus')
    expect(screen.getByTestId('review-stats')).toHaveTextContent('Azi: 10 / 10') // not counted as today's
    await userEvent.click(screen.getByRole('button', { name: 'Termină' }))

    await userEvent.click(await screen.findByRole('button', { name: 'Încă 5' }))
    expect(api.getReviewExtra).toHaveBeenLastCalledWith([7])
    expect(await screen.findByTestId('review-extra-none')).toHaveTextContent('Ai trecut prin toate întrebările tale')
    expect(screen.queryByTestId('review-extra')).not.toBeInTheDocument()
  })

  it('explains where questions come from when there are none yet', async () => {
    api.getReviewToday.mockResolvedValue(today({ questions: [], remainingToday: 0, totalCards: 0, streak: 0, mastered: 0 }))
    renderPage()
    expect(await screen.findByText(/apar aici după ce exersezi sau predai un test/)).toBeInTheDocument()
  })

  it('says nothing is due when the student is up to date', async () => {
    api.getReviewToday.mockResolvedValue(today({ questions: [], remainingToday: 0 }))
    renderPage()
    expect(await screen.findByText(/Nimic de recapitulat azi/)).toBeInTheDocument()
  })

  it("shows the server's reason and reloads when an answer is refused", async () => {
    api.answerReview.mockRejectedValue(new ApiError(409, 'Întrebarea nu e de recapitulat azi.'))
    renderPage()

    await userEvent.click(await screen.findByLabelText('a) corect'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Întrebarea nu e de recapitulat azi.')
    await waitFor(() => expect(api.getReviewToday).toHaveBeenCalledTimes(2))
  })

  it('needs a choice before checking', async () => {
    renderPage()
    const card = await screen.findByTestId('review-card')
    expect(within(card).getByRole('button', { name: 'Verifică' })).toBeDisabled()
  })
  it('sends how sure the student said they were, and says why a guessed right answer comes back', async () => {
    api.answerReview.mockResolvedValue({
      correct: true, correctOptionId: 10, solution: null, boxBefore: 2, boxAfter: 2, nextDueOn: '2026-10-15',
    })
    renderPage()

    await userEvent.click(await screen.findByLabelText('a) corect'))
    const tap = within(screen.getByTestId('confidence-tap'))
    await userEvent.click(tap.getByRole('button', { name: 'Am ghicit' }))
    expect(tap.getByRole('button', { name: 'Am ghicit' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))

    await waitFor(() => expect(api.answerReview).toHaveBeenCalledWith(1, 10, 'GUESS'))
    expect(await screen.findByTestId('review-guessed')).toHaveTextContent('rămâne în aceeași cutie')
    // The tap belongs to one question: gone once checked, and clean again on the next one.
    expect(screen.queryByTestId('confidence-tap')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Următoarea' }))
    expect(within(screen.getByTestId('confidence-tap')).getByRole('button', { name: 'Am ghicit' }))
      .toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the calibration line only once there are enough sure answers', async () => {
    api.getReviewToday.mockResolvedValue(today({ calibration: { sure: 10, sureCorrect: 8 } }))
    renderPage()
    expect(await screen.findByTestId('review-calibration')).toHaveTextContent('ai avut dreptate la 8 din 10')
  })

  it('when today cannot be loaded, says so and tries again in place', async () => {
    api.getReviewToday
      .mockRejectedValueOnce(new ApiError(503, 'Serverul nu răspunde.'))
      .mockResolvedValue(today())
    renderPage()

    expect(await screen.findByTestId('error-state')).toHaveTextContent('Serverul nu răspunde.')
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }))
    expect(await screen.findByText('Cât face 1+1?')).toBeInTheDocument()
    expect(screen.queryByTestId('error-state')).not.toBeInTheDocument()
    expect(api.getReviewToday).toHaveBeenCalledTimes(2)
  })

  it('a refresh that fails after an answer keeps the page and offers to try again', async () => {
    api.answerReview.mockRejectedValue(new ApiError(409, 'Întrebarea nu e de recapitulat azi.'))
    api.getReviewToday
      .mockResolvedValueOnce(today())
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(today({ questions: [question(2, 'Cât face 2+2?', 2)], remainingToday: 1, doneToday: 1 }))
    renderPage()

    await userEvent.click(await screen.findByLabelText('a) corect'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
    const note = await screen.findByTestId('stale-note')
    expect(screen.getByTestId('review-stats')).toBeInTheDocument() // what was loaded stays
    await userEvent.click(within(note).getByRole('button', { name: 'Încearcă din nou' }))
    expect(await screen.findByText('Cât face 2+2?')).toBeInTheDocument()
    expect(screen.queryByTestId('stale-note')).not.toBeInTheDocument()
  })

  it('says plainly that "Încă 5" does not count for the daily goal, and counts it apart', async () => {
    api.getReviewToday.mockResolvedValue(today({ questions: [], remainingToday: 0, doneToday: 10 }))
    api.getGamification.mockResolvedValue({ badges: [], dailyGoal: { kind: 'QUESTIONS', target: 10, done: 10, reached: true } })
    api.getReviewExtra.mockResolvedValue([question(7, 'Cât face 3+3?', 2)])
    api.answerReviewExtra.mockResolvedValue({
      correct: true, correctOptionId: 70, solution: null, boxBefore: 2, boxAfter: 2, nextDueOn: '2026-10-14',
    })
    renderPage()

    expect(await screen.findByTestId('review-extra')).toHaveTextContent('Nu intră în obiectivul zilnic')
    await userEvent.click(screen.getByRole('button', { name: 'Încă 5 întrebări' }))
    expect(await screen.findByTestId('review-extra-note')).toHaveTextContent('nu intră în obiectivul zilnic')
    await userEvent.click(screen.getByLabelText('a) corect'))
    await userEvent.click(screen.getByRole('button', { name: 'Verifică' }))
    await screen.findByTestId('review-feedback')
    expect(api.getGamification).toHaveBeenCalledTimes(1) // the goal is not re-read: nothing of it moved
    await userEvent.click(screen.getByRole('button', { name: 'Termină' }))

    expect(await screen.findByTestId('review-extra-done')).toHaveTextContent('Ai mai exersat 1 întrebare în plus')
    expect(screen.queryByTestId('review-extra-note')).not.toBeInTheDocument()
  })

  it('does not ask how sure in "Încă 5", which stores nothing', async () => {
    api.getReviewToday.mockResolvedValue(today({ remainingToday: 0, doneToday: 10, questions: [] }))
    api.getReviewExtra.mockResolvedValue([question(5, 'Cât face 5+5?')])
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Încă 5 întrebări' }))
    expect(await screen.findByText('Cât face 5+5?')).toBeInTheDocument()
    expect(screen.queryByTestId('confidence-tap')).not.toBeInTheDocument()
  })
})
