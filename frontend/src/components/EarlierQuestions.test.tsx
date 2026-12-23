import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EarlierQuestions } from '@/components/EarlierQuestions'
import { useEarlierPicks } from '@/components/useEarlierPicks'
import type { EarlierQuestion, EarlierQuestions as Offered, EarlierQuestionsTarget } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const question = (itemId: number, chapter = `A${itemId} · Capitolul ${itemId}`): EarlierQuestion => ({
  itemId, statement: `Enunțul ${itemId}`, image: null, chapter, metAt: '2026-11-12T10:00:00Z', knew: 3, students: 8,
})
const load = vi.fn<(target: EarlierQuestionsTarget) => Promise<Offered>>()

/** A homework dialog in short: the class, the block and what would be sent. */
function Dialog() {
  const [classId, setClassId] = useState(1)
  const picks = useEarlierPicks({ classId, quizId: 7 }, load)
  return (
    <>
      <button type="button" onClick={() => setClassId(classId === 1 ? 2 : 1)}>Altă clasă</button>
      <EarlierQuestions picks={picks} />
      <output data-testid="sent">{picks.ids.join(',')}</output>
    </>
  )
}

const sent = () => screen.getByTestId('sent').textContent
const box = () => screen.findByRole('checkbox', { name: /din capitole mai vechi/ })
const row = (text: string) => within(screen.getByText(text).closest('li')!)

describe('EarlierQuestions', () => {
  beforeEach(() => {
    load.mockReset()
    load.mockResolvedValue({ timed: false, questions: [1, 2, 3, 4, 5].map((id) => question(id)) })
  })

  it('offers the first three, ticked, by their chapters', async () => {
    renderWithQuery(<Dialog />)

    expect(await box()).toBeChecked()
    expect(screen.getByText('Adaugă la final 3 întrebări din capitole mai vechi')).toBeInTheDocument()
    expect(screen.getByText('A1 · Capitolul 1, A2 · Capitolul 2, A3 · Capitolul 3')).toBeInTheDocument()
    expect(screen.queryByText('Enunțul 1')).not.toBeInTheDocument() // the list only on demand
    expect(sent()).toBe('1,2,3')
    expect(load).toHaveBeenCalledExactlyOnceWith({ classId: 1, quizId: 7 })
  })

  it('unticked sends none and hides the list; ticked again sends the same ones', async () => {
    renderWithQuery(<Dialog />)
    await userEvent.click(await screen.findByRole('button', { name: 'Vezi întrebările' }))
    expect(screen.getByText('Enunțul 1')).toBeInTheDocument()

    await userEvent.click(await box())
    expect(sent()).toBe('')
    expect(screen.queryByText('Enunțul 1')).not.toBeInTheDocument()

    await userEvent.click(await box())
    expect(sent()).toBe('1,2,3')
  })

  it('a question can be changed for the next one or taken out', async () => {
    renderWithQuery(<Dialog />)
    await userEvent.click(await screen.findByRole('button', { name: 'Vezi întrebările' }))
    expect(row('Enunțul 2').getByText('A2 · Capitolul 2 · 12 nov. 2026 · au știut-o 3 din 8')).toBeInTheDocument()

    await userEvent.click(row('Enunțul 2').getByRole('button', { name: 'Altă întrebare' }))
    expect(sent()).toBe('1,4,3') // in the same place
    await userEvent.click(row('Enunțul 1').getByRole('button', { name: 'Scoate' }))
    expect(sent()).toBe('4,3')
    expect(screen.getByText('Adaugă la final 2 întrebări din capitole mai vechi')).toBeInTheDocument()

    await userEvent.click(row('Enunțul 4').getByRole('button', { name: 'Scoate' }))
    await userEvent.click(row('Enunțul 3').getByRole('button', { name: 'Scoate' }))
    expect(sent()).toBe('')
    expect(await box()).not.toBeChecked() // nothing left: unticked, with the proposal back
    await userEvent.click(await box())
    expect(sent()).toBe('1,2,3')
  })

  it('has no "Altă întrebare" when there is no other', async () => {
    load.mockResolvedValue({ timed: false, questions: [question(1), question(2)] })
    renderWithQuery(<Dialog />)

    await userEvent.click(await screen.findByRole('button', { name: 'Vezi întrebările' }))
    expect(screen.queryByRole('button', { name: 'Altă întrebare' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Scoate' })).toHaveLength(2)
  })

  it('waits for the teacher to tick it when the test has a time limit', async () => {
    load.mockResolvedValue({ timed: true, questions: [question(1)] })
    renderWithQuery(<Dialog />)

    expect(await box()).not.toBeChecked()
    expect(screen.getByText(/Testul are limită de timp/)).toBeInTheDocument()
    expect(sent()).toBe('')
    await userEvent.click(await box())
    expect(sent()).toBe('1')
  })

  it('another class starts from its own proposal', async () => {
    renderWithQuery(<Dialog />)
    await userEvent.click(await box())
    expect(sent()).toBe('')

    load.mockResolvedValue({ timed: false, questions: [question(9)] })
    await userEvent.click(screen.getByRole('button', { name: 'Altă clasă' }))

    expect(await screen.findByText('A9 · Capitolul 9')).toBeInTheDocument()
    expect(await box()).toBeChecked()
    expect(sent()).toBe('9')
  })

  it('shows nothing when there is nothing old enough', async () => {
    load.mockResolvedValue({ timed: false, questions: [] })
    renderWithQuery(<Dialog />)

    await vi.waitFor(() => expect(load).toHaveBeenCalled())
    expect(screen.queryByTestId('earlier-questions')).not.toBeInTheDocument()
    expect(sent()).toBe('')
  })

  it('says so when they could not be looked up: the homework can still be given', async () => {
    load.mockRejectedValue(new Error('server'))
    renderWithQuery(<Dialog />)

    expect(await screen.findByText(/Tema se poate da și fără ele/)).toBeInTheDocument()
    expect(sent()).toBe('')
  })
})
