import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type DifferentiationPreview, type SchoolClass } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({ listEnChapters: vi.fn(), previewDifferentiation: vi.fn(), createDifferentiated: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { DifferentiatedHomeworkDialog } from '@/components/DifferentiatedHomeworkDialog'

const classes = [{ id: 1, name: '8A' }, { id: 2, name: '8B' }] as SchoolClass[]
const chapters = [
  { id: 11, code: 'A1', title: 'Numere reale', area: 'ALGEBRA', parentId: null },
  { id: 21, code: 'G1', title: 'Triunghiul', area: 'GEOMETRY', parentId: null },
]
const preview = (level = 1): DifferentiationPreview => ({
  students: [{ studentId: 7, name: 'Ana', level, overridden: level !== 1, percent: 40, questions: 10 }],
  levels: [1, 2, 3].map((l) => ({ level: l, students: l === level ? 1 : 0, wantEasy: 4, wantMedium: 3, wantHard: 1, haveEasy: 9, haveMedium: 9, haveHard: 9 })) as DifferentiationPreview['levels'],
  bank: 27,
  warnings: [],
})

function renderDialog(list = classes) {
  const onClose = vi.fn()
  const onCreated = vi.fn()
  renderWithQuery(<DifferentiatedHomeworkDialog classes={list} onClose={onClose} onCreated={onCreated} />)
  return { onClose, onCreated }
}

describe('DifferentiatedHomeworkDialog', () => {
  beforeEach(() => api.listEnChapters.mockResolvedValue(chapters))
  afterEach(() => vi.resetAllMocks())

  it('needs a class and at least one chapter before the levels can be seen', async () => {
    renderDialog()
    const go = screen.getByRole('button', { name: 'Vezi nivelurile' })
    expect(go).toBeDisabled()
    await userEvent.selectOptions(screen.getByLabelText('Clasa'), '2')
    expect(go).toBeDisabled()
    await userEvent.click(await screen.findByRole('checkbox', { name: /A1 Numere reale/ }))
    expect(go).toBeEnabled()
  })

  it('more than 30 questions per student is not allowed', async () => {
    renderDialog([classes[0]])
    await userEvent.click(await screen.findByRole('checkbox', { name: /G1 Triunghiul/ }))
    const count = screen.getByLabelText('Întrebări pentru fiecare elev')
    await userEvent.clear(count)
    await userEvent.type(count, '31')
    expect(screen.getByRole('button', { name: 'Vezi nivelurile' })).toBeDisabled()
  })

  it('preview, move a student, then give the homework with a default title from the chapters', async () => {
    api.previewDifferentiation.mockResolvedValueOnce(preview(1)).mockResolvedValueOnce(preview(3))
    api.createDifferentiated.mockResolvedValue({ id: 1, students: 1, questions: 8 })
    const { onClose, onCreated } = renderDialog([classes[0]])
    await userEvent.click(await screen.findByRole('checkbox', { name: /A1 Numere reale/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Vezi nivelurile' }))

    expect(api.previewDifferentiation).toHaveBeenCalledWith(1, { chapterIds: [11], count: 8, overrides: [] })
    const shown = await screen.findByTestId('differentiation-preview')
    await userEvent.selectOptions(within(shown).getByLabelText('Mută pe Ana la nivelul…'), '3')
    await waitFor(() => expect(api.previewDifferentiation).toHaveBeenLastCalledWith(1,
      { chapterIds: [11], count: 8, overrides: [{ studentId: 7, level: 3 }] }))

    await userEvent.click(await screen.findByRole('button', { name: 'Dă tema' }))
    await waitFor(() => expect(api.createDifferentiated).toHaveBeenCalled())
    const [classId, body] = api.createDifferentiated.mock.calls[0]
    expect(classId).toBe(1)
    expect(body).toMatchObject({ title: 'Temă pe A1', chapterIds: [11], count: 8, overrides: [{ studentId: 7, level: 3 }] })
    expect(onCreated).toHaveBeenCalledWith({ students: 1, title: 'Temă pe A1', className: '8A' })
    expect(onClose).toHaveBeenCalled()
  })

  it('changing a choice drops the preview, so the levels are seen again', async () => {
    api.previewDifferentiation.mockResolvedValue(preview())
    renderDialog([classes[0]])
    await userEvent.click(await screen.findByRole('checkbox', { name: /A1/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Vezi nivelurile' }))
    await screen.findByTestId('differentiation-preview')
    await userEvent.click(screen.getByRole('checkbox', { name: /G1/ }))
    expect(screen.queryByTestId('differentiation-preview')).toBeNull()
    expect(screen.getByRole('button', { name: 'Vezi nivelurile' })).toBeInTheDocument()
  })

  it('a refused preview shows the error', async () => {
    api.previewDifferentiation.mockRejectedValue(new ApiError(400, ''))
    renderDialog([classes[0]])
    await userEvent.click(await screen.findByRole('checkbox', { name: /A1/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Vezi nivelurile' }))
    await waitFor(() => expect(document.querySelector('.text-destructive')).not.toBeNull())
    expect(screen.queryByTestId('differentiation-preview')).toBeNull()
  })
})
