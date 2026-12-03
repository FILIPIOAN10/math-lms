import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GuidedTour } from '@/components/GuidedTour'
import { tourAllowedOn, type TourStep } from '@/lib/tour'

const STEPS: TourStep[] = [
  { anchor: 'a', title: 'Primul', body: 'Despre primul.' },
  { anchor: 'missing', title: 'Lipsă', body: 'Nu are ancoră.' },
  { anchor: 'b', title: 'Al doilea', body: 'Despre al doilea.' },
]

function page() {
  return (
    <>
      <button data-tour="a">A</button>
      <button data-tour="b">B</button>
    </>
  )
}

describe('GuidedTour', () => {
  it('walks the stops that exist on the page, with "1 din 2", back and next, and ends with "Gata"', async () => {
    const onDone = vi.fn()
    render(<>{page()}<GuidedTour steps={STEPS} onDone={onDone} /></>)

    expect(await screen.findByText('Primul')).toBeInTheDocument()
    expect(screen.getByText('1 din 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Înapoi' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Următorul' }))
    expect(await screen.findByText('Al doilea')).toBeInTheDocument()
    expect(screen.getByText('2 din 2')).toBeInTheDocument()
    expect(screen.queryByText('Lipsă')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Înapoi' }))
    expect(await screen.findByText('Primul')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Următorul' }))
    await userEvent.click(screen.getByRole('button', { name: 'Gata' }))
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Al doilea')).not.toBeInTheDocument()
  })

  it('"Sari peste" ends it at once', async () => {
    const onDone = vi.fn()
    render(<>{page()}<GuidedTour steps={STEPS} onDone={onDone} /></>)
    await userEvent.click(await screen.findByRole('button', { name: 'Sari peste' }))
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Primul')).not.toBeInTheDocument()
  })

  it('with no stop on the page it shows nothing and does not count as seen', () => {
    const onDone = vi.fn()
    render(<GuidedTour steps={STEPS} onDone={onDone} />)
    expect(screen.queryByText('Primul')).not.toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
  })
})

describe('tourAllowedOn', () => {
  it('waits on a test being taken', () => {
    expect(tourAllowedOn('/quizzes/4/take')).toBe(false)
    expect(tourAllowedOn('/')).toBe(true)
  })
})
