import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WeeklyDigestPage } from '@/pages/WeeklyDigestPage'
import type { WeeklyDigest } from '@/lib/api'
import { clearCached } from '@/lib/useCached'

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

describe('WeeklyDigestPage', () => {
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
    expect(screen.queryByTestId('loading-cards')).not.toBeInTheDocument()
  })
})