import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { PrincipalHome } from '@/components/home/PrincipalHome'
import type { PrincipalClass } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const klass = (over: Partial<PrincipalClass> = {}): PrincipalClass => ({
  id: 3, name: '8B', students: 24, teachers: ['Popescu', 'Ionescu'], average: 72.5, averageHidden: false, activeLast7Days: 18,
  papersLast30Days: 40, simulations: 2, ...over,
})

const renderHome = (load: () => Promise<PrincipalClass[]>) =>
  renderWithQuery(<MemoryRouter><PrincipalHome load={load} /></MemoryRouter>)

describe('PrincipalHome', () => {
  it('one card per class, in numbers only, linking to the class', async () => {
    renderHome(() => Promise.resolve([klass(), klass({ id: 4, name: '5A', teachers: [], average: null })]))
    const card = await screen.findByRole('link', { name: /8B/ })
    expect(card).toHaveAttribute('href', '/director/clase/3')
    expect(card).toHaveTextContent('72,5%')
    expect(card).toHaveTextContent('Popescu, Ionescu')
    expect(card).toHaveTextContent('Activi în 7 zile18')
    const empty = screen.getByRole('link', { name: /5A/ })
    expect(empty).toHaveTextContent('Fără profesor')
    expect(empty).toHaveTextContent('—')
  })

  it('says there are too few papers in place of an average that would be somebody\'s grade', async () => {
    renderHome(() => Promise.resolve([klass({ average: null, averageHidden: true })]))
    expect(await screen.findByRole('link', { name: /8B/ })).toHaveTextContent('prea puține lucrări')
    expect(screen.getByText(/de la 5 elevi cu lucrări notate/)).toBeInTheDocument()
  })

  it('a school with no class yet says so', async () => {
    renderHome(() => Promise.resolve([]))
    expect(await screen.findByText('Nicio clasă încă')).toBeInTheDocument()
  })

  it('a failed load shows the error', async () => {
    renderHome(vi.fn().mockRejectedValue(new Error('Serverul nu răspunde')))
    expect(await screen.findByTestId('error-state')).toBeInTheDocument()
    expect(screen.queryByTestId('principal-home')).toBeNull()
  })
})
