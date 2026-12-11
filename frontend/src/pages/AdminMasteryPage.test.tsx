import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminMasteryPage } from '@/pages/AdminMasteryPage'
import { type AssignmentSummary, type ClassGoalRow, type ClassMastery, type QuizSummary } from '@/lib/api'

const api = vi.hoisted(() => ({
  getClassMastery: vi.fn(), listClasses: vi.fn(), getClassReview: vi.fn(), listQuizzes: vi.fn(), listAssignments: vi.fn(),
  createCatchUpAssignment: vi.fn(), downloadClassGrades: vi.fn(),
  getClassTutorQuestions: vi.fn(() => Promise.resolve([])),
  getClassAnnouncements: vi.fn(() => Promise.resolve([])),
  getClassLeaderboard: vi.fn(() => Promise.resolve(false)), setClassLeaderboard: vi.fn(() => Promise.resolve(true)),
  getClassEnGoals: vi.fn((): Promise<ClassGoalRow[]> => Promise.resolve([])),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
const download = vi.hoisted(() => ({ saveBlob: vi.fn() }))
vi.mock('@/lib/download', () => download)

const grid: ClassMastery = {
  chapters: [
    { id: 1, title: 'Fracții', bookTitle: 'Algebra' },
    { id: 2, title: 'Ecuații', bookTitle: 'Algebra' },
    { id: 3, title: 'Triunghiuri', bookTitle: 'Geometrie' },
  ],
  students: [
    { studentId: 4, fullName: 'Ana Student', cells: [
      { chapterId: 1, percent: 90, questions: 4 }, { chapterId: 2, percent: 40, questions: 2 }, { chapterId: 3, percent: null, questions: 0 },
    ] },
    { studentId: 5, fullName: 'Radu Nou', cells: [
      { chapterId: 1, percent: 60, questions: 4 }, { chapterId: 2, percent: null, questions: 0 }, { chapterId: 3, percent: null, questions: 0 },
    ] },
  ],
}

function renderPage() {
  return renderWithQuery(
    <MemoryRouter initialEntries={['/admin/classes/8/mastery']}>
      <Routes>
        <Route path="/admin/classes/:classId/mastery" element={<AdminMasteryPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('AdminMasteryPage', () => {
  beforeEach(() => {
    api.getClassMastery.mockReset().mockResolvedValue(grid)
    api.listClasses.mockReset().mockResolvedValue([{ id: 8, name: 'Clasa a 8-a', description: null }])
    api.getClassReview.mockReset().mockResolvedValue([
      { studentId: 4, fullName: 'Ana Student', doneToday: 5, remainingToday: 0, streak: 4, totalCards: 9, mastered: 2, lastReviewOn: '2026-10-11' },
      { studentId: 5, fullName: 'Radu Nou', doneToday: 0, remainingToday: 6, streak: 0, totalCards: 6, mastered: 0, lastReviewOn: null },
    ])
  })

  it("shows each student's EN estimate against their target, the ones behind in red", async () => {
    api.getClassEnGoals.mockResolvedValueOnce([
      { studentId: 4, fullName: 'Ana Student', grade: 7.4, low: 7.1, high: 7.7, target: 9, expectedToday: 8.1, behind: true },
      { studentId: 5, fullName: 'Radu Nou', grade: null, low: null, high: null, target: null, expectedToday: null, behind: false },
    ])

    renderPage()

    const section = await screen.findByRole('region', { name: 'Nota estimată la EN și ținta' })
    expect(api.getClassEnGoals).toHaveBeenCalledWith(8)
    const ana = within(section).getByRole('row', { name: /Ana Student/ })
    expect(ana).toHaveTextContent('~7,40')
    expect(ana).toHaveTextContent('9,00')
    expect(within(ana).getByText('în urmă')).toBeInTheDocument()
    expect(within(ana).getByRole('link', { name: 'Ana Student' })).toHaveAttribute('href', '/admin/students/4')
    const radu = within(section).getByRole('row', { name: /Radu Nou/ })
    expect(radu).toHaveTextContent('prea puține răspunsuri')
    expect(radu).toHaveTextContent('fără țintă')
    expect(within(radu).queryByText('în urmă')).not.toBeInTheDocument()
  })

  it('leaves the estimates out when nobody in the class has a target or an estimate yet', async () => {
    api.getClassEnGoals.mockResolvedValueOnce([
      { studentId: 5, fullName: 'Radu Nou', grade: null, low: null, high: null, target: null, expectedToday: null, behind: false },
    ])

    renderPage()

    await screen.findByRole('region', { name: 'Recapitulare zilnică' })
    expect(screen.queryByRole('region', { name: 'Nota estimată la EN și ținta' })).not.toBeInTheDocument()
  })

  it('shows who keeps up with the daily review', async () => {
    renderPage()

    const section = await screen.findByRole('region', { name: 'Recapitulare zilnică' })
    const ana = within(section).getByRole('row', { name: /Ana Student/ })
    expect(ana).toHaveTextContent('5 / 5')
    expect(ana).toHaveTextContent('4 zile')
    expect(ana).toHaveTextContent('2 din 9')
    const radu = within(section).getByRole('row', { name: /Radu Nou/ })
    expect(radu).toHaveTextContent('0 / 6')
    expect(radu).toHaveTextContent('niciodată')
    expect(api.getClassReview).toHaveBeenCalledWith(8)
  })

  it('says when the daily review could not load, and "Reîncearcă" loads it again', async () => {
    const rows = await api.getClassReview()
    api.getClassReview.mockReset().mockRejectedValueOnce(new Error('Serverul nu răspunde.')).mockResolvedValue(rows)
    renderPage()

    const section = await screen.findByRole('region', { name: 'Recapitulare zilnică' })
    expect(within(section).getByText(/Serverul nu răspunde/)).toBeInTheDocument()
    await userEvent.click(within(section).getByRole('button', { name: 'Reîncearcă' }))

    const table = await screen.findByRole('table', { name: 'Recapitulare zilnică pe elevi' })
    expect(within(table).getByRole('row', { name: /Ana Student/ })).toBeInTheDocument()
    expect(screen.queryByText(/Serverul nu răspunde/)).not.toBeInTheDocument()
    expect(api.getClassMastery).toHaveBeenCalledTimes(1) // only the review was loaded again
  })

  it('is titled with the class and loads its grid', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Pe capitole — Clasa a 8-a' })).toBeInTheDocument()
    expect(api.getClassMastery).toHaveBeenCalledWith(8)
  })

  it('shows students against chapters, books as column groups, each cell with its percent', async () => {
    renderPage()
    const table = await screen.findByRole('table', { name: 'Nivel pe capitole' })

    expect(within(table).getByRole('columnheader', { name: 'Algebra' })).toHaveAttribute('colspan', '2')
    expect(within(table).getByRole('columnheader', { name: 'Triunghiuri' })).toBeInTheDocument()
    const ana = within(table).getByRole('row', { name: /Ana Student/ })
    expect(within(ana).getByRole('cell', { name: 'Ana Student, Fracții: 90%, Stăpânit' })).toHaveTextContent('90%')
    expect(within(ana).getByRole('cell', { name: 'Ana Student, Triunghiuri: Fără date' })).toHaveTextContent('—')
  })

  it("adds the class average under each chapter, from the students who have data", async () => {
    renderPage()
    const average = within(await screen.findByRole('table', { name: 'Nivel pe capitole' })).getByRole('row', { name: /Media clasei/ })
    const cells = within(average).getAllByRole('cell')
    expect(cells.map((c) => c.textContent)).toEqual(['75%din 2 elevi', '40%din 1 elev', '—'])
  })

  it('does not colour an average of fewer than 3 students as if it were the whole class', async () => {
    const three = { ...grid, students: [...grid.students, { ...grid.students[0], studentId: 6, fullName: 'Ioana' }] }
    api.getClassMastery.mockResolvedValue(three)
    renderPage()
    const average = within(await screen.findByRole('table', { name: 'Nivel pe capitole' })).getByRole('row', { name: /Media clasei/ })
    const [fractii, ecuatii] = within(average).getAllByRole('cell')
    expect(fractii).toHaveTextContent('80%') // 90, 60, 90 - three students: a real class average, coloured
    expect(fractii).not.toHaveTextContent('elevi')
    expect(fractii.className).toMatch(/success/)
    expect(ecuatii).toHaveTextContent('40%din 2 elevi')
    expect(ecuatii.className).not.toMatch(/rose|red|destructive|amber|emerald|success|warning/)
  })

  it('explains what to do when the class has no chapters', async () => {
    api.getClassMastery.mockResolvedValue({ chapters: [], students: [] })
    renderPage()
    expect(await screen.findByText(/Clasa nu are încă capitole/)).toBeInTheDocument()
  })

  it('reminds the teacher that only tagged quizzes count when nothing has data yet', async () => {
    api.getClassMastery.mockResolvedValue({
      chapters: grid.chapters,
      students: grid.students.map((s) => ({ ...s, cells: s.cells.map((c) => ({ ...c, percent: null, questions: 0 })) })),
    })
    renderPage()
    expect(await screen.findByText(/Leagă testele de capitole/)).toBeInTheDocument()
  })

  it('gives catch-up homework to the students weak on a chapter, from its column', async () => {
    const user = userEvent.setup()
    api.listQuizzes.mockReset().mockResolvedValue([
      { id: 70, title: 'Ecuații — exersare', status: 'PUBLISHED', schoolClassId: null, chapterId: 2 } as QuizSummary,
    ])
    api.listAssignments.mockReset().mockResolvedValue([])
    api.createCatchUpAssignment.mockReset().mockResolvedValue(
      { id: 12, quizTitle: 'Ecuații — exersare', forStudents: 1, dueAt: '2026-11-16T18:00:00Z' } as AssignmentSummary)
    renderPage()

    const button = await screen.findByRole('button', { name: 'Temă de recuperare la Ecuații' })
    expect(button).toHaveTextContent('Temă (1)') // only Ana is below 50% there
    await user.click(button)
    expect(await screen.findByLabelText('Ana Student (40%)')).toBeChecked()
    expect(screen.getByLabelText('Radu Nou (fără date)')).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Dă tema (1 elev)' }))

    expect(api.createCatchUpAssignment).toHaveBeenCalledWith(
      expect.objectContaining({ quizId: 70, schoolClassId: 8, studentIds: [4] }))
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('Tema „Ecuații — exersare” a fost dată la 1 elev')
    expect(within(status).getByRole('link', { name: 'Vezi tema' })).toHaveAttribute('href', '/admin/assignments?open=12')
  })
  it("opens the download dialog and downloads the class's grades named after the class", async () => {
    const file = new Blob(['Elev;Test'])
    api.downloadClassGrades.mockResolvedValue(file)
    renderPage()

    await screen.findByRole('heading', { level: 1, name: /Clasa a 8-a/ }) // the class name has loaded: it names the file
    await userEvent.click(screen.getByRole('button', { name: 'Descarcă notele' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Toate notele' }))
    await userEvent.click(screen.getByRole('radio', { name: /CSV/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Descarcă' }))

    await waitFor(() => expect(download.saveBlob).toHaveBeenCalledWith(file, 'note-Clasa a 8-a.csv'))
    expect(api.downloadClassGrades).toHaveBeenCalledWith(8, 'csv', {})
  })

})
