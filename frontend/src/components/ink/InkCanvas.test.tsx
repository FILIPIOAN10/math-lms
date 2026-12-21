import { fireEvent, render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { InkCanvas } from '@/components/ink/InkCanvas'
import { PAGE_HEIGHT, PAGE_WIDTH, type InkPage } from '@/lib/ink'

const empty: InkPage = { strokes: [], past: [], future: [] }

beforeAll(() => {
  // jsdom has no layout and no pointer capture: the sheet is drawn at its page size, at the top left.
  HTMLCanvasElement.prototype.setPointerCapture = vi.fn()
  HTMLCanvasElement.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT, right: PAGE_WIDTH, bottom: PAGE_HEIGHT, x: 0, y: 0 }) as DOMRect
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never
})

function draw(canvas: HTMLElement, pointerType: string, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(canvas, { pointerType, pointerId: 1, button: 0, clientX: from[0], clientY: from[1] })
  fireEvent.pointerMove(canvas, { pointerType, pointerId: 1, clientX: to[0], clientY: to[1] })
  fireEvent.pointerUp(canvas, { pointerType, pointerId: 1 })
}

describe('InkCanvas', () => {
  it('a stroke drawn with the pen tool is added, and can be undone', () => {
    const onChange = vi.fn()
    render(<InkCanvas page={empty} tool="pen" color="#000" size={3} onChange={onChange} />)
    draw(screen.getByTestId('ink-canvas'), 'mouse', [10, 10], [50, 60])
    expect(onChange).toHaveBeenCalledTimes(1)
    const page = onChange.mock.calls[0][0] as InkPage
    expect(page.strokes).toHaveLength(1)
    expect(page.strokes[0]).toMatchObject({ color: '#000', size: 3 })
    expect(page.strokes[0].points.map(([x, y]) => [x, y])).toEqual([[10, 10], [50, 60]])
    expect(page.past).toEqual([[]])
    expect(page.future).toEqual([])
  })

  it('the right mouse button does not draw', () => {
    const onChange = vi.fn()
    render(<InkCanvas page={empty} tool="pen" color="#000" size={3} onChange={onChange} />)
    const canvas = screen.getByTestId('ink-canvas')
    fireEvent.pointerDown(canvas, { pointerType: 'mouse', pointerId: 1, button: 2, clientX: 1, clientY: 1 })
    fireEvent.pointerUp(canvas, { pointerType: 'mouse', pointerId: 1 })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('once a pen touched the sheet, a finger scrolls instead of drawing (palm rejection)', () => {
    const onChange = vi.fn()
    render(<InkCanvas page={empty} tool="pen" color="#000" size={3} onChange={onChange} />)
    const canvas = screen.getByTestId('ink-canvas')
    expect(canvas.style.touchAction).toBe('none')
    draw(canvas, 'pen', [10, 10], [20, 20])
    expect(canvas.style.touchAction).toBe('pan-x pan-y pinch-zoom')
    onChange.mockClear()
    draw(canvas, 'touch', [100, 100], [200, 200])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('the eraser takes away the strokes it touches, as one undo step', () => {
    const stroke = { color: '#000', size: 3, points: [[100, 100, 0.5], [120, 100, 0.5]] as [number, number, number][] }
    const far = { color: '#000', size: 3, points: [[900, 900, 0.5]] as [number, number, number][] }
    const page: InkPage = { strokes: [stroke, far], past: [], future: [] }
    const onChange = vi.fn()
    render(<InkCanvas page={page} tool="eraser" color="#000" size={3} onChange={onChange} />)
    draw(screen.getByTestId('ink-canvas'), 'mouse', [110, 100], [111, 101])
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0]).toEqual({ strokes: [far], past: [[stroke, far]], future: [] })
  })

  it('an eraser that touches nothing changes nothing', () => {
    const onChange = vi.fn()
    render(<InkCanvas page={empty} tool="eraser" color="#000" size={3} onChange={onChange} />)
    draw(screen.getByTestId('ink-canvas'), 'mouse', [10, 10], [20, 20])
    expect(onChange).not.toHaveBeenCalled()
  })
})
