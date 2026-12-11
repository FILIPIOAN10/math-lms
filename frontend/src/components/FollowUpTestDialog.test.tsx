import { act, screen, within } from '@testing-library/react'
import { focusManager } from '@tanstack/react-query'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FollowUpTestDialog } from '@/components/FollowUpTestDialog'
import { ApiError, type FollowUpCandidate, type FollowUpProposal } from '@/lib/api'

const grila = (id: number, statement: string, origin = 'Banca'): FollowUpCandidate => ({
  kind: 'QUESTION', id, type: 'SINGLE_CHOICE', statement, points: 5, origin, image: null, options: ['14', '20'], parts: [],
})
const exercise = (id: number, statement: string): FollowUpCandidate => ({
  kind: 'RECAP', id, type: 'OPEN', statement, points: 10, origin: 'T3-1', image: null, options: [], parts: ['Aflați aria.'],
})

const A3 = { id: 12, code: 'A3', title: 'Ordinea operațiilor' }

const proposal = (over: Partial<FollowUpProposal> = {}): FollowUpProposal => ({
  attemptId: 50,
  quizTitle: 'Testul 1',
  studentName: 'Ana Pop',
  suggestedTitle: 'Testul 1 — test asemănător',
  questions: [
    {
      itemId: 101, number: '1', type: 'SINGLE_CHOICE', statement: 'Calculează 2 + 3 · 4.', points: 5, awardedPoints: 0,
      enChapter: A3, candidates: [grila(201, 'Calculează 7 + 2 · 5.'), exercise(301, 'Un teren pătrat.')], suggestedIndex: 0,
    },
    {
      itemId: 102, number: '2', type: 'SINGLE_CHOICE', statement: 'Calculează 10 − 2 · 3.', points: 5, awardedPoints: 0,
      enChapter: A3, candidates: [grila(201, 'Calculează 7 + 2 · 5.'), exercise(301, 'Un teren pătrat.'),
        grila(202, 'Calculează 6 + 4 · 2.', 'Testul 2')], suggestedIndex: 1,
    },
    {
      itemId: 103, number: '3', type: 'OPEN', statement: 'Aria cercului.', points: 10, awardedPoints: 4,
      enChapter: { id: 14, code: 'G7', title: 'Cercul' }, candidates: [], suggestedIndex: null,
    },
  ],
  ...over,
})

function renderDialog(
  load: () => Promise<FollowUpProposal> = () => Promise.resolve(proposal()),
  create = () => Promise.resolve({ quizId: 9, assignmentId: 8, questionCount: 2 }),
) {
  const createSpy = vi.fn(create)
  const onCreated = vi.fn()
  const onClose = vi.fn()
  renderWithQuery(<FollowUpTestDialog attemptId={50} studentName="Ana Pop" onClose={onClose} onCreated={onCreated}
                             getFollowUpProposal={load} createFollowUpTest={createSpy} />)
  return { createSpy, onCreated, onClose }
}

