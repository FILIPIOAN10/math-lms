import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GradeByItem } from '@/components/GradeByItem'
import { ApiError, type AdminAttemptDetail, type AdminItemReview } from '@/lib/api'

const item = (itemId: number, over: Partial<AdminItemReview> = {}): AdminItemReview => ({
  itemId, position: itemId, type: 'OPEN', statement: `Enunț ${itemId}`, points: 5, barem: `Barem ${itemId}`,
  selectedOptionText: null, correctOptionText: null, correct: null, awardedPoints: null, photoUploaded: true, photoIds: [41],
  teacherComment: null, ...over,
})

// Each paper: a grilă first (auto-graded), then two open questions — shown to students as "Subiectul 2" and "3".
function paper(attemptId: number, studentName: string, points: [number | null, number | null] = [null, null]): AdminAttemptDetail {
  return {
    attemptId, quizTitle: 'Simulare EN', studentName, status: 'SUBMITTED', submittedAt: '2026-10-11T10:00:00Z',
    score: null, maxScore: 12, teacherComment: null, attemptsAllowed: null, attemptsUsed: 1,
    items: [
      item(1, { type: 'SINGLE_CHOICE', points: 2, awardedPoints: 2, correct: true, photoUploaded: false, photoIds: [] }),
      item(2, { awardedPoints: points[0] }),
      item(3, { awardedPoints: points[1] }),
    ],
  }
}

function setup(papers: AdminAttemptDetail[]) {
  const store = new Map(papers.map((p) => [p.attemptId, p]))
  const getAttemptForGrading = vi.fn((id: number) => Promise.resolve(store.get(id)!))
  const gradeOpenItem = vi.fn((attemptId: number, itemId: number, points: number) => {
    const p = store.get(attemptId)!
    store.set(attemptId, { ...p, items: p.items.map((i) => (i.itemId === itemId ? { ...i, awardedPoints: points } : i)) })
    return Promise.resolve()
  })
  const finalizeGrading = vi.fn((_attemptId: number) => Promise.resolve())
  const onExit = vi.fn()
  render(
    <GradeByItem
      quizTitle="Simulare EN" attemptIds={papers.map((p) => p.attemptId)} onExit={onExit}
      getAttemptForGrading={getAttemptForGrading} gradeOpenItem={gradeOpenItem} finalizeGrading={finalizeGrading}
      attemptPhotoUrl={(a, i, p) => `/photo/${a}/${i}/${p}`}
    />,
  )
  return { getAttemptForGrading, gradeOpenItem, finalizeGrading, onExit }
}

