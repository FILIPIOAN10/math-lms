import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery, testQueryClient } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DifferentiatedHomeworkDialog } from '@/components/DifferentiatedHomeworkDialog'
import type { AssignmentSummary, DifferentiationPreview } from '@/lib/api'
import { moveStudent } from '@/lib/differentiation'
import { queryKeys } from '@/lib/queryKeys'
import { AdminAssignmentsPage } from '@/pages/AdminAssignmentsPage'
import { DifferentiatedLevelsPage } from '@/pages/DifferentiatedLevelsPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  listEnChapters: vi.fn(),
  previewDifferentiation: vi.fn(),
  createDifferentiated: vi.fn(),
  listDifferentiated: vi.fn(),
  getDifferentiatedLevels: vi.fn(),
  listAssignments: vi.fn(),
  listQuizzes: vi.fn(),
  listClasses: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const preview = (danLevel = 1): DifferentiationPreview => ({
  students: [
    { studentId: 1, name: 'Ana Pop', level: 3, overridden: false, percent: 90, questions: 12 },
    { studentId: 2, name: 'Dan Ion', level: danLevel, overridden: danLevel !== 1, percent: null, questions: 0 },
  ],
  levels: [
    { level: 1, students: danLevel === 1 ? 1 : 0, wantEasy: 5, wantMedium: 3, wantHard: 0, haveEasy: 9, haveMedium: 9, haveHard: 0 },
    { level: 2, students: danLevel === 2 ? 1 : 0, wantEasy: 2, wantMedium: 5, wantHard: 1, haveEasy: 9, haveMedium: 9, haveHard: 0 },
    { level: 3, students: 1, wantEasy: 0, wantMedium: 3, wantHard: 5, haveEasy: 9, haveMedium: 9, haveHard: 0 },
  ],
  bank: 18,
  warnings: ['Nivel 3: doar 0 grele nevăzute (trebuie 5); se completează cu întrebări de alt tip.'],
})

const summary = (id: number, quizTitle: string): AssignmentSummary => ({
  id, quizId: id, quizTitle, schoolClassId: 1, schoolClassName: '8A', dueAt: new Date(Date.now() + 86_400_000).toISOString(),
  overdue: false, enrolled: 1, done: 0, late: 0, inProgress: 0, notStarted: 1, excused: 0, forStudents: 1, availableFrom: null,
  manualReminderAt: null,
} as AssignmentSummary)

