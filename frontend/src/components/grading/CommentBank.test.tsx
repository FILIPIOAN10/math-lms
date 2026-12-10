import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CommentSnippet } from '@/lib/api'

const api = vi.hoisted(() => ({
  listCommentSnippets: vi.fn(),
  createCommentSnippet: vi.fn(),
  deleteCommentSnippet: vi.fn(),
  markCommentSnippetUsed: vi.fn(),
}))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), ...api }))

import { ApiError } from '@/lib/api'
import { CommentBank } from '@/components/grading/CommentBank'
import { EMPTY_BANK, useCommentSnippets } from '@/lib/useCommentSnippets'

/** The grading form's comment box with the real bank behind it. */
function Harness({ initial = '', disabled = false }: { initial?: string; disabled?: boolean }) {
  const bank = useCommentSnippets()
  const [comment, setComment] = useState(initial)
  return (
    <>
      <textarea aria-label="Comentariu" value={comment} onChange={(e) => setComment(e.target.value)} />
      <CommentBank bank={bank} comment={comment} disabled={disabled}
                   onInsert={(text) => setComment((c) => (c ? `${c} ${text}` : text))} />
    </>
  )
}

const saved: CommentSnippet[] = [
  { id: 1, text: 'Atenție la semne.', useCount: 3 },
  { id: 2, text: 'Scrie toate etapele.', useCount: 0 },
]

describe('CommentBank', () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset())
    api.listCommentSnippets.mockResolvedValue(saved)
    api.markCommentSnippetUsed.mockResolvedValue(undefined)
  })

  it('a tap on a saved comment adds it to the comment and counts the use', async () => {
    render(<Harness initial="Bine." />)

    await userEvent.click(await screen.findByRole('button', { name: 'Atenție la semne.' }))

    expect(screen.getByLabelText('Comentariu')).toHaveValue('Bine. Atenție la semne.')
    expect(api.markCommentSnippetUsed).toHaveBeenCalledWith(1)
  })

  it('a use that fails to be counted is ignored', async () => {
    api.markCommentSnippetUsed.mockRejectedValue(new Error('offline'))
    render(<Harness />)

    await userEvent.click(await screen.findByRole('button', { name: 'Scrie toate etapele.' }))

    expect(screen.getByLabelText('Comentariu')).toHaveValue('Scrie toate etapele.')
  })

  it('saves the current comment once; an already saved one cannot be saved again', async () => {
    api.createCommentSnippet.mockResolvedValue({ id: 3, text: 'Calcul corect.', useCount: 0 })
    render(<Harness />)
    await screen.findByRole('button', { name: 'Atenție la semne.' })
    expect(screen.getByRole('button', { name: '⭐ Salvează ca frecvent' })).toBeDisabled() // empty comment

    await userEvent.type(screen.getByLabelText('Comentariu'), '  Calcul corect. ')
    await userEvent.click(screen.getByRole('button', { name: '⭐ Salvează ca frecvent' }))

    expect(api.createCommentSnippet).toHaveBeenCalledWith('Calcul corect.')
    expect(await screen.findByRole('button', { name: 'Calcul corect.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '⭐ E în comentariile frecvente' })).toBeDisabled()
  })

  it('the same text in other letters counts as saved', async () => {
    render(<Harness initial="ATENȚIE LA SEMNE." />)

    expect(await screen.findByRole('button', { name: '⭐ E în comentariile frecvente' })).toBeDisabled()
  })

  it('a refused save shows why', async () => {
    api.createCommentSnippet.mockRejectedValue(new ApiError(409, 'Ai deja 50 de comentarii salvate.'))
    render(<Harness initial="Nou" />)
    await screen.findByRole('button', { name: 'Atenție la semne.' })

    await userEvent.click(screen.getByRole('button', { name: '⭐ Salvează ca frecvent' }))

    expect(await screen.findByText(/Ai deja 50 de comentarii salvate/)).toBeInTheDocument()
  })

  it('× takes a comment off the list with an undo that puts it back', async () => {
    api.deleteCommentSnippet.mockResolvedValue(undefined)
    api.createCommentSnippet.mockResolvedValue({ id: 4, text: 'Atenție la semne.', useCount: 0 })
    render(<Harness />)

    await userEvent.click(await screen.findByRole('button', { name: 'Scoate „Atenție la semne.” din comentariile frecvente' }))

    expect(api.deleteCommentSnippet).toHaveBeenCalledWith(1)
    expect(screen.queryByRole('button', { name: 'Atenție la semne.' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Scos din comentariile frecvente.')

    await userEvent.click(screen.getByRole('button', { name: 'Anulează' }))

    expect(api.createCommentSnippet).toHaveBeenCalledWith('Atenție la semne.')
    expect(await screen.findByRole('button', { name: 'Atenție la semne.' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('a refused removal keeps the comment and offers no undo', async () => {
    api.deleteCommentSnippet.mockRejectedValue(new ApiError(500, 'Nu s-a putut șterge.'))
    render(<Harness />)

    await userEvent.click(await screen.findByRole('button', { name: 'Scoate „Scrie toate etapele.” din comentariile frecvente' }))

    expect(await screen.findByText(/Nu s-a putut șterge/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Scrie toate etapele.' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Anulează' })).not.toBeInTheDocument()
  })

  it('while the paper is locked the chips cannot be added', async () => {
    render(<Harness initial="x" disabled />)

    expect(await screen.findByRole('button', { name: 'Atenție la semne.' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '⭐ Salvează ca frecvent' })).toBeDisabled()
  })

  it('grading works without the saved comments when they fail to load', async () => {
    api.listCommentSnippets.mockRejectedValue(new Error('offline'))
    render(<Harness initial="x" />)

    await waitFor(() => expect(api.listCommentSnippets).toHaveBeenCalled())
    expect(screen.queryByRole('list', { name: 'Comentarii frecvente' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '⭐ Salvează ca frecvent' })).toBeEnabled()
  })

  it('the empty bank does nothing', async () => {
    expect(EMPTY_BANK.snippets).toEqual([])
    await expect(EMPTY_BANK.save('x')).resolves.toBeNull()
    await expect(EMPTY_BANK.remove(1)).resolves.toBeNull()
    expect(EMPTY_BANK.markUsed(1)).toBeUndefined()
  })
})