describe('GradeByItem', () => {
  it("shows the AI's proposal for each paper's answer and takes it with Enter", async () => {
    const getAiProposals = vi.fn((attemptId: number) => Promise.resolve([{
      itemId: 2, status: 'DONE' as const, points: attemptId === 50 ? 3 : 5, parts: [], reason: `Motiv ${attemptId}.`,
      confidence: 'HIGH' as const, error: null,
    }]))
    const gradeOpenItem = vi.fn(() => Promise.resolve())
    render(
      <GradeByItem
        quizTitle="Simulare EN" attemptIds={[50, 51]} onExit={vi.fn()} aiOn getAiProposals={getAiProposals}
        getAttemptForGrading={(id: number) => Promise.resolve(paper(id, id === 50 ? 'Ana' : 'Radu'))}
        gradeOpenItem={gradeOpenItem} attemptPhotoUrl={(a, i, p) => `/photo/${a}/${i}/${p}`}
      />,
    )

    expect(await screen.findByText('Propunere AI: 3 / 5 p')).toBeInTheDocument()
    expect(await screen.findByText('Motiv 50.')).toBeInTheDocument() // MathContent typesets after a tick
    // the autofocus lands after the paper and its proposal load: give it time when the whole suite runs at once
    await waitFor(() => expect(screen.getByRole('radiogroup', { name: 'Puncte acordate' }).contains(document.activeElement)).toBe(true),
      { timeout: 3000 })
    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(gradeOpenItem).toHaveBeenCalledWith(50, 2, 3, null))
    expect(getAiProposals).toHaveBeenCalledWith(50)
  })


  it('looks again while the AI still works, also after a failed check', async () => {
    const running = { itemId: 2, status: 'RUNNING' as const, points: null, parts: [], reason: null, confidence: null, error: null }
    const done = { itemId: 2, status: 'DONE' as const, points: 4, parts: [], reason: 'Gata.', confidence: 'HIGH' as const, error: null }
    const getAiProposals = vi.fn()
      .mockResolvedValueOnce([running])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([done])
    render(
      <GradeByItem
        quizTitle="Simulare EN" attemptIds={[50]} onExit={vi.fn()} aiOn aiPollMs={0} getAiProposals={getAiProposals}
        getAttemptForGrading={(id: number) => Promise.resolve(paper(id, 'Ana'))}
        attemptPhotoUrl={(a, i, p) => `/photo/${a}/${i}/${p}`}
      />,
    )

    expect(await screen.findByText('Propunere AI: 4 / 5 p')).toBeInTheDocument()
    expect(getAiProposals).toHaveBeenCalledTimes(3)
  })

  it('says when the proposals could not load: no retrying after a refusal, "Reîncearcă" loads them again', async () => {
    const done = { itemId: 2, status: 'DONE' as const, points: 4, parts: [], reason: 'Gata.', confidence: 'HIGH' as const, error: null }
    const getAiProposals = vi.fn()
      .mockRejectedValueOnce(new ApiError(403, 'Nu ai acces.'))
      .mockResolvedValue([done])
    render(
      <GradeByItem
        quizTitle="Simulare EN" attemptIds={[50]} onExit={vi.fn()} aiOn aiPollMs={0} getAiProposals={getAiProposals}
        getAttemptForGrading={(id: number) => Promise.resolve(paper(id, 'Ana'))}
        attemptPhotoUrl={(a, i, p) => `/photo/${a}/${i}/${p}`}
      />,
    )

    expect(await screen.findByText(/Propunerile AI nu s-au încărcat/)).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50))
    expect(getAiProposals).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }))
    expect(await screen.findByText('Propunere AI: 4 / 5 p')).toBeInTheDocument()
  })

  it('puts the photo beside the points, for a wide screen, and keeps one column without a photo', async () => {
    setup([paper(50, 'Ana'), paper(51, 'Radu')])

    const split = await screen.findByTestId('grade-split')
    expect(split.className).toMatch(/lg:grid-cols-2/)
    expect(within(split).getByTestId('photo-pages')).toBeInTheDocument()
  })

  it('names the open questions as the students saw them, with how many papers have points', async () => {
    setup([paper(50, 'Ana', [4, null]), paper(51, 'Radu')])

    const tabs = within(await screen.findByRole('navigation', { name: 'Întrebări' })).getAllByRole('button')
    expect(tabs.map((t) => t.textContent)).toEqual(['Întrebarea 2 (1/2)', 'Întrebarea 3 (0/2)'])
  })

  it('starts on the first question still missing points, at the first paper without them', async () => {
    setup([paper(50, 'Ana', [4, null]), paper(51, 'Radu')])

    expect(await screen.findByRole('button', { name: 'Întrebarea 2 (1/2)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('answer-grader')).toHaveTextContent('Radu · lucrarea 2 din 2')
    expect(await screen.findByText('Barem 2')).toBeInTheDocument() // MathContent typesets after a tick
    expect(screen.getByRole('img', { name: 'Rezolvarea lui Radu, pagina 1 din 1' })).toHaveAttribute('src', '/photo/51/2/41')
  })

  it('saves the points and moves on to the next paper of the same question', async () => {
    const user = userEvent.setup()
    const { gradeOpenItem } = setup([paper(50, 'Ana'), paper(51, 'Radu')])

    await user.click(await screen.findByRole('radio', { name: '4' }))
    await user.type(screen.getByLabelText('Comentariu pentru elev (opțional)'), 'Bine')
    await user.click(screen.getByRole('button', { name: 'Următoarea lucrare →' }))

    expect(gradeOpenItem).toHaveBeenLastCalledWith(50, 2, 4, 'Bine')
    expect(await screen.findByText(/Radu/)).toBeInTheDocument()
    expect(screen.getByTestId('answer-grader')).toHaveTextContent('lucrarea 2 din 2')
    expect(screen.getByRole('button', { name: 'Întrebarea 2 (1/2)' })).toBeInTheDocument()
  })

  it('"Înapoi la lucrări" saves what is still being typed, then leaves', async () => {
    const user = userEvent.setup()
    const { gradeOpenItem, onExit } = setup([paper(50, 'Ana'), paper(51, 'Radu')])

    await user.click(await screen.findByRole('radio', { name: '4' }))
    await user.type(screen.getByLabelText('Comentariu pentru elev (opțional)'), 'Bine')
    await user.click(screen.getByRole('button', { name: 'Înapoi la lucrări' }))

    await waitFor(() => expect(onExit).toHaveBeenCalled())
    expect(gradeOpenItem).toHaveBeenLastCalledWith(50, 2, 4, 'Bine')
  })

  it('stays on the answer when it cannot be saved on the way out', async () => {
    const user = userEvent.setup()
    const { gradeOpenItem, onExit } = setup([paper(50, 'Ana'), paper(51, 'Radu')])
    gradeOpenItem.mockImplementation(() => Promise.reject(Object.assign(new Error('x'), { status: 500, body: 'Serverul nu răspunde.' })))

    await user.click(await screen.findByRole('radio', { name: '4' }))
    await user.click(screen.getByRole('button', { name: 'Înapoi la lucrări' }))

    expect(await screen.findByText('Punctajul de pe lucrarea deschisă nu s-a salvat. Verifică-l, apoi ieși.')).toBeInTheDocument()
    expect(onExit).not.toHaveBeenCalled()
  })

  it('does not move on from an answer whose comment has no points yet', async () => {
    const user = userEvent.setup()
    const { gradeOpenItem } = setup([paper(50, 'Ana'), paper(51, 'Radu')])

    await user.type(await screen.findByLabelText('Comentariu pentru elev (opțional)'), 'Bine')
    await user.click(screen.getByRole('button', { name: 'Următoarea lucrare →' }))

    expect(screen.getByText('Alege punctajul (0–5) ca să se salveze.')).toBeInTheDocument()
    expect(screen.getByTestId('answer-grader')).toHaveTextContent('lucrarea 1 din 2')
    expect(gradeOpenItem).not.toHaveBeenCalled()
  })

  it('uses a number box above 10 points and refuses more than the question is worth', async () => {
    const user = userEvent.setup()
    const big = paper(50, 'Ana')
    big.items[1] = { ...big.items[1], points: 12 }
    const { gradeOpenItem } = setup([big])

    const box = await screen.findByLabelText('Puncte acordate')
    await user.type(box, '15')
    await user.tab()
    expect(screen.getByText('Punctajul e un număr întreg de la 0 la 12.')).toBeInTheDocument()
    expect(gradeOpenItem).not.toHaveBeenCalled()

    await user.clear(box)
    await user.type(box, '11')
    await user.tab()
    await waitFor(() => expect(gradeOpenItem).toHaveBeenCalledWith(50, 2, 11, null))
  })

  it('finalises only the papers whose every open question has points', async () => {
    const user = userEvent.setup()
    const { finalizeGrading } = setup([paper(50, 'Ana', [4, 5]), paper(51, 'Radu', [3, null])])

    await user.click(await screen.findByRole('button', { name: 'Finalizează lucrările complete (1)' }))
    const dialog = await screen.findByRole('dialog', { name: 'Finalizezi 1 lucrare?' })
    await user.click(within(dialog).getByRole('button', { name: 'Finalizează' }))

    await waitFor(() => expect(finalizeGrading).toHaveBeenCalledTimes(1))
    expect(finalizeGrading).toHaveBeenCalledWith(50)
    expect(await screen.findByText(/1 lucrare finalizată/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Întrebarea 2 (1/1)' })).toBeInTheDocument()
  })

  it('a failure halfway keeps the papers already finalised out of the next try', async () => {
    const user = userEvent.setup()
    const { finalizeGrading } = setup([paper(50, 'Ana', [4, 5]), paper(51, 'Radu', [3, 2]), paper(52, 'Ioana', [5, 5])])
    finalizeGrading.mockImplementation((id: number) =>
      id === 51 ? Promise.reject(Object.assign(new Error('x'), { status: 500, body: 'Serverul nu răspunde.' })) : Promise.resolve())

    await user.click(await screen.findByRole('button', { name: 'Finalizează lucrările complete (3)' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Finalizează' }))

    expect(await screen.findByText(/S-au finalizat 1 din 3/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Întrebarea 2 (2/2)' })).toBeInTheDocument() // Ana left the list

    finalizeGrading.mockClear()
    finalizeGrading.mockImplementation(() => Promise.resolve())
    await user.click(screen.getByRole('button', { name: 'Finalizează lucrările complete (2)' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Finalizează' }))
    await waitFor(() => expect(finalizeGrading).toHaveBeenCalledTimes(2))
    expect(finalizeGrading).not.toHaveBeenCalledWith(50)
  })

  it('says so when every paper is finalised', async () => {
    const user = userEvent.setup()
    setup([paper(50, 'Ana', [4, 5])])

    await user.click(await screen.findByRole('button', { name: 'Finalizează lucrările complete (1)' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Finalizează' }))

    expect(await screen.findByText('Toate lucrările acestui test sunt notate. 🎉')).toBeInTheDocument()
  })
})
