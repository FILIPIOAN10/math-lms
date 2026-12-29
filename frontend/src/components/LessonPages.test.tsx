import { screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { LessonPages } from '@/components/LessonPages'
import { renderWithQuery } from '@/test/query'

const pages = Array.from({ length: 6 }, (_, i) => (
  { photoId: i + 1, position: i, bookPage: 100 + i, markdown: `Textul paginii ${100 + i}.`, needsReview: false, reviewNote: null }))

const show = (linkedPage: number | null) => renderWithQuery(
  <MemoryRouter><LessonPages chapterId={1} pages={pages} linkedPage={linkedPage} photoIndexOf={() => -1} onOpenPhoto={vi.fn()} reviewOf={() => null} /></MemoryRouter>)

describe('LessonPages', () => {
  it('starts with the first page and ends with the whole lesson, in the order of the book', async () => {
    show(null)
    expect(screen.getAllByText(/^Textul paginii/)).toHaveLength(1)
    await waitFor(() => expect(screen.getAllByText(/^Textul paginii/).map((p) => p.textContent)).toEqual(pages.map((p) => p.markdown)))
  })

  it('has the page a link names from the start, with the ones above it', () => {
    show(4)
    expect(screen.getAllByText(/^Textul paginii/)).toHaveLength(4)
    expect(screen.getByTestId('lesson-page-4')).toHaveAttribute('data-linked', 'true')
  })
})
