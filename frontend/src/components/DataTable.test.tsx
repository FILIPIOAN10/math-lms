import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DataTable, Td, Th, Tr } from '@/components/DataTable'

describe('DataTable', () => {
  it('builds a named table with column and row headers, numbers aligned right', () => {
    render(
      <DataTable label="Note">
        <thead>
          <tr>
            <Th>Elev</Th>
            <Th numeric>Nota</Th>
          </tr>
        </thead>
        <tbody>
          <Tr>
            <Th scope="row">Ana</Th>
            <Td numeric>9,50</Td>
          </Tr>
        </tbody>
      </DataTable>,
    )
    const table = screen.getByRole('table', { name: 'Note' })
    expect(table).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Nota' })).toHaveClass('sticky', 'top-0', 'text-right')
    expect(screen.getByRole('rowheader', { name: 'Ana' })).toHaveClass('sticky', 'left-0')
    expect(screen.getByRole('cell', { name: '9,50' })).toHaveClass('text-right', 'tabular-nums')
  })
})
