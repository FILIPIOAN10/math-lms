import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClassMisconceptionsSection, MisconceptionCatchUpDialog } from '@/components/misconceptions/ClassMisconceptions'
import type { ClassMisconception } from '@/lib/api'

const api = vi.hoisted(() => ({ getClassMisconceptions: vi.fn(), createMisconceptionCatchUp: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const mistake = (over: Partial<ClassMisconception> = {}): ClassMisconception => ({
  id: 4, name: 'Adună numitorii', chapter: null, students: 2, times: 3, sure: 1, questions: 5,
  hits: [
    { studentId: 10, fullName: 'Ana Pop', times: 2, sure: 1, rightSince: false },
    { studentId: 11, fullName: 'Ion Dobre', times: 1, sure: 0, rightSince: true },
  ],
  ...over,
})

describe('ClassMisconceptions', () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset())
  })

  it('lists who makes each mistake and opens a homework on it', async () => {
    api.getClassMisconceptions.mockResolvedValue({ classSize: 24, misconceptions: [mistake()] })
    render(<MemoryRouter><ClassMisconceptionsSection classId={2} /></MemoryRouter>)

    const list = await screen.findByTestId('class-misconceptions')
    expect(list).toHaveTextContent('Adună numitorii')
    expect(list).toHaveTextContent('2 din 24 de elevi · 3 răspunsuri, 1 cu „Știu sigur” · 1 a răspuns corect de atunci')
    expect(screen.getByRole('link', { name: 'Ana Pop' })).toHaveAttribute('href', '/admin/students/10')

    await userEvent.click(screen.getByRole('button', { name: 'Temă pe greșeala asta' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Temă pe o greșeală tipică')
  })

  it('points to the catalogue while no option is tagged', async () => {
    api.getClassMisconceptions.mockResolvedValue({ classSize: 24, misconceptions: [] })
    render(<MemoryRouter><ClassMisconceptionsSection classId={2} /></MemoryRouter>)

    expect(await screen.findByTestId('class-misconceptions-empty')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Catalogul de greșeli' })).toHaveAttribute('href', '/admin/greseli-tipice')
  })

  it('cannot give a homework without questions that have the mistake', async () => {
    api.getClassMisconceptions.mockResolvedValue({ classSize: 24, misconceptions: [mistake({ questions: 0 })] })
    render(<MemoryRouter><ClassMisconceptionsSection classId={2} /></MemoryRouter>)

    expect(await screen.findByRole('button', { name: 'Temă pe greșeala asta' })).toBeDisabled()
  })

  it('gives the homework to who has not fixed the mistake, with the questions asked for', async () => {
    const create = vi.fn().mockResolvedValue({ quizId: 9, assignmentId: 3, questionCount: 3 })
    const onCreated = vi.fn()
    const onClose = vi.fn()
    render(<MisconceptionCatchUpDialog misconception={mistake()} classId={2} onClose={onClose} onCreated={onCreated}
                                       createMisconceptionCatchUp={create} />)

    expect(screen.getByRole('checkbox', { name: 'Ana Pop (2 ori)' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Ion Dobre (1 dată, corect de atunci)' })).not.toBeChecked()
    expect(screen.getByLabelText('Câte întrebări')).toHaveValue(3)

    await userEvent.click(screen.getByRole('button', { name: 'Dă tema (1 elev)' }))

    expect(create).toHaveBeenCalledWith(4, expect.objectContaining({ schoolClassId: 2, studentIds: [10], count: 3 }))
    expect(onCreated).toHaveBeenCalledWith('Am dat tema pe „Adună numitorii” (3 întrebări) la 1 elev.')
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps the dialog open with the refusal', async () => {
    const create = vi.fn().mockRejectedValue(new Error('Unii dintre elevii aleși nu sunt în clasă'))
    render(<MisconceptionCatchUpDialog misconception={mistake()} classId={2} onClose={vi.fn()} onCreated={vi.fn()}
                                       createMisconceptionCatchUp={create} />)

    await userEvent.click(screen.getByRole('button', { name: 'Dă tema (1 elev)' }))

    expect(await screen.findByText('Unii dintre elevii aleși nu sunt în clasă')).toBeInTheDocument()
  })
})
