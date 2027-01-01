import { screen, waitFor } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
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
    renderWithQuery(<TemplatePickerDialog open onClose={vi.fn()} classes={classes} onCreated={onCreated}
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

  it('a deleted template stays gone when the dialog opens again, without asking again', async () => {
    const list = vi.fn().mockResolvedValue([mock, own]) // the server's list from before the delete
    const dialog = () => <TemplatePickerDialog open onClose={vi.fn()} classes={classes} onCreated={vi.fn()}
      listQuizTemplates={list} createQuizFromTemplate={vi.fn()} deleteQuizTemplate={vi.fn().mockResolvedValue(undefined)} />
    const first = renderWithQuery(dialog())
    await userEvent.click(await screen.findByRole('button', { name: 'Șterge șablonul Fracții' }))
    await waitFor(() => expect(screen.queryByRole('radio', { name: /Fracții/ })).not.toBeInTheDocument())
    first.unmount()

    renderWithQuery(dialog(), { client: first.client })
    expect(screen.getByRole('radio', { name: /Simulare EN/ })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /Fracții/ })).not.toBeInTheDocument()
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('from five templates on they can be searched', async () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ ...own, id: 50 + i, title: `Testul ${i + 1}` }))
    renderWithQuery(<TemplatePickerDialog open onClose={vi.fn()} classes={classes} onCreated={vi.fn()}
      listQuizTemplates={() => Promise.resolve([mock, ...many])} createQuizFromTemplate={vi.fn()} deleteQuizTemplate={vi.fn()} />)
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Caută șablon' }), 'testul 4')
    expect(screen.getByRole('radio', { name: /Testul 4/ })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /Testul 1/ })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Simulare EN/ })).toBeInTheDocument()
  })

  it('a built-in template asks for the class; an own template can be deleted', async () => {
    const create = vi.fn().mockResolvedValue({ id: 5 })
    const remove = vi.fn().mockResolvedValue(undefined)
    renderWithQuery(<TemplatePickerDialog open onClose={vi.fn()} classes={classes} onCreated={vi.fn()}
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
