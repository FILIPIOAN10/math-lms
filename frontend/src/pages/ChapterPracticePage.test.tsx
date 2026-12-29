import { act, screen, within } from '@testing-library/react'
import { focusManager } from '@tanstack/react-query'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChapterPracticePage } from '@/pages/ChapterPracticePage'
import { type ChapterPractice, type ReviewQuestion } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getChapterPractice: vi.fn(),
  answerChapterPractice: vi.fn(),
  markStudyPlanStep: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const question = (itemId: number): ReviewQuestion => ({
  itemId, quizTitle: 'Simulare EN', statement: `Cât face ${itemId} + 1?`, box: 0, image: null,
  options: [{ id: itemId * 10, position: 0, text: `${itemId + 1}` }, { id: itemId * 10 + 1, position: 1, text: '0' }],
})

const practice = (questions: ReviewQuestion[], over: Partial<ChapterPractice> = {}): ChapterPractice => ({
  chapterId: 4, code: 'A4', title: 'Fracții', available: questions.length, questions, ...over,
})

function renderPage(url = '/capitole/4/exersare') {
  return renderWithQuery(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/capitole/:id/exersare" element={<ChapterPracticePage />} />
        <Route path="/quizzes/:id/take" element={<p>Pagina testului</p>} />
        <Route path="/plan" element={<p>Pagina planului</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ChapterPracticePage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.markStudyPlanStep.mockResolvedValue(undefined)
  })

  const right = (itemId: number) => ({ correct: true, correctOptionId: itemId * 10, solution: null, mistake: null })
  const wrong = (itemId: number) => ({ correct: false, correctOptionId: itemId * 10, solution: null, mistake: null })

  /** Answers the question on screen on the first try: its right option (text itemId + 1) or the wrong one ("0"). */
  async function answer(user: ReturnType<typeof userEvent.setup>, itemId: number, correct: boolean, last: boolean) {
    await user.click(screen.getByRole('radio', { name: correct ? new RegExp(String(itemId + 1)) : /0/ }))
    await user.click(screen.getByRole('button', { name: 'Verifică' }))
    if (!correct) {
      // One more try is offered; it never counts, so take the right one and move on.
      await user.click(await screen.findByRole('radio', { name: new RegExp(String(itemId + 1)) }))
      await user.click(screen.getByRole('button', { name: 'Verifică din nou' }))
    }
    await user.click(await screen.findByRole('button', { name: last ? 'Vezi cum ai mers' : 'Următoarea' }))
  }

  it('always has the way back to the lesson, and to the test when it came from one', async () => {
    const user = userEvent.setup()
    api.getChapterPractice.mockResolvedValue(practice([question(1)]))
    renderPage('/capitole/4/exersare?test=%2Fquizzes%2F7%2Ftake')

    const back = await screen.findByRole('navigation', { name: 'Înapoi' })
    expect(within(back).getByRole('link', { name: '← Înapoi la lecție' })).toHaveAttribute('href', '/capitole/4?test=%2Fquizzes%2F7%2Ftake')
    await user.click(within(back).getByRole('button', { name: '← Înapoi la test' }))
    expect(await screen.findByText('Pagina testului')).toBeInTheDocument()
  })

  it('has no "Înapoi la test" when opened from the lesson list', async () => {
    api.getChapterPractice.mockResolvedValue(practice([question(1)]))
    renderPage()

    const back = await screen.findByRole('navigation', { name: 'Înapoi' })
    expect(within(back).getByRole('link', { name: '← Înapoi la lecție' })).toHaveAttribute('href', '/capitole/4')
    expect(screen.queryByTestId('back-to-test')).not.toBeInTheDocument()
  })

  it('keeps the round on screen after a save and a return to the tab: the grile are not swapped under the student', async () => {
    const user = userEvent.setup()
    api.getChapterPractice.mockResolvedValue(practice([question(1), question(2)]))
    api.answerChapterPractice.mockResolvedValue(right(1))
    const { client } = renderPage()
    expect(await screen.findByText('Întrebarea 1 din 2')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /2/ }))
    await user.click(screen.getByRole('button', { name: 'Verifică' }))
    expect(await screen.findByTestId('practice-feedback')).toBeInTheDocument()

    // what a save does to the cache, then the student comes back to the tab
    await act(async () => {
      await client.invalidateQueries({ refetchType: 'none' })
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    focusManager.setFocused(undefined)

    expect(api.getChapterPractice).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('practice-feedback')).toBeInTheDocument()
    expect(screen.getByText('Întrebarea 1 din 2')).toBeInTheDocument()
  })

  it('checks each grilă at once, with the solution, and ends with how it went', async () => {
    const user = userEvent.setup()
    api.getChapterPractice.mockResolvedValue(practice([question(1), question(2)]))
    api.answerChapterPractice
      .mockResolvedValueOnce({ correct: false, correctOptionId: 10, solution: '1 + 1 = 2', mistake: null })
      .mockResolvedValueOnce({ correct: true, correctOptionId: 20, solution: null, mistake: null })
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Exersează: A4 · Fracții' })).toBeInTheDocument()
    expect(screen.getByText('Întrebarea 1 din 2')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /0/ }))
    await user.click(screen.getByRole('button', { name: 'Verifică' }))
    expect(api.answerChapterPractice).toHaveBeenCalledWith(4, 1, 11)
    // Wrong: one more try before the answer is shown; the right option is not marked yet.
    expect(await screen.findByTestId('practice-retry')).toHaveTextContent('Mai încearcă o dată')
    expect(screen.queryByTestId('practice-feedback')).not.toBeInTheDocument()
    expect(screen.queryByText('(răspunsul corect)')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /0/ })).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: /2/ }))
    await user.click(screen.getByRole('button', { name: 'Verifică din nou' }))
    const feedback = await screen.findByTestId('practice-feedback')
    expect(feedback).toHaveTextContent('Corect, din a doua încercare')
    expect(feedback).toHaveTextContent('Rezolvare')
    expect(api.answerChapterPractice).toHaveBeenCalledTimes(1) // the second try is checked here, never sent

    await user.click(screen.getByRole('button', { name: 'Următoarea' }))
    await user.click(screen.getByRole('radio', { name: /3/ }))
    await user.click(screen.getByRole('button', { name: 'Verifică' }))
    await user.click(await screen.findByRole('button', { name: 'Vezi cum ai mers' }))

    const done = screen.getByTestId('practice-done')
    expect(done).toHaveTextContent('Ai răspuns corect la 1 din 2.')
    expect(within(done).getByRole('link', { name: 'Înapoi la capitol' })).toHaveAttribute('href', '/capitole/4')
  })

  describe('from the plan', () => {
    it('ticks the practice after two rounds, the second with the next grile, and leads on to the mini test', async () => {
      const user = userEvent.setup()
      // More grile than one round holds: the step is two rounds.
      api.getChapterPractice.mockResolvedValue(practice([question(1)], { available: 7 }))
      api.answerChapterPractice.mockResolvedValue(right(1))
      renderPage('/capitole/4/exersare?test=%2Fplan')

      expect(await screen.findByRole('button', { name: '← Înapoi la plan' })).toBeInTheDocument()
      expect(api.getChapterPractice).toHaveBeenCalledWith(4, 0)
      await answer(user, 1, true, true)
      expect(screen.getByTestId('practice-plan-step')).toHaveTextContent('Încă o rundă și exersarea din plan e gata.')
      expect(api.markStudyPlanStep).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Încă o rundă' }))
      await screen.findByRole('radio', { name: /2/ })
      expect(api.getChapterPractice).toHaveBeenLastCalledWith(4, 1)
      await answer(user, 1, true, true)

      expect(api.markStudyPlanStep).toHaveBeenCalledWith(4, 'PRACTICE')
      const done = screen.getByTestId('practice-done')
      expect(within(done).getByTestId('practice-plan-step'))
        .toHaveTextContent('Urmează mini-testul: o rundă, cel puțin 4 din 5 corecte.')
      expect(within(done).getByRole('link', { name: 'Începe mini-testul' }))
        .toHaveAttribute('href', '/capitole/4/exersare?pas=mini-test&test=%2Fplan')
      await user.click(within(done).getByRole('button', { name: 'Înapoi la plan' }))
      expect(await screen.findByText('Pagina planului')).toBeInTheDocument()
    })

    it('needs one round when all the grile of the chapter fit in it: a second would bring the same ones', async () => {
      const user = userEvent.setup()
      api.getChapterPractice.mockResolvedValue(practice([question(1), question(2)]))
      api.answerChapterPractice.mockImplementation(async (_chapterId: number, itemId: number) => right(itemId))
      renderPage('/capitole/4/exersare?test=%2Fplan')

      await screen.findByRole('radio', { name: /2/ })
      await answer(user, 1, true, false)
      await answer(user, 2, true, true)

      expect(api.markStudyPlanStep).toHaveBeenCalledWith(4, 'PRACTICE')
      expect(screen.getByTestId('practice-plan-step'))
        .toHaveTextContent('Exersarea din plan e gata. Urmează mini-testul: o rundă, cel puțin 2 din 2 corecte.')
      expect(screen.getByRole('link', { name: 'Începe mini-testul' })).toBeInTheDocument()
    })

    it('turns the practice into the mini test from zero, on the same page', async () => {
      const user = userEvent.setup()
      api.getChapterPractice.mockResolvedValue(practice([question(1)]))
      api.answerChapterPractice.mockResolvedValue(right(1))
      renderPage('/capitole/4/exersare?test=%2Fplan')

      await screen.findByRole('radio', { name: /2/ })
      await answer(user, 1, true, true)
      await user.click(screen.getByRole('link', { name: 'Începe mini-testul' }))

      expect(await screen.findByRole('heading', { name: 'Mini-test: A4 · Fracții' })).toBeInTheDocument()
      expect(await screen.findByTestId('mini-test-goal')).toHaveTextContent('cel puțin 1 din 1 corecte din prima. Până acum: 0.')
    })
  })

  describe('the mini test', () => {
    it('is passed with 4 in 5 right on the first try, and ticks the chapter in the plan', async () => {
      const user = userEvent.setup()
      const five = [1, 2, 3, 4, 5]
      api.getChapterPractice.mockResolvedValue(practice(five.map(question)))
      five.forEach((id) => api.answerChapterPractice.mockResolvedValueOnce(id === 3 ? wrong(id) : right(id)))
      renderPage('/capitole/4/exersare?pas=mini-test&test=%2Fplan')

      expect(await screen.findByRole('heading', { name: 'Mini-test: A4 · Fracții' })).toBeInTheDocument()
      expect(screen.getByTestId('mini-test-goal')).toHaveTextContent('Ca să treci: cel puțin 4 din 5 corecte din prima.')
      for (const id of five) await answer(user, id, id !== 3, id === 5)

      const done = screen.getByTestId('mini-test-done')
      expect(done).toHaveTextContent('Mini-test trecut: 4 din 5 corecte.')
      expect(done).toHaveTextContent('Capitolul e bifat în plan.')
      expect(api.markStudyPlanStep).toHaveBeenCalledWith(4, 'MINI_TEST')
      await user.click(within(done).getByRole('button', { name: 'Înapoi la plan' }))
      expect(await screen.findByText('Pagina planului')).toBeInTheDocument()
    })

    it('is not passed with a second try: nothing is ticked, and the way on is more practice', async () => {
      const user = userEvent.setup()
      api.getChapterPractice.mockResolvedValue(practice([question(1), question(2)]))
      api.answerChapterPractice.mockResolvedValueOnce(right(1)).mockResolvedValueOnce(wrong(2))
      renderPage('/capitole/4/exersare?pas=mini-test&test=%2Fplan')

      await screen.findByTestId('mini-test-goal')
      await answer(user, 1, true, false)
      await answer(user, 2, false, true)

      const done = screen.getByTestId('mini-test-done')
      expect(done).toHaveTextContent('1 din 2 corecte: pentru mini-test îți trebuie cel puțin 2.')
      expect(api.markStudyPlanStep).not.toHaveBeenCalled()
      expect(within(done).getByRole('link', { name: 'Exersează' })).toHaveAttribute('href', '/capitole/4/exersare?test=%2Fplan')
      expect(within(done).getByRole('button', { name: 'Încearcă din nou' })).toBeInTheDocument()
    })
  })

  it('says when the chapter has nothing to practise yet, and why', async () => {
    api.getChapterPractice.mockResolvedValue(practice([]))
    renderPage()

    const empty = await screen.findByTestId('practice-empty')
    expect(empty).toHaveTextContent('după ce predai un test cu întrebări din el')
    expect(within(empty).getByRole('link', { name: 'Înapoi la capitol' })).toHaveAttribute('href', '/capitole/4')
  })
})
