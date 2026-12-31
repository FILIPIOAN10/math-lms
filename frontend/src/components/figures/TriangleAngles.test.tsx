import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TriangleAngles } from '@/components/figures/TriangleAngles'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const values = () => screen.getByTestId('figure-values').textContent!
const corner = (name: string) => screen.getByRole('button', { name: `Punctul ${name}` })

describe('TriangleAngles', () => {
  beforeEach(() => {
    SVGElement.prototype.setPointerCapture = vi.fn()
    SVGSVGElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 150 }) as DOMRect
  })

  it('the arrows move a corner: the angles change, their sum stays 180°', async () => {
    render(<TriangleAngles />)
    const before = values()
    expect(before).toContain('= 180°')
    corner('A').focus()
    for (const key of ['{ArrowRight}', '{ArrowDown}', '{ArrowLeft}{ArrowLeft}', '{ArrowUp}']) {
      const last = values()
      await userEvent.keyboard(key)
      expect(values()).not.toBe(last)
      const shown = [...values().split('. ')[0].matchAll(/(\d+)°/g)].map((m) => Number(m[1]))
      expect(shown.reduce((s, n) => s + n, 0)).toBe(180)
      expect(values()).toContain('= 180°')
    }
  })

  it('a corner follows the finger, but never flattens the triangle', () => {
    render(<TriangleAngles />)
    const before = values()
    fireEvent.pointerMove(corner('A'), { clientX: 100, clientY: 40 }) // only passing over it
    expect(values()).toBe(before)
    fireEvent.pointerDown(corner('A'), { pointerType: 'touch', pointerId: 1 })
    fireEvent.pointerMove(corner('A'), { pointerType: 'touch', pointerId: 1, clientX: 30, clientY: 30 }) // straight above B
    expect(values()).toContain('∠B = 90°')
    fireEvent.pointerMove(corner('A'), { pointerType: 'touch', pointerId: 1, clientX: 90, clientY: 120 }) // on the side BC
    expect(values()).toContain('∠B = 90°')
    fireEvent.pointerUp(corner('A'), { pointerType: 'touch', pointerId: 1 })
  })
})
