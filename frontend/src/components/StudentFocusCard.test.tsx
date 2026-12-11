import { screen, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type ProgressPointDto, type WeakSpot } from '@/lib/api'
import { StudentFocusCard } from './StudentFocusCard'

const api = vi.hoisted(() => ({ getStudentWeakSpots: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const spot = (over: Partial<WeakSpot> = {}): WeakSpot => ({
  chapterId: 9, code: 'A3', title: 'Puteri', percent: 33, questions: 3, recentWrong: 0, recentAnswered: 0,
  sureWrong: 0, lastAnsweredAt: new Date().toISOString(), lessonChapterId: 4, lessonSectionId: null, ready: true, gradeGain: null, ...over,
})

const point = (score: number): ProgressPointDto => ({
  attemptId: score, quizId: 1, quizTitle: 'T', submittedAt: '2026-11-01T10:00:00Z', score, maxScore: 10, percent: score * 10,
})

function renderCard(progress: ProgressPointDto[] = [point(4), point(4), point(6)]) {
  return renderWithQuery(<MemoryRouter><StudentFocusCard studentId={7} progress={progress} /></MemoryRouter>)
}

describe('StudentFocusCard', () => {
  beforeEach(() => {
    api.getStudentWeakSpots.mockReset()
  })

  it('sums up the grades and where they are going', async () => {
    api.getStudentWeakSpots.mockResolvedValue([])
    renderCard()

    const line = await screen.findByTestId('student-trend')
    expect(line).toHaveTextContent('Media: nota 5,20 din 3 teste')
    expect(line).toHaveTextContent('Ultimele: 4,60 · 4,60 · 6,40')
    expect(line).toHaveTextContent('în creștere')
  })

  it('lists the weakest chapters, about the student, with the lesson', async () => {
    api.getStudentWeakSpots.mockResolvedValue([spot(), spot({ chapterId: 5, code: 'G1', title: 'Unghiuri', ready: false })])
    renderCard()

    const items = await screen.findAllByTestId('student-weak-spot')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('A3 Puteri')
    expect(items[0]).toHaveTextContent('Are 33% din puncte')
    expect(within(items[0]).getByRole('link', { name: /Deschide lecția/ })).toHaveAttribute('href', '/capitole/4')
    expect(within(items[1]).queryByRole('link')).not.toBeInTheDocument()
    expect(api.getStudentWeakSpots).toHaveBeenCalledWith(7)
  })

  it('says when no chapter is weak', async () => {
    api.getStudentWeakSpots.mockResolvedValue([])
    renderCard()

    expect(await screen.findByText(/Niciun capitol sub 70%/)).toBeInTheDocument()
  })

  it('says when there is nothing to judge by yet', async () => {
    api.getStudentWeakSpots.mockResolvedValue([])
    renderCard([])

    expect(await screen.findByText(/Încă nu are niciun test notat/)).toBeInTheDocument()
    expect(screen.queryByTestId('student-trend')).not.toBeInTheDocument()
  })
})
