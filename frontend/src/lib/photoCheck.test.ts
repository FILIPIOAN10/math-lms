import { describe, expect, it } from 'vitest'
import { measurePhoto, photoProblemOf } from './photoCheck'

const W = 160
const H = 160

/** A page: light paper with thin dark strokes every few pixels, like print. */
function page(paper: number, ink: number): number[] {
  const grey = new Array<number>(W * H).fill(paper)
  for (let y = 10; y < H - 10; y += 6) {
    for (let x = 10; x < W - 10; x += 3) grey[y * W + x] = ink
  }
  return grey
}

type Line = [x0: number, y0: number, x1: number, y1: number]

/** A blank page with a few pen strokes on it. */
function strokes(lines: Line[], paper = 230, ink = 40): number[] {
  const grey = new Array<number>(W * H).fill(paper)
  for (const [x0, y0, x1, y1] of lines) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let k = 0; k <= steps; k++) {
      grey[Math.round(y0 + ((y1 - y0) * k) / steps) * W + Math.round(x0 + ((x1 - x0) * k) / steps)] = ink
    }
  }
  return grey
}

/** "x = 4" in one corner: the rest of the sheet is blank. */
const SHORT_ANSWER = strokes([
  [24, 24, 34, 34], [34, 24, 24, 34], [40, 27, 48, 27], [40, 31, 48, 31], [60, 22, 54, 30], [54, 30, 64, 30], [60, 24, 60, 36],
])

/** Each pixel becomes the average of the ones along the way: the phone moved while the photo was taken. */
function moved(grey: number[], dx: number, dy: number): number[] {
  const steps = Math.max(Math.abs(dx), Math.abs(dy))
  return grey.map((_, i) => {
    let sum = 0
    for (let k = 0; k <= steps; k++) {
      const x = Math.min(W - 1, (i % W) + Math.round((dx * k) / steps))
      const y = Math.min(H - 1, Math.floor(i / W) + Math.round((dy * k) / steps))
      sum += grey[y * W + x]
    }
    return sum / (steps + 1)
  })
}

/** Each pixel becomes the average of the square around it: an out-of-focus photo. */
function blurred(grey: number[], radius: number): number[] {
  return grey.map((_, i) => {
    const x0 = i % W
    const y0 = Math.floor(i / W)
    let sum = 0
    let n = 0
    for (let y = Math.max(0, y0 - radius); y <= Math.min(H - 1, y0 + radius); y++) {
      for (let x = Math.max(0, x0 - radius); x <= Math.min(W - 1, x0 + radius); x++) {
        sum += grey[y * W + x]
        n++
      }
    }
    return sum / n
  })
}

describe('photo check', () => {
  it('lets a sharp, well lit page through', () => {
    expect(photoProblemOf(measurePhoto(page(235, 30), W, H))).toBeNull()
  })

  it('calls a badly out-of-focus page blurry', () => {
    expect(photoProblemOf(measurePhoto(blurred(page(235, 30), 6), W, H))).toBe('blurry')
  })

  it('calls a page photographed in the dark dark', () => {
    expect(photoProblemOf(measurePhoto(page(60, 15), W, H))).toBe('dark')
  })

  it('lets a short answer on a blank sheet through, unless it is out of focus', () => {
    expect(photoProblemOf(measurePhoto(SHORT_ANSWER, W, H))).toBeNull()
    expect(photoProblemOf(measurePhoto(blurred(SHORT_ANSWER, 5), W, H))).toBe('blurry')
  })

  it.each([['sideways', 14, 0], ['up', 0, 14]])('calls a page blurry when the phone moved %s', (_, dx, dy) => {
    expect(photoProblemOf(measurePhoto(moved(SHORT_ANSWER, dx, dy), W, H))).toBe('blurry')
    expect(photoProblemOf(measurePhoto(moved(page(235, 30), dx, dy), W, H))).toBe('blurry')
  })

  it('lets a drawing without a letter on it through', () => {
    const rectangle = strokes([[30, 40, 130, 40], [130, 40, 130, 110], [130, 110, 30, 110], [30, 110, 30, 40]])
    expect(photoProblemOf(measurePhoto(rectangle, W, H))).toBeNull()
  })

  it('looks at the paper, not at the dark desk around it', () => {
    const onDesk = page(150, 20).map((v, i) => (i % W < 40 || i % W >= 120 || i < 40 * W || i >= 120 * W ? 35 : v))
    expect(onDesk.reduce((a, b) => a + b, 0) / onDesk.length).toBeLessThan(80) // the whole photo is dark
    expect(photoProblemOf(measurePhoto(onDesk, W, H))).toBeNull()
  })
})
