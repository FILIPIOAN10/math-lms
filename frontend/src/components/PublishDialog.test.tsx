import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PublishDialog } from '@/components/PublishDialog'
import { ApiError, type AssignmentSummary, type EarlierQuestions, type QuizSummary, type SchoolClass } from '@/lib/api'

const classes: SchoolClass[] = [
  { id: 1, name: 'Clasa a 8-a', description: null, teacherId: 1 },
  { id: 2, name: 'Clasa a 9-a', description: null, teacherId: 1 },
]

function renderDialog(over: {
  quizClassId?: number | null
  classes?: SchoolClass[]
  publishAndAssign?: () => Promise<AssignmentSummary>
  earlier?: EarlierQuestions
} = {}) {
  const publishAndAssign = vi.fn(over.publishAndAssign ?? (() => Promise.resolve({} as AssignmentSummary)))
  const setQuizPublished = vi.fn(() => Promise.resolve({} as QuizSummary))
  const loadEarlier = vi.fn(() => Promise.resolve(over.earlier ?? { timed: false, questions: [] }))
  const onPublished = vi.fn()
  const onClose = vi.fn()
  render(
    <PublishDialog
      open onClose={onClose} quiz={{ id: 7, title: 'Simulare EN' }}
      quizClassId={over.quizClassId ?? null} classes={over.classes ?? classes}
      onPublished={onPublished} publishAndAssign={publishAndAssign} setQuizPublished={setQuizPublished}
      loadEarlier={loadEarlier}
    />,
  )
  return { publishAndAssign, setQuizPublished, loadEarlier, onPublished, onClose }
}

describe('PublishDialog', () => {
  it('3.4: "Numără ieșirile din test" switches the count on for this test once it is published', async () => {
    const user = userEvent.setup()
    const setFocusTracking = vi.fn(() => Promise.resolve(true))
    const setQuizPublished = vi.fn(() => Promise.resolve({} as QuizSummary))
    render(
      <PublishDialog
        open onClose={vi.fn()} quiz={{ id: 7, title: 'Simulare EN' }} quizClassId={null} classes={[]}
        onPublished={vi.fn()} setQuizPublished={setQuizPublished} setFocusTracking={setFocusTracking}
      />,
    )
    await user.click(screen.getByTestId('publish-track-focus'))
    await user.click(screen.getByRole('button', { name: 'Publică' }))
    expect(setQuizPublished).toHaveBeenCalledWith(7, true)
    expect(setFocusTracking).toHaveBeenCalledWith(7, true)
  })

  it('publishes and gives the homework in one step, with a deadline a week away pre-filled', async () => {
    const user = userEvent.setup()
    const { publishAndAssign, setQuizPublished, onPublished, onClose } = renderDialog()

    await user.selectOptions(screen.getByLabelText('Clasa'), '2')
    expect((screen.getByLabelText('Termen') as HTMLInputElement).value).toMatch(/T20:00$/)
    await user.click(screen.getByRole('button', { name: 'Publică și dă tema' }))

    expect(publishAndAssign).toHaveBeenCalledWith(7, expect.objectContaining({ schoolClassId: 2 }))
    expect(setQuizPublished).not.toHaveBeenCalled()
    expect(onPublished).toHaveBeenCalledWith({}, 0) // the homework the server created, for the confirmation
    expect(onClose).toHaveBeenCalled()
  })

  it('sends the older questions along with the homework, once a class is chosen', async () => {
    const user = userEvent.setup()
    const { publishAndAssign, loadEarlier, onPublished } = renderDialog({ earlier: { timed: false, questions: [21, 22].map((itemId) => ({
      itemId, statement: 'Cât face $2+3$?', image: null, chapter: 'A1 · Fracții', metAt: '2026-11-12T10:00:00Z', knew: 1, students: 4,
    })) } })
    expect(loadEarlier).not.toHaveBeenCalled() // no class yet

    await user.selectOptions(screen.getByLabelText('Clasa'), '2')
    expect(await screen.findByRole('checkbox', { name: 'Adaugă la final 2 întrebări din capitole mai vechi' })).toBeChecked()
    expect(loadEarlier).toHaveBeenCalledExactlyOnceWith({ classId: 2, quizId: 7 })
    await user.click(screen.getByRole('button', { name: 'Publică și dă tema' }))

    expect(publishAndAssign).toHaveBeenCalledWith(7, expect.objectContaining({ schoolClassId: 2, earlierItemIds: [21, 22] }))
    expect(onPublished).toHaveBeenCalledWith({}, 2)
  })

  it('only publishes when "Dă-l și ca temă" is unticked', async () => {
    const user = userEvent.setup()
    const { publishAndAssign, setQuizPublished } = renderDialog()

    await user.click(screen.getByLabelText('Dă-l și ca temă'))
    await user.click(screen.getByRole('button', { name: 'Publică' }))

    expect(setQuizPublished).toHaveBeenCalledWith(7, true)
    expect(publishAndAssign).not.toHaveBeenCalled()
  })

  it("fixes the class of a quiz reserved for one class", () => {
    renderDialog({ quizClassId: 1 })

    const select = screen.getByLabelText('Clasa') as HTMLSelectElement
    expect(select.value).toBe('1')
    expect(select).toBeDisabled()
  })

  it('waits for a class before giving homework', () => {
    renderDialog()

    expect(screen.getByRole('button', { name: 'Publică și dă tema' })).toBeDisabled()
  })

  it('refuses a deadline in the past without calling the server', async () => {
    const user = userEvent.setup()
    const { publishAndAssign } = renderDialog({ quizClassId: 1 })

    const due = screen.getByLabelText('Termen')
    await user.clear(due)
    await user.type(due, '2020-01-01T10:00')
    await user.click(screen.getByRole('button', { name: 'Publică și dă tema' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Termenul trebuie să fie în viitor.')
    expect(publishAndAssign).not.toHaveBeenCalled()
  })

  it("keeps the dialog open with the server's reason when it refuses", async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog({
      quizClassId: 1,
      publishAndAssign: () => Promise.reject(new ApiError(409, 'Quiz-ul este deja dat ca temă acestei clase — modifică termenul')),
    })

    await user.click(screen.getByRole('button', { name: 'Publică și dă tema' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('deja dat ca temă')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('says a test scheduled with its homework is hidden from every student until then', async () => {
    const user = userEvent.setup()
    renderDialog({ quizClassId: 1 })

    await user.click(screen.getByRole('checkbox', { name: 'Programează: apare elevilor mai târziu' }))

    expect(screen.getByText(/niciun elev nu vede testul/)).toBeInTheDocument()
  })

  it('only publishes when there is no class yet', () => {
    renderDialog({ classes: [] })

    expect(screen.getByLabelText('Dă-l și ca temă')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Publică' })).toBeEnabled()
  })
})
