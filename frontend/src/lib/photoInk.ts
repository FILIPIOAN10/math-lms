import type { InkPage, InkPoint, Stroke } from '@/lib/ink'

/**
 * What the teacher writes on a student's photo. The same strokes as on the drawn sheet (`lib/ink`), but every number is
 * a fraction of the photo: x and the line's width of its width, y of its height. So they sit in the same place on a
 * thumbnail, on a phone and on the full-size photo; the photo itself never changes.
 */

/** The server takes only these (PhotoInk.COLORS). */
export const PHOTO_INK_COLORS = [
  { value: '#dc2626', label: 'Roșu' },
  { value: '#15803d', label: 'Verde' },
] as const

/** The pen's width, as a fraction of the photo's width. */
export const PHOTO_INK_SIZE = 0.005

/** Points closer than this to the last one are not kept: a page of writing stays far under the server's 150 KB. */
const MIN_STEP = 0.002

const inside = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 10_000) / 10_000

/** Where the pointer is on the photo, whatever size the photo is shown at and however it is turned (0, 90, 180, 270). */
export function toPhotoPoint(clientX: number, clientY: number, pressure: number, turn: number,
  rect: { left: number; top: number; width: number; height: number }): InkPoint {
  const u = (clientX - rect.left) / rect.width
  const v = (clientY - rect.top) / rect.height
  const [x, y] = turn === 90 ? [v, 1 - u] : turn === 180 ? [1 - u, 1 - v] : turn === 270 ? [1 - v, u] : [u, v]
  return [inside(x), inside(y), inside(pressure)]
}

export function farEnough(points: InkPoint[], next: InkPoint): boolean {
  const last = points[points.length - 1]
  return Math.hypot(next[0] - last[0], next[1] - last[1]) >= MIN_STEP
}

/** A stroke in the pixels of a canvas `width` × `height`, for `drawStroke`. */
export function onCanvas(stroke: Stroke, width: number, height: number): Stroke {
  return { ...stroke, size: stroke.size * width, points: stroke.points.map(([x, y, p]) => [x * width, y * height, p]) }
}

/** The lines already on a photo, each of them an undo step: „Înapoi” also takes off what was written earlier. */
export function pageOf(strokes: Stroke[]): InkPage {
  return { strokes, past: strokes.map((_, i) => strokes.slice(0, i)), future: [] }
}

export const sameStrokes = (a: Stroke[], b: Stroke[]) => a.length === b.length && a.every((s, i) => s === b[i])

type WithInk = { photoInk?: Record<string, Stroke[]> }

/** The answer once these lines of photo `photoId` are saved. */
export function withInk<T extends WithInk>(item: T, photoId: number, strokes: Stroke[]): T {
  return { ...item, photoInk: { ...item.photoInk, [photoId]: strokes } }
}

/** The lines of each photo, in the photos' order. */
export function inkOf(item: { photoIds: number[] } & WithInk): Stroke[][] {
  return item.photoIds.map((id) => item.photoInk?.[id] ?? [])
}
