/**
 * A quick look at a photo somebody has to read - the AI, or the teacher who grades it: is it far too blurred, or far too
 * dark? Done in the browser on a small copy. It only warns - the person can always send the photo as it is - and when a
 * photo cannot be looked at (an old browser), it says nothing.
 *
 * The limits were picked on simulated photos (printed pages, pen and pencil, drawings, evening light, a dark desk). A
 * short answer is what they are careful with: two sharp lines in pencil on a blank sheet must pass.
 */

/** The copy that is measured: its longer side, in pixels. The limits below are for this size. */
const SIDE = 800
const TILES = 8
/** Below this, some direction has no clear edges anywhere in the photo: out of focus, or moved a lot. */
export const BLURRY_BELOW = 20
/** Below this, the edges are far weaker in one direction than in another: the phone moved. */
export const MOVED_BELOW = 0.2
/** Brightness of the paper, 0-255: below this the page was photographed in the dark. */
export const DARK_BELOW = 80

export type PhotoProblem = 'blurry' | 'dark'

export interface PhotoMeasure {
  /** How strong the edges are where they are the clearest, in the weakest direction. */
  sharpness: number
  /** The weakest direction against the strongest one, 0-1. */
  evenness: number
  /** Brightness of the paper, 0-255. */
  brightness: number
}

/**
 * `grey` holds one brightness (0-255) per pixel, row by row. An edge is how much a pixel differs from the two around it,
 * along the row, the column and both diagonals: out of focus all four are weak, after a movement the one along it. The
 * photo is read tile by tile, because a page is mostly blank paper: each direction counts in the tile where it is the
 * clearest (a drawing may have only one direction in each), and the paper is as bright as the brightest tenth of the
 * tiles (the rest can be a dark desk).
 */
export function measurePhoto(grey: ArrayLike<number>, width: number, height: number): PhotoMeasure {
  const tw = Math.floor(width / TILES)
  const th = Math.floor(height / TILES)
  const directions = [1, width, width + 1, width - 1]
  const clearest = [0, 0, 0, 0]
  const lights: number[] = []
  for (let ty = 0; ty < TILES; ty++) {
    for (let tx = 0; tx < TILES; tx++) {
      const sum = [0, 0, 0, 0]
      const squares = [0, 0, 0, 0]
      let light = 0
      let n = 0
      for (let y = Math.max(1, ty * th); y < Math.min(height - 1, (ty + 1) * th); y++) {
        for (let x = Math.max(1, tx * tw); x < Math.min(width - 1, (tx + 1) * tw); x++) {
          const i = y * width + x
          for (let d = 0; d < 4; d++) {
            const edge = grey[i - directions[d]] + grey[i + directions[d]] - 2 * grey[i]
            sum[d] += edge
            squares[d] += edge * edge
          }
          light += grey[i]
          n++
        }
      }
      if (n === 0) continue
      lights.push(light / n)
      for (let d = 0; d < 4; d++) clearest[d] = Math.max(clearest[d], squares[d] / n - (sum[d] / n) ** 2)
    }
  }
  const sharpness = Math.min(...clearest)
  lights.sort((a, b) => a - b)
  return {
    sharpness,
    evenness: sharpness > 0 ? sharpness / Math.max(...clearest) : 0,
    brightness: lights[Math.floor(lights.length * 0.9)] ?? 0,
  }
}

export function photoProblemOf(m: PhotoMeasure): PhotoProblem | null {
  if (m.brightness < DARK_BELOW) return 'dark'
  return m.sharpness < BLURRY_BELOW || m.evenness < MOVED_BELOW ? 'blurry' : null
}

export const PHOTO_PROBLEM_TEXT: Record<PhotoProblem, string> = {
  blurry: 'Pare neclară (mișcată sau nefocalizată). Refă poza de mai aproape, cu telefonul nemișcat.',
  dark: 'Pare prea întunecată. Refă poza la lumină.',
}

/** What looks wrong with the photo, or null: fine, not a photo, or it could not be looked at. Never throws. */
export async function checkPhoto(file: File): Promise<PhotoProblem | null> {
  if (!file.type.startsWith('image/') || typeof createImageBitmap !== 'function') return null
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return null
  }
  try {
    const scale = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    if (width < 3 * TILES || height < 3 * TILES) return null
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.imageSmoothingQuality = 'high' // every pixel of the photo counts, not a few picked ones (that looks sharper)
    context.drawImage(bitmap, 0, 0, width, height)
    const rgba = context.getImageData(0, 0, width, height).data
    const grey = new Uint8ClampedArray(width * height)
    for (let i = 0; i < grey.length; i++) {
      grey[i] = (299 * rgba[4 * i] + 587 * rgba[4 * i + 1] + 114 * rgba[4 * i + 2]) / 1000
    }
    return photoProblemOf(measurePhoto(grey, width, height))
  } catch {
    return null
  } finally {
    bitmap.close()
  }
}
