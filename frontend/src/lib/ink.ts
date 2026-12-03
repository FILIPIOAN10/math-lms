/**
 * 6.2 Răspuns desenat: the drawing as data, apart from the canvas. A page is a list of strokes on a fixed A4 sheet
 * (1240×1754, A4 at 150 dpi), so the drawing survives a turned screen; undo/redo keep whole snapshots (a page holds
 * at most a few hundred strokes). The eraser removes whole strokes it touches: more predictable for a child.
 */

export const PAGE_WIDTH = 1240
export const PAGE_HEIGHT = 1754
/** 5 mm squares at 150 dpi. */
export const GRID_STEP = 30

/** x, y on the page, pressure 0..1 (0.5 for a mouse or a finger). */
export type InkPoint = [number, number, number]

export interface Stroke {
  color: string
  size: number
  points: InkPoint[]
}

export interface InkPage {
  strokes: Stroke[]
  past: Stroke[][]
  future: Stroke[][]
}

export interface InkDoc {
  pages: InkPage[]
  current: number
}

export const INK_COLORS = [
  { value: '#111827', label: 'Negru' },
  { value: '#1d4ed8', label: 'Albastru' },
  { value: '#dc2626', label: 'Roșu' },
] as const

export const INK_SIZES = [
  { value: 3, label: 'Subțire' },
  { value: 6, label: 'Mediu' },
  { value: 10, label: 'Gros' },
] as const

export function emptyPage(): InkPage {
  return { strokes: [], past: [], future: [] }
}

export function emptyDoc(): InkDoc {
  return { pages: [emptyPage()], current: 0 }
}

function changed(page: InkPage, strokes: Stroke[]): InkPage {
  return { strokes, past: [...page.past, page.strokes], future: [] }
}

export function addStroke(page: InkPage, stroke: Stroke): InkPage {
  return changed(page, [...page.strokes, stroke])
}

export function undo(page: InkPage): InkPage {
  if (page.past.length === 0) return page
  return { strokes: page.past[page.past.length - 1], past: page.past.slice(0, -1), future: [page.strokes, ...page.future] }
}

export function redo(page: InkPage): InkPage {
  if (page.future.length === 0) return page
  return { strokes: page.future[0], past: [...page.past, page.strokes], future: page.future.slice(1) }
}

export function clearPage(page: InkPage): InkPage {
  return page.strokes.length === 0 ? page : changed(page, [])
}

/** Distance from (px, py) to the segment a–b. */
function segmentDistance(px: number, py: number, a: InkPoint, b: InkPoint): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length2 = dx * dx + dy * dy
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / length2))
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
}

export function touches(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const reach = radius + stroke.size / 2
  if (stroke.points.length === 1) return Math.hypot(x - stroke.points[0][0], y - stroke.points[0][1]) <= reach
  for (let i = 1; i < stroke.points.length; i++) {
    if (segmentDistance(x, y, stroke.points[i - 1], stroke.points[i]) <= reach) return true
  }
  return false
}

/** Removes the strokes the eraser touches; the same page back when it touches none (no empty undo step). */
export function erase(page: InkPage, x: number, y: number, radius: number): InkPage {
  const kept = page.strokes.filter((s) => !touches(s, x, y, radius))
  return kept.length === page.strokes.length ? page : changed(page, kept)
}

export function updateCurrent(doc: InkDoc, change: (page: InkPage) => InkPage): InkDoc {
  return { ...doc, pages: doc.pages.map((p, i) => (i === doc.current ? change(p) : p)) }
}

export function addPage(doc: InkDoc, max: number): InkDoc {
  if (doc.pages.length >= max) return doc
  return { pages: [...doc.pages, emptyPage()], current: doc.pages.length }
}

export function nonEmptyPages(doc: InkDoc): InkPage[] {
  return doc.pages.filter((p) => p.strokes.length > 0)
}

/** A point on the screen (client coordinates) on the fixed page, whatever size the sheet is drawn at. */
export function toPagePoint(clientX: number, clientY: number,
  rect: { left: number; top: number; width: number; height: number }): [number, number] {
  return [((clientX - rect.left) / rect.width) * PAGE_WIDTH, ((clientY - rect.top) / rect.height) * PAGE_HEIGHT]
}

/** Palm rejection: once a pen has touched the sheet, a finger only scrolls, it never draws. */
export class PalmGuard {
  private penSeen = false

  draws(pointerType: string): boolean {
    if (pointerType === 'pen') this.penSeen = true
    return !(this.penSeen && pointerType === 'touch')
  }
}

/** The 5 mm grid, on its own layer (the eraser never takes it away). */
export function drawGrid(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT)
  ctx.strokeStyle = '#dbe4f0'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = GRID_STEP; x < PAGE_WIDTH; x += GRID_STEP) {
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, PAGE_HEIGHT)
  }
  for (let y = GRID_STEP; y < PAGE_HEIGHT; y += GRID_STEP) {
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(PAGE_WIDTH, y + 0.5)
  }
  ctx.stroke()
}

/** One stroke, smoothed through the midpoints, thicker where the pen pressed harder. */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const pts = stroke.points
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (pts.length === 1) {
    ctx.beginPath()
    ctx.arc(pts[0][0], pts[0][1], stroke.size / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const startX = i === 1 ? a[0] : (pts[i - 2][0] + a[0]) / 2
    const startY = i === 1 ? a[1] : (pts[i - 2][1] + a[1]) / 2
    ctx.lineWidth = stroke.size * (0.6 + 0.8 * b[2])
    ctx.beginPath()
    ctx.moveTo(startX, startY)
    ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    if (i === pts.length - 1) ctx.lineTo(b[0], b[1])
    ctx.stroke()
  }
}

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  for (const s of strokes) drawStroke(ctx, s)
}
