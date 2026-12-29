import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WeeklyDigestPage } from '@/pages/WeeklyDigestPage'
import type { WeeklyDigest } from '@/lib/api'
import { clearCached, queryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getMyLatestDigest: vi.fn(),
  getChildLatestDigest: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const digest: WeeklyDigest = {
  studentName: 'Ana Pop',
  weekStart: '2026-11-23',
  weekEnd: '2026-11-29',
  quiet: false,
  questions: 14,
  testsHandedIn: 2,
  activeDays: 4,
  minutes: 45,
  grades: [{ quizTitle: 'Test fracții', score: 9, maxScore: 10 }],
  badges: [],
  homeworkMissed: 0,
  streak: 4,
}

beforeEach(() => {
  clearCached()
  api.getMyLatestDigest.mockReset()
  api.getChildLatestDigest.mockReset()
})

function at(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/saptamana" element={<WeeklyDigestPage />} />
        <Route path="/parent/children/:childId/saptamana" element={<WeeklyDigestPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('WeeklyDigestPage', () => {
  it("shows the student's week: the numbers, the grades, new badges, missed homework and the streak", async () => {
    api.getMyLatestDigest.mockResolvedValue({
      ...digest, questions: 1, testsHandedIn: 1, activeDays: 1, badges: ['Prima temă', 'Seria de 3'],
      homeworkMissed: 2, streak: 1,
    })
    at('/saptamana')
    expect(await screen.findByText('Test fracții')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Săptămâna ta' })).toBeInTheDocument()
    const stats = screen.getByTestId('digest-stats')
    expect(stats).toHaveTextContent('întrebare')
    expect(stats).toHaveTextContent('test predat')
    expect(stats).toHaveTextContent('zi cu lucru')
    expect(stats).toHaveTextContent('45minute (estimat)')
    expect(screen.getByText('Prima temă · Seria de 3')).toBeInTheDocument()
    expect(screen.getByText(/2 teme nepredate la termen\./)).toBeInTheDocument()
    expect(screen.getByText('Seria la recapitulare: 1 zi.')).toBeInTheDocument()
    expect(api.getChildLatestDigest).not.toHaveBeenCalled()
  })

  it('says every homework was handed in and leaves out empty grades and badges', async () => {
    api.getMyLatestDigest.mockResolvedValue({ ...digest, grades: [], streak: 0 })
    at('/saptamana')
    expect(await screen.findByText('Toate temele cu termen în săptămâna asta au fost predate.')).toBeInTheDocument()
    expect(screen.getByTestId('digest-stats')).toHaveTextContent('teste predate')
    expect(screen.queryByText('Note')).not.toBeInTheDocument()
    expect(screen.queryByText('Insigne noi')).not.toBeInTheDocument()
    expect(screen.queryByText(/Seria la recapitulare/)).not.toBeInTheDocument()
  })

  it('before the first Monday says when the summary comes', async () => {
    api.getMyLatestDigest.mockResolvedValue(null)
    at('/saptamana')
    expect(await screen.findByText(/Primul rezumat vine luni dimineață/)).toBeInTheDocument()
    expect(screen.getByText('Rezumatul vine lunea dimineața.')).toBeInTheDocument()
  })

  it('a quiet week sends the student to review', async () => {
    api.getMyLatestDigest.mockResolvedValue({ ...digest, quiet: true })
    at('/saptamana')
    expect(await screen.findByText('Săptămâna trecută a fost liniștită.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Începe recapitularea' })).toHaveAttribute('href', '/review')
    expect(screen.queryByTestId('digest-stats')).not.toBeInTheDocument()
  })

  it("a parent sees the child's week by name, a quiet one without the review button", async () => {
    api.getChildLatestDigest.mockResolvedValue({ ...digest, quiet: true })
    at('/parent/children/7/saptamana')
    expect(await screen.findByText('O săptămână liniștită.')).toBeInTheDocument()
    expect(api.getChildLatestDigest).toHaveBeenCalledWith(7)
    expect(screen.getByRole('heading', { name: 'Săptămâna lui Ana Pop' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Începe recapitularea' })).not.toBeInTheDocument()
  })

  it('a parent before the first digest sees the generic title; a failed load shows the error', async () => {
    api.getChildLatestDigest.mockResolvedValue(null)
    const first = at('/parent/children/7/saptamana')
    expect(await screen.findByText(/Primul rezumat vine/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Săptămâna copilului' })).toBeInTheDocument()
    first.unmount()

    clearCached()
    api.getMyLatestDigest.mockRejectedValue(new Error('Serverul nu răspunde.'))
    at('/saptamana')
    expect(await screen.findByText('Serverul nu răspunde.')).toBeInTheDocument()
  })

  it('shows the last digest at once when coming back while the refresh is still in flight', async () => {
    api.getMyLatestDigest.mockResolvedValueOnce(digest)
    const first = render(
      <MemoryRouter initialEntries={['/saptamana']}>
        <Routes><Route path="/saptamana" element={<WeeklyDigestPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Test fracții')).toBeInTheDocument()
    first.unmount()

    api.getMyLatestDigest.mockImplementationOnce(() => new Promise(() => undefined))
    render(
      <MemoryRouter initialEntries={['/saptamana']}>
        <Routes><Route path="/saptamana" element={<WeeklyDigestPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('Test fracții')).toBeInTheDocument()
    expect(screen.queryByTestId('skeleton-card')).not.toBeInTheDocument()
  })

  it("shows the week the student's home already loaded at once, and a child's never under it", async () => {
    queryClient.setQueryData(queryKeys.student.digest(), digest)
    api.getMyLatestDigest.mockReturnValue(new Promise(() => undefined))
    api.getChildLatestDigest.mockReturnValue(new Promise(() => undefined))
    const mine = at('/saptamana')
    expect(screen.getByTestId('digest-stats')).toBeInTheDocument()
    mine.unmount()

    at('/parent/children/4/saptamana')
    expect(screen.queryByTestId('digest-stats')).not.toBeInTheDocument()
    expect(api.getChildLatestDigest).toHaveBeenCalledWith(4)
  })
})
