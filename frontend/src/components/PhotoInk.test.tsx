import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PhotoInk } from '@/components/PhotoInk'
import type { Stroke } from '@/lib/ink'

/** jsdom has no layout: the photo is shown 100 × 200 at the top left (as it stands after any turn). */
beforeEach(() => {
  HTMLCanvasElement.prototype.setPointerCapture = vi.fn()
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never
  HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 200 }) as DOMRect
})

function renderInk(over: Partial<Parameters<typeof PhotoInk>[0]> = {}) {
  const onAdd = vi.fn<(stroke: Stroke) => void>()
  render(<PhotoInk src="/p/1" alt="Poza" strokes={[]} editable color="#dc2626" onAdd={onAdd} {...over} />)
  fireEvent.load(screen.getByRole('img', { name: 'Poza' }))
  return onAdd
}

function draw(pointerType: string, points: [number, number][]) {
  const canvas = screen.getByTestId('photo-ink')
  const at = ([clientX, clientY]: [number, number]) => ({ pointerType, pointerId: 1, button: 0, clientX, clientY })
  fireEvent.pointerDown(canvas, at(points[0]))
  points.slice(1).forEach((p) => fireEvent.pointerMove(canvas, at(p)))
  fireEvent.pointerUp(canvas, { pointerType, pointerId: 1 })
}
const xy = (stroke: Stroke) => stroke.points.map(([x, y]) => [x, y])

describe('PhotoInk', () => {
  it('hands over a whole line, as fractions of the photo; points on the same spot are not kept', () => {
    const onAdd = renderInk()
    draw('mouse', [[10, 20], [10, 20.1], [50, 100]])
    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onAdd.mock.calls[0][0]).toMatchObject({ color: '#dc2626', size: 0.005 })
    expect(xy(onAdd.mock.calls[0][0])).toEqual([[0.1, 0.1], [0.5, 0.5]])
  })

  it('a line that runs off the photo stops at its edge', () => {
    const onAdd = renderInk()
    draw('mouse', [[50, 100], [500, -30]])
    expect(xy(onAdd.mock.calls[0][0])).toEqual([[0.5, 0.5], [1, 0]])
  })

  // The point tapped is a tenth from the left and a quarter from the top of what is on the screen.
  it.each([
    [0, [0.1, 0.25]],
    [90, [0.25, 0.9]],
    [180, [0.9, 0.75]],
    [270, [0.75, 0.1]],
  ])('on a photo turned %i° the line lands on the photo, not on the screen', (turn, point) => {
    const onAdd = renderInk({ turn })
    draw('mouse', [[10, 50]])
    expect(xy(onAdd.mock.calls[0][0])).toEqual([point])
    expect(screen.getByTestId('photo-ink')).toHaveStyle({ transform: `rotate(${turn}deg)` })
  })

  it('once a pen touched it, a finger scrolls instead of writing', () => {
    const onAdd = renderInk()
    const canvas = screen.getByTestId('photo-ink')
    expect(canvas.style.touchAction).toBe('none')
    draw('pen', [[10, 10]])
    draw('touch', [[60, 60], [80, 80]])
    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(canvas.style.touchAction).toBe('pan-x pan-y pinch-zoom')
  })

  it('read only: lines without a pen, and nothing over a photo without lines', () => {
    const line: Stroke = { color: '#dc2626', size: 0.005, points: [[0.1, 0.1, 0.5]] }
    const { unmount } = render(<PhotoInk src="/p/2" alt="Cu linii" strokes={[line]} />)
    fireEvent.load(screen.getByRole('img', { name: 'Cu linii' }))
    draw('mouse', [[10, 10], [50, 50]])
    expect(screen.getByTestId('photo-ink')).toHaveClass('pointer-events-none')
    unmount()
    renderInk({ editable: false })
    expect(screen.queryByTestId('photo-ink')).not.toBeInTheDocument()
  })
})
