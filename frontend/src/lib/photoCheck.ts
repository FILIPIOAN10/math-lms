/**
 * A quick look at a photo before it is sent to be read: is it far too blurred, or far too dark, to read? Done in the
 * browser on a small copy, so an unreadable page is caught before it uses up the day's pages. It only warns - the
 * person can always send the photo as it is - and when a photo cannot be looked at (an old browser), it says nothing.
 */

/** The copy that is measured: its longer side, in pixels. The limits below are for this size. */
const SIDE = 800
const TILES = 8
/** Below this, even the sharpest part of the photo has no clear edges (a sharp printed page is in the thousands). */
export const BLURRY_BELOW = 100
/** Average brightness, 0-255: below this the page was photographed in the dark. */
export const DARK_BELOW = 80

export type PhotoProblem = 'blurry' | 'dark'

export interface PhotoMeasure {
  /** How strong the edges are in the sharpest parts of the photo. */
  sharpness: number
  /** Average brightness, 0-255. */
  brightness: number
}

/**
 * `grey` holds one brightness (0-255) per pixel, row by row. Sharpness is how much neighbouring pixels differ (the
 * variance of the Laplacian), taken per tile and read near the top of the tiles: a page is mostly blank paper, so the
 * tiles with print in them are what counts.
 */
export function measurePhoto(grey: ArrayLike<number>, width: number, height: number): PhotoMeasure {
  let sum = 0
  for (let i = 0; i < grey.length; i++) sum += grey[i]
  const tw = Math.floor(width / TILES)
  const th = Math.floor(height / TILES)
  const scores: number[] = []
  for (let ty = 0; ty < TILES; ty++) {
    for (let tx = 0; tx < TILES; tx++) {
      let s = 0
      let s2 = 0
      let n = 0
      for (let y = Math.max(1, ty * th); y < Math.min(height - 1, (ty + 1) * th); y++) {
        for (let x = Math.max(1, tx * tw); x < Math.min(width - 1, (tx + 1) * tw); x++) {
          const i = y * width + x
          const edge = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - width] - grey[i + width]
          s += edge
          s2 += edge * edge
          n++
        }
      }
      if (n > 0) scores.push(s2 / n - (s / n) ** 2)
    }
  }
  scores.sort((a, b) => a - b)
  return {
    sharpness: scores.length > 0 ? scores[Math.floor(scores.length * 0.9)] : 0,
    brightness: grey.length > 0 ? sum / grey.length : 0,
  }
}

export function photoProblemOf(m: PhotoMeasure): PhotoProblem | null {
  if (m.brightness < DARK_BELOW) return 'dark'
  return m.sharpness < BLURRY_BELOW ? 'blurry' : null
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
