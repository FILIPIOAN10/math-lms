import { screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TeacherWeekSection } from '@/components/home/TeacherWeekSection'
import type { TeacherDigest } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

axeAfterEach()

const api = vi.hoisted(() => ({ getTeacherDigest: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const show = () => renderWithQuery(<MemoryRouter><TeacherWeekSection /></MemoryRouter>)
const students = (n: number) => Array.from({ length: n }, (_, i) => ({ studentId: i + 1, fullName: `Elev ${i + 1}` }))
const week = (classes: TeacherDigest['classes']): TeacherDigest => ({ weekStart: '2026-12-21', weekEnd: '2026-12-27', classes })

describe('TeacherWeekSection', () => {
  beforeEach(() => api.getTeacherDigest.mockReset())

  it('says per class what waited, who handed in nothing and the weakest chapter', async () => {
    api.getTeacherDigest.mockResolvedValue(week([
      { classId: 1, className: '8A', toGrade: 3, noHomework: students(2), weakest: { title: 'Fracții', percent: 45 } },
      { classId: 2, className: '8B', toGrade: 0, noHomework: [], weakest: null },
    ]))
    show()

    const [first, second] = await screen.findAllByTestId('teacher-week')
    expect(first).toHaveTextContent('3 lucrări așteptau corectare.')
    expect(first).toHaveTextContent('Fără nicio temă predată: Elev 1, Elev 2')
    expect(first).toHaveTextContent('Capitolul cel mai slab: Fracții (45%)')
    expect(second).toHaveTextContent('8BNimic în urmă.')
    expect(screen.getByRole('link', { name: 'Elev 2' })).toHaveAttribute('href', '/admin/students/2')
  })

  it('names a few students and counts the rest', async () => {
    api.getTeacherDigest.mockResolvedValue(week([{ classId: 1, className: '8A', toGrade: 1, noHomework: students(9), weakest: null }]))
    show()
    const row = await screen.findByTestId('teacher-week')
    expect(row).toHaveTextContent('O lucrare aștepta corectare.')
    expect(row).toHaveTextContent('Elev 6 și încă 3')
  })

  it('shows nothing before the first Monday', async () => {
    api.getTeacherDigest.mockResolvedValue(null)
    const { container } = show()
    await waitFor(() => expect(api.getTeacherDigest).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
