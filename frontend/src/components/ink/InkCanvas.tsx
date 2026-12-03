import { useEffect, useRef, useState } from 'react'
import {
  PAGE_HEIGHT, PAGE_WIDTH, PalmGuard, drawGrid, drawStroke, drawStrokes, toPagePoint, touches,
  type InkPage, type InkPoint, type Stroke,
} from '@/lib/ink'

export type InkTool = 'pen' | 'eraser'

const ERASER_RADIUS = 18

/**
 * One sheet (6.2): the grid on a canvas underneath, the ink on top, Pointer Events for mouse, finger and pen. Once a
 * pen has touched the sheet a finger no longer draws: it scrolls and zooms the sheet (palm rejection). The page lives
 * in fixed coordinates, so the drawing does not move when the screen turns.
 */
export function InkCanvas({ page, tool, color, size, onChange }: {
  page: InkPage
  tool: InkTool
  color: string
  size: number
  onChange: (page: InkPage) => void
}) {
  const gridRef = useRef<HTMLCanvasElement>(null)
  const inkRef = useRef<HTMLCanvasElement>(null)
  const guard = useRef(new PalmGuard())
  const [penMode, setPenMode] = useState(false)
  const drawing = useRef<Stroke | null>(null)
  const erasing = useRef<{ base: InkPage; kept: Stroke[] } | null>(null)

  useEffect(() => {
    const ctx = gridRef.current?.getContext('2d')
    if (ctx) drawGrid(ctx)
  }, [])

  useEffect(() => {
    const ctx = inkRef.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT)
    drawStrokes(ctx, page.strokes)
  }, [page])

  function pointOf(e: React.PointerEvent | PointerEvent): InkPoint {
    const rect = inkRef.current!.getBoundingClientRect()
    const [x, y] = toPagePoint(e.clientX, e.clientY, rect)
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5
    return [x, y, pressure]
  }

  function eraseAt(point: InkPoint) {
    const gesture = erasing.current
    if (!gesture) return
    const kept = gesture.kept.filter((s) => !touches(s, point[0], point[1], ERASER_RADIUS))
    if (kept.length === gesture.kept.length) return
    gesture.kept = kept
    onChange({ strokes: kept, past: [...gesture.base.past, gesture.base.strokes], future: [] })
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!guard.current.draws(e.pointerType)) return
    if (e.pointerType === 'pen' && !penMode) setPenMode(true)
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const point = pointOf(e)
    if (tool === 'eraser') {
      erasing.current = { base: page, kept: page.strokes }
      eraseAt(point)
      return
    }
    drawing.current = { color, size, points: [point] }
    const ctx = inkRef.current?.getContext('2d')
    if (ctx) drawStroke(ctx, drawing.current)
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current && !erasing.current) return
    if (!guard.current.draws(e.pointerType)) return
    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : []
    const points = (events.length > 0 ? events : [e.nativeEvent]).map(pointOf)
    if (erasing.current) {
      points.forEach(eraseAt)
      return
    }
    const stroke = drawing.current!
    const ctx = inkRef.current?.getContext('2d')
    for (const p of points) {
      stroke.points.push(p)
      // Only the newest bit is drawn now; the whole page is redrawn smooth when the stroke ends.
      if (ctx) drawStroke(ctx, { ...stroke, points: stroke.points.slice(-3) })
    }
  }

  function onPointerUp() {
    if (erasing.current) {
      erasing.current = null
      return
    }
    const stroke = drawing.current
    drawing.current = null
    if (stroke) onChange({ strokes: [...page.strokes, stroke], past: [...page.past, page.strokes], future: [] })
  }

  return (
    <div className="relative mx-auto w-full max-w-[720px] shadow-sm ring-1 ring-foreground/10" style={{ aspectRatio: `${PAGE_WIDTH} / ${PAGE_HEIGHT}` }}>
      <canvas ref={gridRef} width={PAGE_WIDTH} height={PAGE_HEIGHT} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <canvas
        ref={inkRef}
        width={PAGE_WIDTH}
        height={PAGE_HEIGHT}
        data-testid="ink-canvas"
        role="img"
        aria-label="Foaia pe care scrii rezolvarea"
        className={tool === 'eraser' ? 'absolute inset-0 h-full w-full cursor-cell' : 'absolute inset-0 h-full w-full cursor-crosshair'}
        // With a pen, fingers scroll and zoom the sheet; without one, a finger draws, so the page must not move.
        style={{ touchAction: penMode ? 'pan-x pan-y pinch-zoom' : 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
    </div>
  )
}
