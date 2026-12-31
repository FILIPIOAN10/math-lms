import { useRef } from 'react'
import type { Point } from '@/lib/geometry'

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
}

/** A pointer's place in the units of the drawing: the figures keep their shape, so the edges are enough. */
function inDrawing(e: React.PointerEvent<SVGElement>): Point {
  const svg = e.currentTarget.ownerSVGElement!
  const rect = svg.getBoundingClientRect()
  const [, , width, height] = svg.getAttribute('viewBox')!.split(' ').map(Number)
  return { x: ((e.clientX - rect.left) / rect.width) * width, y: ((e.clientY - rect.top) / rect.height) * height }
}

/**
 * A point of a figure that can be moved: dragged with the mouse or a finger, or with the arrow keys once it has the
 * focus. The figure decides where it may go; what changes is said by the figure's own live text (FigureFrame).
 */
export function DragPoint({ at, name, onDrag, onStep }: {
  at: Point
  /** „A”: written beside it and read out as „Punctul A”. */
  name: string
  onDrag: (to: Point) => void
  /** An arrow key: one step right (dx 1) or left, up (dy 1) or down. */
  onStep: (dx: number, dy: number) => void
}) {
  const dragging = useRef(false)
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`Punctul ${name}`}
      aria-roledescription="punct care se mută cu săgețile"
      className="group cursor-grab outline-none active:cursor-grabbing"
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => dragging.current && onDrag(inDrawing(e))}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onKeyDown={(e) => {
        const step = ARROWS[e.key]
        if (!step) return
        e.preventDefault() // the page would scroll away from the figure
        onStep(...step)
      }}
    >
      {/* What a finger can hit is wider than what is drawn. */}
      <circle cx={at.x} cy={at.y} r={24} className="fill-transparent" />
      <circle cx={at.x} cy={at.y} r={13} className="fill-none stroke-ring stroke-3 opacity-0 group-focus-visible:opacity-100" />
      <circle cx={at.x} cy={at.y} r={8} className="fill-primary stroke-background stroke-2" />
    </g>
  )
}
