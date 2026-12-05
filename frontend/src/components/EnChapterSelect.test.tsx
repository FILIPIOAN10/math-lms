import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EnChapterSelect } from '@/components/EnChapterSelect'
import type { EnChapterSummary } from '@/lib/api'

const chapter = (id: number, title: string, area: EnChapterSummary['area'] = 'ALGEBRA'): EnChapterSummary => ({
  id, code: `${area === 'ALGEBRA' ? 'A' : 'G'}${id}`, title, area, position: id, parentId: null, bookPage: null, photoCount: 0, exampleCount: 0,
})

const many = [
  ...Array.from({ length: 14 }, (_, i) => chapter(i + 1, `Algebră ${i + 1}`)),
  chapter(20, 'Ecuații'),
  chapter(21, 'Triunghiuri', 'GEOMETRY'),
  chapter(22, 'Cercul', 'GEOMETRY'),
]

const optionTexts = () => screen.getAllByRole('option').map((o) => o.textContent)

describe('EnChapterSelect', () => {
  it('has no search box for a short list', () => {
    render(<EnChapterSelect id="c" label="Capitol" value="" onChange={vi.fn()} chapters={many.slice(0, 5)} />)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('narrows a long list by what is typed, without diacritics, keeping the chosen chapter', async () => {
    render(<EnChapterSelect id="c" label="Capitol" value="21" onChange={vi.fn()} chapters={many} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Caută în lista: Capitol' }), 'ecuatii')
    expect(optionTexts()).toEqual(['Automat (după enunț, apoi după locul din test)', 'A20 Ecuații', 'G21 Triunghiuri'])
    expect(screen.getByRole('combobox')).toHaveValue('21')
  })
})
