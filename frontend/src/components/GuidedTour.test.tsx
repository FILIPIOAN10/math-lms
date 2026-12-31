import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GuidedTour } from '@/components/GuidedTour'
const usage = vi.hoisted(() => ({ track: vi.fn() }))
vi.mock('@/lib/usage', () => usage)
import { tourAllowedOn, tourSteps, type TourStep } from '@/lib/tour'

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
    expect(usage.track).not.toHaveBeenCalled()
  })

  it('"Sari peste" ends it at once', async () => {
    const onDone = vi.fn()
    render(<>{page()}<GuidedTour steps={STEPS} onDone={onDone} /></>)
    await userEvent.click(await screen.findByRole('button', { name: 'Sari peste' }))
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(usage.track).toHaveBeenCalledWith('TOUR_SKIPPED')
    expect(screen.queryByText('Primul')).not.toBeInTheDocument()
  })

  it('a stop hidden on this screen uses the first other place that is on it, with the words for that place', async () => {
    // jsdom lays nothing out, so here "on screen" is "not hidden".
    const had = Object.getOwnPropertyDescriptor(Element.prototype, 'checkVisibility')
    Object.defineProperty(Element.prototype, 'checkVisibility', {
      configurable: true,
      writable: true,
      value(this: Element) {
        return !(this as HTMLElement).hidden
      },
    })
    try {
      render(
        <>
          <button data-tour="group:Examen EN" hidden>Examen EN</button>
          <button data-tour="more">Mai mult</button>
          <GuidedTour
            steps={[{
              anchor: 'group:Examen EN', title: 'Examen EN', body: 'În meniul din stânga.',
              fallbacks: [{ anchor: '/plan', body: 'Pe bara cu iconițe.' }, { anchor: 'more', body: 'Sub „Mai mult”.' }],
            }]}
            onDone={vi.fn()}
          />
        </>,
      )
      expect(await screen.findByText('Sub „Mai mult”.')).toBeInTheDocument()
      expect(screen.getByText('1 din 1')).toBeInTheDocument()
      expect(screen.queryByText('În meniul din stânga.')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Mai mult' })).toHaveClass('ring-primary')
    } finally {
      if (had) Object.defineProperty(Element.prototype, 'checkVisibility', had)
      else delete (Element.prototype as Partial<Element>).checkVisibility
    }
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

describe("the student's tour", () => {
  it('stops only at links that every screen shows: the student has nothing under "Mai mult"', () => {
    const steps = tourSteps('STUDENT')
    expect(steps.map((s) => s.anchor)).toEqual(['/quizzes', '/exersez', '/progress', 'bell'])
    expect(steps.some((s) => s.fallbacks)).toBe(false)
  })
})