describe('FollowUpTestDialog', () => {
  it("keeps the teacher's picks while the dialog is open: a save elsewhere and a return to the tab search nothing again", async () => {
    const user = userEvent.setup()
    const reordered = proposal()
    reordered.questions[1] = { ...reordered.questions[1], candidates: [...reordered.questions[1].candidates].reverse() }
    // a second search would list question 2's candidates in another order: the pick (an index) would change question
    const load = vi.fn().mockResolvedValueOnce(proposal()).mockResolvedValue(reordered)
    const { client } = renderWithQuery(<FollowUpTestDialog attemptId={50} studentName="Ana Pop" onClose={vi.fn()}
      onCreated={vi.fn()} getFollowUpProposal={load} createFollowUpTest={vi.fn()} />)
    const second = await screen.findByRole('group', { name: /Întrebarea 2/ })
    await user.click(within(second).getByRole('button', { name: /Altă variantă/ }))
    expect(within(second).getByText('Calculează 6 + 4 · 2.')).toBeInTheDocument()

    // what a save does to the cache, then the teacher comes back to the tab
    await act(async () => {
      await client.invalidateQueries({ refetchType: 'none' })
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    focusManager.setFocused(undefined)

    expect(load).toHaveBeenCalledTimes(1)
    expect(within(second).getByText('Calculează 6 + 4 · 2.')).toBeInTheDocument()
  })

  it('pairs each lost question with an unseen similar one and gives the test to the student only', async () => {
    const user = userEvent.setup()
    const { createSpy, onCreated, onClose } = renderDialog()

    expect(screen.getByRole('heading', { name: 'Test asemănător pentru Ana Pop' })).toBeInTheDocument()
    const first = await screen.findByRole('group', { name: /Întrebarea 1/ })
    expect(within(first).getByLabelText('Întrebarea 1 în testul nou')).toBeChecked()
    expect(within(first).getByText('0 / 5 p')).toBeInTheDocument()
    expect(within(first).getByText('Calculează 7 + 2 · 5.')).toBeInTheDocument()
    expect(within(first).getByText('din testul „Banca”')).toBeInTheDocument()
    const second = screen.getByRole('group', { name: /Întrebarea 2/ })
    expect(within(second).getByText('Un teren pătrat.')).toBeInTheDocument() // the grilă went to question 1
    expect(within(second).getByText('din culegere, T3-1')).toBeInTheDocument()
    expect(within(second).getByText('Aflați aria.')).toBeInTheDocument()
    expect(screen.getByLabelText('Titlul testului')).toHaveValue('Testul 1 — test asemănător')
    expect(screen.getByText(/fără AI/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Creează testul și dă-i-l (2 întrebări)' }))

    expect(createSpy).toHaveBeenCalledWith(50, expect.objectContaining({
      title: 'Testul 1 — test asemănător',
      picks: [{ itemId: 101, kind: 'QUESTION', id: 201 }, { itemId: 102, kind: 'RECAP', id: 301 }],
    }))
    expect(onCreated).toHaveBeenCalledWith(expect.stringContaining('Ana Pop'), 9)
    expect(onClose).toHaveBeenCalled()
  })

  it('offers another replacement, never one another question already has', async () => {
    const user = userEvent.setup()
    const { createSpy } = renderDialog()
    const second = await screen.findByRole('group', { name: /Întrebarea 2/ })

    await user.click(within(second).getByRole('button', { name: /Altă variantă/ }))

    // 201 belongs to question 1, so after 301 comes 202, then back to 301.
    expect(within(second).getByText('Calculează 6 + 4 · 2.')).toBeInTheDocument()
    expect(within(second).getByText('Varianta 3 din 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Creează testul/ }))
    expect(createSpy).toHaveBeenCalledWith(50, expect.objectContaining({
      picks: [{ itemId: 101, kind: 'QUESTION', id: 201 }, { itemId: 102, kind: 'QUESTION', id: 202 }],
    }))
  })

  it('leaves out a question the teacher unticks', async () => {
    const user = userEvent.setup()
    const { createSpy } = renderDialog()

    await user.click(await screen.findByLabelText('Întrebarea 1 în testul nou'))
    await user.click(screen.getByRole('button', { name: 'Creează testul și dă-i-l (1 întrebare)' }))

    expect(createSpy).toHaveBeenCalledWith(50, expect.objectContaining({
      picks: [{ itemId: 102, kind: 'RECAP', id: 301 }],
    }))
  })

  it('says why a question has nothing similar', async () => {
    renderDialog()
    const third = await screen.findByRole('group', { name: /Întrebarea 3/ })

    expect(within(third).getByText(/Nimic nevăzut de elev la G7/)).toBeInTheDocument()
    expect(within(third).queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('has nothing to make when every question was right', async () => {
    renderDialog(() => Promise.resolve(proposal({ questions: [] })))

    expect(await screen.findByText(/a luat punctajul maxim la toate întrebările/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Creează testul/ })).not.toBeInTheDocument()
  })

  it("shows the server's refusal", async () => {
    const user = userEvent.setup()
    renderDialog(undefined, () => Promise.reject(new ApiError(400, 'Termenul trebuie să fie în viitor', new Headers())))

    await user.click(await screen.findByRole('button', { name: /Creează testul/ }))

    expect(await screen.findByText('Termenul trebuie să fie în viitor')).toBeInTheDocument()
  })
})
