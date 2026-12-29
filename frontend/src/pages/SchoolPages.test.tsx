import { render, screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ClassTeachersDialog } from '@/components/ClassTeachersDialog'
import { PrincipalHome } from '@/components/home/PrincipalHome'
import { SchoolQuizzesDialog } from '@/components/SchoolQuizzesDialog'
import type { ClassTeacher, PrincipalClass, PrincipalClassDetail } from '@/lib/api'
import { navItems, roleLabel, secondaryNavItems } from '@/lib/roles'
import { formatPercent } from '@/lib/school'
import { PrincipalClassPage } from '@/pages/PrincipalClassPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const cls = (over: Partial<PrincipalClass> = {}): PrincipalClass => ({
  id: 3, name: '8A', students: 24, teachers: ['Ana Pop', 'Dan Ion'], average: 72.5, averageHidden: false,
  activeLast7Days: 18, papersLast30Days: 40, simulations: 6, ...over,
})

describe('7.5 roles and helpers', () => {
  it('names the principal and gives them only their board; the admin gets the schools page', () => {
    expect(roleLabel('PRINCIPAL')).toBe('Director')
    expect(navItems('PRINCIPAL').map((i) => i.to)).toEqual(['/'])
    expect(secondaryNavItems('ADMIN').map((i) => i.to)).toContain('/admin/scoli')
    expect(secondaryNavItems('TEACHER').map((i) => i.to)).not.toContain('/admin/scoli')
  })

  it('writes a percent the Romanian way', () => {
    expect(formatPercent(72.5)).toBe('72,5%')
    expect(formatPercent(null)).toBe('—')
  })
})

describe('7.5 principal', () => {
  it('shows each class of the school in numbers, linking to its page', async () => {
    const load = vi.fn().mockResolvedValue([cls(), cls({ id: 4, name: '8B', average: null, teachers: [] })])
    render(<MemoryRouter><PrincipalHome load={load} /></MemoryRouter>)
    const board = await screen.findByTestId('principal-home')
    expect(within(board).getByText('72,5%')).toBeInTheDocument()
    expect(within(board).getByText('Ana Pop, Dan Ion')).toBeInTheDocument()
    expect(within(board).getByText('Fără profesor')).toBeInTheDocument()
    expect(within(board).getByRole('link', { name: /8A/ })).toHaveAttribute('href', '/director/clase/3')
  })

  it('a class page lists its tests with their averages', async () => {
    const detail: PrincipalClassDetail = {
      id: 3, name: '8A', students: 24, teachers: ['Ana Pop'], average: 64, averageHidden: false,
      activeLast7Days: 10, simulations: 2,
      tests: [{ quizId: 9, title: 'Fracții', papers: 20, average: 58.3, averageHidden: false },
        { quizId: 10, title: 'Recuperare', papers: 1, average: null, averageHidden: true }],
    }
    const load = vi.fn().mockResolvedValue(detail)
    renderWithQuery(<MemoryRouter initialEntries={['/director/clase/3']}><Routes>
      <Route path="/director/clase/:classId" element={<PrincipalClassPage load={load} />} />
    </Routes></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: '8A' })).toBeInTheDocument()
    expect(load).toHaveBeenCalledWith(3)
    expect(screen.getByTestId('principal-class-numbers')).toHaveTextContent('64%')
    expect(screen.getByRole('row', { name: /Fracții/ })).toHaveTextContent('58,3%')
    expect(screen.getByRole('row', { name: /Recuperare/ })).toHaveTextContent('1prea puține lucrări')
  })
})

describe('7.5 co-teachers', () => {
  const owner: ClassTeacher = { teacherId: 1, name: 'Ana Pop', email: 'ana@x.ro', permission: 'FULL', owner: true }
  const grader: ClassTeacher = { teacherId: 2, name: 'Dan Ion', email: 'dan@x.ro', permission: 'GRADE', owner: false }

  it('adds a co-teacher with grading only, and removes one', async () => {
    const user = userEvent.setup()
    const api = {
      list: vi.fn().mockResolvedValueOnce([owner]).mockResolvedValueOnce([owner, grader]).mockResolvedValue([owner]),
      add: vi.fn().mockResolvedValue(grader),
      remove: vi.fn().mockResolvedValue(undefined),
    }
    render(<ClassTeachersDialog schoolClass={{ id: 3, name: '8A' }} onClose={() => {}} api={api} />)
    expect(await screen.findByText(/profesorul clasei/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Scoate pe Ana/ })).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Adaugă un coprofesor (email)'), 'dan@x.ro')
    await user.click(screen.getByRole('button', { name: 'Adaugă' }))
    expect(api.add).toHaveBeenCalledWith(3, { email: 'dan@x.ro', permission: 'GRADE' })
    expect(await screen.findByText('dan@x.ro · doar corectare')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Scoate pe Dan Ion' }))
    expect(api.remove).toHaveBeenCalledWith(3, 2)
    await waitFor(() => expect(screen.queryByText('Dan Ion')).not.toBeInTheDocument())
  })

  it('a teacher of another school (a 404) is told so without detail', async () => {
    const user = userEvent.setup()
    const api = { list: vi.fn().mockResolvedValue([owner]), add: vi.fn().mockRejectedValue(new Error('Request failed: 404')), remove: vi.fn() }
    render(<ClassTeachersDialog schoolClass={{ id: 3, name: '8A' }} onClose={() => {}} api={api} />)
    await user.type(await screen.findByLabelText('Adaugă un coprofesor (email)'), 'x@alta.ro')
    await user.click(screen.getByRole('button', { name: 'Adaugă' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nu există un profesor cu acest email în școala clasei')
  })
})

describe('7.5 tests shared with the school', () => {
  it('lists the colleagues’ tests with their author and copies one', async () => {
    const user = userEvent.setup()
    const list = vi.fn().mockResolvedValue([{ id: 9, title: 'Fracții', description: null, author: 'Ana Pop', questions: 12 }])
    const onCopy = vi.fn().mockResolvedValue(undefined)
    render(<SchoolQuizzesDialog onClose={() => {}} onCopy={onCopy} list={list} />)
    expect(await screen.findByText('de prof. Ana Pop · 12 întrebări')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copiază „Fracții” în testele mele' }))
    expect(onCopy).toHaveBeenCalledWith(expect.objectContaining({ id: 9 }))
  })
})
