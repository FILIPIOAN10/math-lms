import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TemplatePickerDialog } from '@/components/TemplatePickerDialog'
import type { QuizTemplate } from '@/lib/api'

const own: QuizTemplate = { id: 40, key: null, title: 'Fracții', description: null, questions: 6, timeLimitMinutes: 45, builtIn: false }
const mock: QuizTemplate = { id: null, key: 'EN_MOCK', title: 'Simulare EN completă', description: '120 de minute', questions: 0, timeLimitMinutes: 120, builtIn: true }
const classes = [{ id: 8, name: 'Clasa a 8-a', description: null, teacherId: 1 }]

describe('TemplatePickerDialog', () => {
  it("a teacher's own template makes a test under the title typed", async () => {
    const create = vi.fn().mockResolvedValue({ id: 99 })
    const onCreated = vi.fn()
    render(<TemplatePickerDialog open onClose={vi.fn()} classes={classes} onCreated={onCreated}
      listQuizTemplates={() => Promise.resolve([mock, own])} createQuizFromTemplate={create} deleteQuizTemplate={vi.fn()} />)

    await userEvent.click(await screen.findByRole('radio', { name: /Fracții/ }))
    expect(screen.getByText('6 întrebări · 45 min')).toBeInTheDocument()
    expect(screen.queryByLabelText('Clasa')).not.toBeInTheDocument() // its class comes with it
    await userEvent.clear(screen.getByLabelText('Titlul testului'))
    await userEvent.type(screen.getByLabelText('Titlul testului'), 'Fracții B')
    await userEvent.click(screen.getByRole('button', { name: 'Creează testul' }))

    expect(create).toHaveBeenCalledWith(own, { title: 'Fracții B', schoolClassId: undefined })
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 99 }))
  })

  it('a built-in template asks for the class; an own template can be deleted', async () => {
    const create = vi.fn().mockResolvedValue({ id: 5 })
    const remove = vi.fn().mockResolvedValue(undefined)
    render(<TemplatePickerDialog open onClose={vi.fn()} classes={classes} onCreated={vi.fn()}
      listQuizTemplates={() => Promise.resolve([mock, own])} createQuizFromTemplate={create} deleteQuizTemplate={remove} />)

    await userEvent.click(await screen.findByRole('radio', { name: /Simulare EN/ }))
    expect(screen.getByLabelText('Clasa')).toHaveValue('8')
    await userEvent.click(screen.getByRole('button', { name: 'Creează testul' }))
    expect(create).toHaveBeenCalledWith(mock, { title: 'Simulare EN completă', schoolClassId: 8 })

    await userEvent.click(screen.getByRole('button', { name: 'Șterge șablonul Fracții' }))
    expect(remove).toHaveBeenCalledWith(40)
    await waitFor(() => expect(screen.queryByRole('radio', { name: /Fracții/ })).not.toBeInTheDocument())
  })
})
