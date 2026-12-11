import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChildTypicalMistakes, MyTypicalMistakes, StudentTypicalMistakes, TypicalMistakesList } from '@/components/misconceptions/TypicalMistakes'
import type { StudentMisconception } from '@/lib/api'

const api = vi.hoisted(() => ({
  getMyMisconceptions: vi.fn(), getChildMisconceptions: vi.fn(), getStudentMisconceptions: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const mistake = (over: Partial<StudentMisconception> = {}): StudentMisconception => ({
  id: 1, name: 'Adună numărătorii și numitorii', explanation: 'Aduci întâi la același numitor.',
  chapter: { id: 7, code: 'A3', title: 'Fracții' }, times: 2, tests: 2, sure: 2, lastAt: '2026-12-09T10:00:00Z',
  rightSince: false, ...over,
})

describe('TypicalMistakes', () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset())
  })

  it('shows the mistake, what to know, how often, the „Știu sigur” warning and the lesson', () => {
    render(<MemoryRouter><TypicalMistakesList items={[mistake()]} you /></MemoryRouter>)

    const list = screen.getByTestId('typical-mistakes')
    expect(list).toHaveTextContent('Adună numărătorii și numitorii')
    expect(list).toHaveTextContent('Aduci întâi la același numitor.')
    expect(list).toHaveTextContent('De 2 ori, în 2 teste')
    expect(list).toHaveTextContent('De fiecare dată ai zis „Știu sigur”')
    expect(screen.getByRole('link', { name: 'Lecția A3 · Fracții' })).toHaveAttribute('href', '/capitole/7')
  })

  it('tells a fixed mistake apart and keeps to the limit', () => {
    render(<MemoryRouter>
      <TypicalMistakesList items={[mistake({ id: 1, rightSince: true }), mistake({ id: 2, name: 'Confundă aria cu perimetrul' })]}
                           you={false} limit={1} />
    </MemoryRouter>)

    expect(screen.getByTestId('typical-mistakes')).toHaveTextContent('A răspuns corect de atunci.')
    expect(screen.queryByText('Confundă aria cu perimetrul')).not.toBeInTheDocument()
  })

  it('shows the student nothing until a typical mistake was made', async () => {
    api.getMyMisconceptions.mockResolvedValue([])
    const { container } = render(<MemoryRouter><MyTypicalMistakes /></MemoryRouter>)

    await vi.waitFor(() => expect(api.getMyMisconceptions).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it("gives the parent their child's list", async () => {
    api.getChildMisconceptions.mockResolvedValue([mistake()])
    render(<MemoryRouter><ChildTypicalMistakes childId={5} /></MemoryRouter>)

    expect(await screen.findByText('Greșeli tipice')).toBeInTheDocument()
    expect(screen.getByTestId('typical-mistakes')).toHaveTextContent('De fiecare dată a zis „Știu sigur”')
    expect(api.getChildMisconceptions).toHaveBeenCalledWith(5)
  })

  it('counts what is left to clear up for the teacher', async () => {
    api.getStudentMisconceptions.mockResolvedValue([mistake(), mistake({ id: 2, rightSince: true })])
    render(<MemoryRouter><StudentTypicalMistakes studentId={8} /></MemoryRouter>)

    expect(await screen.findByText('Greșeli tipice (1 de lămurit · 1 lămurite)')).toBeInTheDocument()
  })

  it('says when the list did not load', async () => {
    api.getStudentMisconceptions.mockRejectedValue(new Error('nu'))
    render(<MemoryRouter><StudentTypicalMistakes studentId={8} /></MemoryRouter>)

    expect(await screen.findByText('Greșelile tipice nu s-au încărcat.')).toBeInTheDocument()
  })
})
