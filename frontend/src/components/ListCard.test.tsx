import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ListCard, ListRow } from '@/components/ListCard'

describe('ListCard', () => {
  it('renders its rows as one named list', () => {
    render(
      <ListCard label="Teste">
        <ListRow>Simulare EN</ListRow>
        <ListRow>Fracții</ListRow>
      </ListCard>,
    )
    const list = screen.getByRole('list', { name: 'Teste' })
    expect(list.querySelectorAll('li')).toHaveLength(2)
  })

  it('shows grey lines and no list while loading', () => {
    render(<ListCard label="Teste" loading />)
    expect(screen.getByRole('status')).toHaveTextContent('Se încarcă...')
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.getAllByTestId('skeleton-row')).toHaveLength(4)
  })
})
