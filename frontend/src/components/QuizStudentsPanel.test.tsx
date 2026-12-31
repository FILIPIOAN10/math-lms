import { screen, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type QuizStudentsDto } from '@/lib/api'
import { QuizStudentsPanel } from './QuizStudentsPanel'

const api = vi.hoisted(() => ({ getQuizStudents: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const data: QuizStudentsDto = {
  quizId: 10,
  maxScore: 30,
  classFocus: [
    { enChapterId: 2, code: 'G4', title: 'Arii', students: 2, percent: 33 },
    { enChapterId: null, code: null, title: 'Numere naturale', students: 1, percent: 60 },
  ],
  students: [
    {
      studentId: 8, fullName: 'Bogdan Pop', attemptId: 80, score: 10, missed: ['1', '3', '4'],
      focus: [{ enChapterId: 2, code: 'G4', title: 'Arii', earned: 0, possible: 10 }],
    },
    { studentId: 7, fullName: 'Ana Ionescu', attemptId: 70, score: 30, missed: [], focus: [], parentSeenAt: '2026-12-31T10:00:00Z' },
  ],
}

function renderPanel() {
  return renderWithQuery(<MemoryRouter><QuizStudentsPanel quizId={10} /></MemoryRouter>)
}

describe('QuizStudentsPanel', () => {
  beforeEach(() => {
    api.getQuizStudents.mockReset()
  })

  it('shows whose parent confirmed they saw the grade', async () => {
    api.getQuizStudents.mockResolvedValue(data)
    renderPanel()
    const [bogdan, ana] = await screen.findAllByTestId('student-focus')
    expect(ana).toHaveTextContent('Văzut de părinte, 31 dec. 2026')
    expect(bogdan).not.toHaveTextContent('Văzut')
  })

  it('says where the class should work first', async () => {
    api.getQuizStudents.mockResolvedValue(data)
    renderPanel()

    const line = await screen.findByTestId('class-focus')
    expect(line).toHaveTextContent('G4 Arii')
    expect(line).toHaveTextContent('2 elevi sub 70%')
    expect(within(line).getByRole('link', { name: /G4 Arii/ })).toHaveAttribute('href', '/capitole/2')
    // a textbook chapter has no EN page to open
    expect(line).toHaveTextContent('Numere naturale')
    expect(within(line).queryByRole('link', { name: /Numere naturale/ })).not.toBeInTheDocument()
  })

  it('lists each student, weakest first, with the grade, what to work on and the paper', async () => {
    api.getQuizStudents.mockResolvedValue(data)
    renderPanel()

    const rows = await screen.findAllByTestId('student-focus')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Bogdan Pop')
    expect(rows[0]).toHaveTextContent('nota 4')
    expect(rows[0]).toHaveTextContent('G4 Arii · 0 / 10 p')
    expect(rows[0]).toHaveTextContent('Greșite: 1, 3, 4')
    expect(within(rows[0]).getByRole('link', { name: 'Bogdan Pop' })).toHaveAttribute('href', '/admin/students/8')
    expect(within(rows[0]).getByRole('link', { name: /Vezi lucrarea/ })).toHaveAttribute('href', '/admin/grading?attempt=80')
    expect(rows[1]).toHaveTextContent('Totul corect')
  })

  it('says so when nobody is graded yet', async () => {
    api.getQuizStudents.mockResolvedValue({ ...data, students: [], classFocus: [] })
    renderPanel()

    expect(await screen.findByText(/Niciun elev nu a fost notat încă/)).toBeInTheDocument()
  })

  it('shows the error when the list cannot be read', async () => {
    api.getQuizStudents.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')))
    renderPanel()

    expect(await screen.findByText(/Nu ne putem conecta la server/)).toBeInTheDocument()
  })
})
