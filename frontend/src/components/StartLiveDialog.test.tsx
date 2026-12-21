import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { StartLiveDialog } from '@/components/StartLiveDialog'
import { ApiError, type SchoolClass } from '@/lib/api'

const classes = [{ id: 1, name: '7A' }, { id: 2, name: '7B' }] as SchoolClass[]

function renderDialog(over: { schoolClassId?: number | null; classes?: SchoolClass[]; startLive?: ReturnType<typeof vi.fn> } = {}) {
  const startLive = over.startLive ?? vi.fn().mockResolvedValue({ sessionId: 99 })
  render(
    <MemoryRouter initialEntries={['/admin/quizzes']}>
      <Routes>
        <Route path="/admin/quizzes" element={
          <StartLiveDialog open onClose={vi.fn()} quiz={{ id: 5, title: 'Fracții', schoolClassId: over.schoolClassId ?? null }}
                           classes={over.classes ?? classes} startLive={startLive as never} />
        } />
        <Route path="/admin/live/:id" element={<p>proiector</p>} />
      </Routes>
    </MemoryRouter>,
  )
  return startLive
}

describe('StartLiveDialog', () => {
  it('asks for the class first: only its students may join with the code', async () => {
    const startLive = renderDialog()
    await userEvent.click(screen.getByRole('button', { name: 'Pornește' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Alege clasa')
    expect(startLive).not.toHaveBeenCalled()
  })

  it('starts with the class and the time per question, then opens the projector page', async () => {
    const startLive = renderDialog()
    await userEvent.selectOptions(screen.getByLabelText('Clasa'), '2')
    await userEvent.click(screen.getByRole('radio', { name: '60 s' }))
    await userEvent.click(screen.getByRole('button', { name: 'Pornește' }))
    expect(startLive).toHaveBeenCalledWith({ quizId: 5, classId: 2, timerSeconds: 60 })
    expect(await screen.findByText('proiector')).toBeInTheDocument()
  })

  it('the test\'s own class is chosen already, and no timer means null', async () => {
    const startLive = renderDialog({ schoolClassId: 1 })
    expect(screen.getByLabelText('Clasa')).toHaveValue('1')
    await userEvent.click(screen.getByRole('button', { name: 'Pornește' }))
    expect(startLive).toHaveBeenCalledWith({ quizId: 5, classId: 1, timerSeconds: null })
  })

  it('a teacher with one class has it chosen', () => {
    renderDialog({ classes: [classes[1]] })
    expect(screen.getByLabelText('Clasa')).toHaveValue('2')
  })

  it('a refusal is shown and the button works again', async () => {
    const startLive = vi.fn().mockRejectedValue(new ApiError(409, ''))
    renderDialog({ schoolClassId: 1, startLive })
    await userEvent.click(screen.getByRole('button', { name: 'Pornește' }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Pornește' })).toBeEnabled()
  })
})
