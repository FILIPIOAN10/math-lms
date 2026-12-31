import { screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { YearSummary } from '@/lib/api'
import { diplomaLines, timeWorked } from '@/lib/schoolYearSummary'
import { PrintDiplomaPage } from '@/pages/PrintDiplomaPage'
import { YearPage } from '@/pages/YearPage'
import { axeAfterEach } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

axeAfterEach()

const api = vi.hoisted(() => ({ getMyYear: vi.fn(), getChildYear: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const year = (over: Partial<YearSummary> = {}): YearSummary => ({
  studentName: 'Ana Pop', startYear: 2026, questions: 240, minutes: 750, tests: 9, badges: 3, mistakesLearned: 1,
  best: { title: 'Fracții', percent: 92 }, grown: { title: 'Ecuații', from: 40, to: 75 }, ...over,
})
const quiet = year({ questions: 0, minutes: 0, tests: 0, badges: 0, mistakesLearned: 0, best: null, grown: null })

function at(path: string) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/anul-meu" element={<YearPage />} />
        <Route path="/anul-meu/diploma" element={<PrintDiplomaPage />} />
        <Route path="/parent/children/:childId/an" element={<YearPage />} />
        <Route path="/parent/children/:childId/diploma" element={<PrintDiplomaPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  api.getMyYear.mockReset().mockResolvedValue(year())
  api.getChildYear.mockReset().mockResolvedValue(year())
  window.print = vi.fn()
})

describe('YearPage', () => {
  it('shows the student their year, the good chapters and the way to the diploma', async () => {
    at('/anul-meu')
    const stats = await screen.findByTestId('year-stats')
    expect(stats).toHaveTextContent('240întrebări lucrate')
    expect(stats).toHaveTextContent('12ore de lucru')
    expect(stats).toHaveTextContent('1greșeală învățată')
    expect(screen.getByText('Fracții, 92%')).toBeInTheDocument()
    expect(screen.getByText('Ecuații, de la 40% la 75%')).toBeInTheDocument()
    expect(screen.getByText('Anul școlar 2026–2027, până azi.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tipărește diploma' })).toHaveAttribute('href', '/anul-meu/diploma')
  })

  it("shows a parent their child's, by name", async () => {
    at('/parent/children/4/an')
    expect(await screen.findByText('Ana Pop, anul școlar 2026–2027, până azi.')).toBeInTheDocument()
    expect(api.getChildYear).toHaveBeenCalledWith(4)
    expect(screen.getByRole('link', { name: 'Tipărește diploma' })).toHaveAttribute('href', '/parent/children/4/diploma')
  })

  it('has no page of zeros and no diploma for a year with nothing in it', async () => {
    api.getMyYear.mockResolvedValue(quiet)
    at('/anul-meu')
    expect(await screen.findByText(/Încă nimic lucrat în anul școlar 2026–2027/)).toBeInTheDocument()
    expect(screen.queryByTestId('year-stats')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Tipărește diploma' })).not.toBeInTheDocument()
  })

  it('says why when the year does not load', async () => {
    api.getMyYear.mockRejectedValue(new Error('Serverul nu răspunde.'))
    at('/anul-meu')
    expect(await screen.findByText('Serverul nu răspunde.')).toBeInTheDocument()
  })
})

describe('PrintDiplomaPage', () => {
  it('prints itself with the name and the year', async () => {
    at('/anul-meu/diploma')
    const diploma = await screen.findByTestId('diploma')
    expect(diploma).toHaveTextContent('Ana Pop')
    expect(diploma).toHaveTextContent('în anul școlar 2026–2027')
    expect(diploma).toHaveTextContent('240 de întrebări lucrate')
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1))
  })

  it('stays blank and does not print with nothing to show', async () => {
    api.getChildYear.mockResolvedValue(quiet)
    at('/parent/children/4/diploma')
    expect(await screen.findByText('Diploma nu e gata')).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(window.print).not.toHaveBeenCalled()
  })
})

describe('schoolYearSummary', () => {
  it('counts in hours from two hours up', () => {
    expect(timeWorked(119)).toEqual({ value: 119, label: 'minute' })
    expect(timeWorked(120)).toEqual({ value: 2, label: 'ore' })
    expect(timeWorked(1)).toEqual({ value: 1, label: 'minut' })
  })

  it('leaves out of the diploma what there is none of', () => {
    expect(diplomaLines(year({ minutes: 45, tests: 1, badges: 0, mistakesLearned: 0, best: null, grown: null })))
      .toEqual(['240 de întrebări lucrate', '1 test dat', '45 de minute de lucru'])
  })
})
