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
})
