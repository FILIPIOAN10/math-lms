import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminAttemptDetail, AdminItemReview } from '@/lib/api'

const api = vi.hoisted(() => ({ gradeOpenItem: vi.fn(), gradeOpenItemParts: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { OpenItemGrader } from '@/components/grading/OpenItemGrader'

const attempt = (status: AdminAttemptDetail['status'] = 'SUBMITTED') => ({ attemptId: 77, status } as AdminAttemptDetail)
const item = (over: Partial<AdminItemReview> = {}): AdminItemReview => ({
  itemId: 12, position: 0, type: 'OPEN', statement: 'Arată că...', points: 3, barem: 'Pasul 1: 1p',
  selectedOptionText: null, correctOptionText: null, correct: null, awardedPoints: null, photoUploaded: true,
  photoIds: [41, 42], teacherComment: null, ...over,
})

function renderGrader(it: AdminItemReview, status: AdminAttemptDetail['status'] = 'SUBMITTED') {
  const onGraded = vi.fn()
  render(
    <OpenItemGrader attempt={attempt(status)} item={it} bank={{ snippets: [], add: vi.fn(), remove: vi.fn() } as never}
                    autoFocus={false} onGraded={onGraded} registerFlush={vi.fn()} onStatus={vi.fn()}
                    aiOn={false} aiProposal={null} onRequestAiProposal={vi.fn()} />,
  )
  return { onGraded }
}

describe('OpenItemGrader', () => {
  afterEach(() => vi.resetAllMocks())

  it('shows the student\'s pages beside the barem', () => {
    renderGrader(item())
    const pages = screen.getAllByRole('img')
    expect(pages[0]).toHaveAttribute('alt', 'Rezolvarea trimisă de elev, pagina 1 din 2')
    expect(pages[1]).toHaveAttribute('src', '/api/admin/quiz/attempts/77/responses/12/photos/42')
    expect(screen.getByText('Barem')).toBeInTheDocument()
  })

  it('says so when the student sent no photo', () => {
    renderGrader(item({ photoIds: [], photoUploaded: false, barem: null }))
    expect(screen.getByText('Elevul nu a trimis nicio poză.')).toBeInTheDocument()
    expect(screen.queryByText('Barem')).toBeNull()
  })

  it('points for a whole answer are saved and the page hears the graded answer', async () => {
    api.gradeOpenItem.mockResolvedValue(undefined)
    const { onGraded } = renderGrader(item())
    await userEvent.click(screen.getByRole('radio', { name: '2' }))
    await waitFor(() => expect(api.gradeOpenItem).toHaveBeenCalledWith(77, 12, 2, null))
    await waitFor(() => expect(onGraded).toHaveBeenCalledWith(expect.objectContaining({ itemId: 12, awardedPoints: 2 })))
    expect(api.gradeOpenItemParts).not.toHaveBeenCalled()
  })

  it('a problem with requirements is saved part by part', async () => {
    api.gradeOpenItemParts.mockResolvedValue(undefined)
    renderGrader(item({
      points: 5,
      parts: [
        { id: 31, label: 'a', statement: 'a', points: 2, barem: null, awardedPoints: null },
        { id: 32, label: 'b', statement: 'b', points: 3, barem: null, awardedPoints: null },
      ] as AdminItemReview['parts'],
    }))
    await userEvent.click(screen.getAllByRole('radio', { name: '1' })[0])
    await waitFor(() => expect(api.gradeOpenItemParts).toHaveBeenCalled())
    const [attemptId, itemId, parts, comment] = api.gradeOpenItemParts.mock.calls[0]
    expect([attemptId, itemId, comment]).toEqual([77, 12, null])
    expect(parts).toEqual(expect.arrayContaining([{ partId: 31, points: 1 }]))
    expect(api.gradeOpenItem).not.toHaveBeenCalled()
  })

  it('a paper not handed in yet cannot be graded', () => {
    renderGrader(item(), 'IN_PROGRESS')
    const radios = screen.getAllByRole('radio')
    for (const radio of radios) expect(radio).toBeDisabled()
  })
})