describe('7.2 Teme diferențiate', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listEnChapters.mockResolvedValue([
      { id: 11, code: 'A2', title: 'Rapoarte', area: 'ALGEBRA' },
      { id: 12, code: 'G6', title: 'Cercul', area: 'GEOMETRY' },
    ])
  })

  it('moving a student keeps one override per student', () => {
    expect(moveStudent([{ studentId: 2, level: 3 }], 2, 1)).toEqual([{ studentId: 2, level: 1 }])
    expect(moveStudent([], 5, 2)).toEqual([{ studentId: 5, level: 2 }])
  })

  it('shows at once the EN chapters a page already loaded, without asking for them again', () => {
    const client = testQueryClient()
    client.setQueryData(queryKeys.chapters.en(), [{ id: 11, code: 'A2', title: 'Rapoarte', area: 'ALGEBRA' }])
    renderWithQuery(<DifferentiatedHomeworkDialog classes={[{ id: 4, name: '8A' } as never]} onClose={() => {}}
      onCreated={vi.fn()} />, { client })

    expect(screen.getByRole('checkbox', { name: /A2 Rapoarte/ })).toBeInTheDocument()
    expect(api.listEnChapters).not.toHaveBeenCalled()
  })

  it('previews the levels, lets the teacher move a student, then gives the homework', async () => {
    const user = userEvent.setup()
    api.previewDifferentiation.mockResolvedValueOnce(preview(1)).mockResolvedValueOnce(preview(2))
    api.createDifferentiated.mockResolvedValue({ id: 3, students: 2, questions: 16 })
    const onCreated = vi.fn()
    renderWithQuery(<DifferentiatedHomeworkDialog classes={[{ id: 4, name: '8A' } as never]} onClose={() => {}} onCreated={onCreated} />)

    await user.click(await screen.findByRole('checkbox', { name: /A2 Rapoarte/ }))
    await user.click(screen.getByRole('button', { name: 'Vezi nivelurile' }))
    expect(api.previewDifferentiation).toHaveBeenCalledWith(4, { chapterIds: [11], count: 8, overrides: [] })
    expect(await screen.findByTestId('differentiation-summary')).toHaveTextContent('Nivel 1 (de bază): 1 · Nivel 2: 0 · Nivel 3 (avansat): 1')
    expect(screen.getByTestId('differentiation-warnings')).toHaveTextContent('doar 0 grele nevăzute')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Mută pe Dan Ion la nivelul…' }), '2')
    await waitFor(() => expect(api.previewDifferentiation).toHaveBeenLastCalledWith(4,
      { chapterIds: [11], count: 8, overrides: [{ studentId: 2, level: 2 }] }))
    expect(await screen.findByText('(mutat)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Dă tema' }))
    await waitFor(() => expect(api.createDifferentiated).toHaveBeenCalledWith(4, expect.objectContaining({
      title: 'Temă pe A2', chapterIds: [11], count: 8, overrides: [{ studentId: 2, level: 2 }],
    })))
    expect(onCreated).toHaveBeenCalledWith({ students: 2, title: 'Temă pe A2', className: '8A' })
  })

  it('the homework page folds the per-student homeworks into one card', async () => {
    api.listAssignments.mockResolvedValue([summary(1, 'Fracții'), summary(21, 'Temă pe A2 · Ana Pop'), summary(22, 'Temă pe A2 · Dan Ion')])
    api.listQuizzes.mockResolvedValue([])
    api.listClasses.mockResolvedValue([])
    api.listDifferentiated.mockResolvedValue([{ id: 3, title: 'Temă pe A2', classId: 1, className: '8A',
      dueAt: new Date(Date.now() + 86_400_000).toISOString(), students: 2, handedIn: 1, assignmentIds: [21, 22],
      quizIds: [31, 32] }])
    renderWithQuery(
      <MemoryRouter initialEntries={['/admin/assignments']}>
        <Routes><Route path="/admin/assignments" element={<AdminAssignmentsPage />} /></Routes>
      </MemoryRouter>,
    )
    const card = await screen.findByTestId('differentiated-row')
    expect(card).toHaveTextContent('Diferențiată · 2 elevi')
    expect(card).toHaveTextContent('Predate 1/2')
    expect(within(card).getByRole('link', { name: 'Rezultate pe niveluri' })).toHaveAttribute('href', '/admin/teme-diferentiate/3')
    expect(screen.getAllByTestId('assignment-row')).toHaveLength(1)
    expect(screen.queryByText('Temă pe A2 · Ana Pop')).not.toBeInTheDocument()
  })

  it('the levels page shows each level’s average and who goes up next time', async () => {
    api.getDifferentiatedLevels.mockResolvedValue({
      id: 3, title: 'Temă pe A2', className: '8A', dueAt: '2026-12-10T18:00:00Z', questionCount: 8, chapters: ['A2 Rapoarte'],
      levels: [{ level: 1, average: 90, students: [{ studentId: 2, name: 'Dan Ion', assignmentId: 22, quizId: 9, overridden: false, handedIn: true, percent: 90, suggestUp: true }] }],
    })
    renderWithQuery(
      <MemoryRouter initialEntries={['/admin/teme-diferentiate/3']}>
        <Routes><Route path="/admin/teme-diferentiate/:id" element={<DifferentiatedLevelsPage />} /></Routes>
      </MemoryRouter>,
    )
    const level = await screen.findByTestId('level-1')
    expect(level).toHaveTextContent('media 90%')
    expect(level).toHaveTextContent('Data viitoare: nivelul 2')
    // each name opens that student's own test: on the Teste list they are one row under the homework's title
    expect(within(level).getByRole('link', { name: 'Dan Ion' })).toHaveAttribute('href', '/admin/quizzes/9')
  })
})
