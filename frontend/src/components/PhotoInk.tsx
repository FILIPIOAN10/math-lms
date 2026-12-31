import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { PalmGuard, drawStroke, type Stroke } from '@/lib/ink'
import { PHOTO_INK_SIZE, farEnough, onCanvas, toPhotoPoint } from '@/lib/photoInk'
import { cn } from '@/lib/utils'

/** The canvas has the photo's shape, but no more pixels than a line needs to look smooth. */
const LONGEST_SIDE = 1600

/**
 * A photo with the teacher's lines on top, on a canvas of the photo's own shape: the same classes and the same turn put
 * it exactly over the photo, at any size. `editable`: the pen, a finger or the mouse adds a line, handed over whole when
 * it ends. Once a pen has touched the photo a finger only scrolls (palm rejection, as on the drawn sheet).
 */
export function PhotoInk({ src, alt, strokes, editable = false, color = '', turn = 0, onAdd, className, style, wrapperClassName, testId }: {
  src: string
  alt: string
  strokes: Stroke[]
  editable?: boolean
  /** The pen's colour; only while editable. */
  color?: string
  /** Degrees clockwise: 0, 90, 180 or 270. */
  turn?: number
  onAdd?: (stroke: Stroke) => void
  /** For the photo; what sets its size and fit must be here, so the lines get it too. */
  className?: string
  style?: CSSProperties
  wrapperClassName?: string
  testId?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const guard = useRef(new PalmGuard())
  const [penMode, setPenMode] = useState(false)
  const drawing = useRef<Stroke | null>(null)
  const turned: CSSProperties = { transform: `rotate(${turn}deg)` }

  useEffect(() => {
    const ctx = size && canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, size.width, size.height)
    for (const stroke of strokes) drawStroke(ctx, onCanvas(stroke, size.width, size.height))
  }, [strokes, size, editable])

  function photoLoaded(img: HTMLImageElement) {
    const width = img.naturalWidth || LONGEST_SIDE
    const height = img.naturalHeight || LONGEST_SIDE
    const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height))
    setSize({ width: Math.round(width * scale), height: Math.round(height * scale) })
  }

  function pointOf(e: PointerEvent) {
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5
    return toPhotoPoint(e.clientX, e.clientY, pressure, turn, canvasRef.current!.getBoundingClientRect())
  }

  function show(stroke: Stroke) {
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx && size) drawStroke(ctx, onCanvas(stroke, size.width, size.height))
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!guard.current.draws(e.pointerType)) return
    if (e.pointerType === 'pen' && !penMode) setPenMode(true)
    if (drawing.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = { color, size: PHOTO_INK_SIZE, points: [pointOf(e.nativeEvent)] }
    show(drawing.current)
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const stroke = drawing.current
    if (!stroke || !guard.current.draws(e.pointerType)) return
    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : []
    for (const event of events.length > 0 ? events : [e.nativeEvent]) {
      const point = pointOf(event)
      if (!farEnough(stroke.points, point)) continue
      stroke.points.push(point)
      // Only the newest bit now; everything is drawn again, smooth, once the line is handed over.
      show({ ...stroke, points: stroke.points.slice(-3) })
    }
  }

  function onPointerUp() {
    const stroke = drawing.current
    drawing.current = null
    if (stroke) onAdd?.(stroke)
  }

  return (
    <span className={cn('relative block w-fit', wrapperClassName)}>
      <img src={src} alt={alt} data-testid={testId} style={{ ...style, ...turned }} className={className}
           onLoad={(e) => photoLoaded(e.currentTarget)} />
      {size && (editable || strokes.length > 0) && (
        <canvas
          ref={canvasRef}
          width={size.width}
          height={size.height}
          data-testid="photo-ink"
          role="img"
          aria-label={editable ? 'Poza pe care scrii' : 'Ce a scris profesorul pe poză'}
          className={cn('absolute inset-0 h-full w-full object-contain transition-transform',
            editable ? 'cursor-crosshair' : 'pointer-events-none')}
          style={{ ...turned, ...(editable && { touchAction: penMode ? 'pan-x pan-y pinch-zoom' : 'none' }) }}
          onPointerDown={editable ? onPointerDown : undefined}
          onPointerMove={editable ? onPointerMove : undefined}
          onPointerUp={editable ? onPointerUp : undefined}
          onPointerCancel={editable ? onPointerUp : undefined}
        />
      )}
    </span>
  )
}
