import { useState } from 'react'
import { DragPoint } from '@/components/figures/DragPoint'
import { FigureFrame, FigureLabel } from '@/components/figures/FigureFrame'
import { anglePath, clamp, distance, roundKeepingSum, triangleAngles, triangleArea, type Point } from '@/lib/geometry'

const NAMES = ['A', 'B', 'C']
const START: Point[] = [{ x: 150, y: 50 }, { x: 60, y: 240 }, { x: 330, y: 240 }]
const STEP = 8

/** Three corners to move anywhere: the angles change, their sum does not. */
export function TriangleAngles() {
  const [corners, setCorners] = useState(START)
  const [a, b, c] = corners
  const angles = roundKeepingSum(triangleAngles(a, b, c))
  const middle = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 }

  function move(i: number, to: Point) {
    const next = corners.map((p, j) => (j === i ? { x: clamp(to.x, 30, 370), y: clamp(to.y, 30, 270) } : p))
    // Not flattened into a line, nor two corners on one another: that is no longer a triangle.
    if (triangleArea(next[0], next[1], next[2]) >= 1500) setCorners(next)
  }

  /** Just outside the corner, away from the middle of the triangle. */
  const outside = (p: Point) => {
    const d = distance(p, middle)
    return { x: p.x + ((p.x - middle.x) * 20) / d, y: p.y + ((p.y - middle.y) * 20) / d }
  }

  return (
    <FigureFrame
      title="Suma unghiurilor unui triunghi"
      hint="Trage de vârfuri și urmărește unghiurile."
      viewBox="0 0 400 300"
      values={`${angles.map((angle, i) => `∠${NAMES[i]} = ${angle}°`).join(', ')}. Suma: ${angles.join('° + ')}° = ${angles[0] + angles[1] + angles[2]}°`}
    >
      <polygon points={corners.map((p) => `${p.x},${p.y}`).join(' ')} className="fill-primary/10 stroke-primary stroke-2" />
      {corners.map((p, i) => (
        <path key={NAMES[i]} d={anglePath(p, corners[(i + 1) % 3], corners[(i + 2) % 3], 26)} className="fill-primary/30" />
      ))}
      {corners.map((p, i) => (
        <DragPoint key={NAMES[i]} at={p} name={NAMES[i]} onDrag={(to) => move(i, to)}
          onStep={(dx, dy) => move(i, { x: p.x + dx * STEP, y: p.y - dy * STEP })} />
      ))}
      {corners.map((p, i) => <FigureLabel key={NAMES[i]} {...outside(p)}>{NAMES[i]}</FigureLabel>)}
    </FigureFrame>
  )
}
