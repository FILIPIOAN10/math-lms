import { useState } from 'react'
import { DragPoint } from '@/components/figures/DragPoint'
import { FigureFrame, FigureLabel } from '@/components/figures/FigureFrame'
import { anglePath, angleOnCircle, arcAvoiding, pointOnCircle, turnBetween, type Point } from '@/lib/geometry'

const O: Point = { x: 200, y: 160 }
const R = 120
/** Even degrees only, so that half an arc is a whole number. */
const STEP = 2
/** The points never come closer than this. */
const APART = 20

type Name = 'A' | 'B' | 'M'
const NAMES: Name[] = ['A', 'B', 'M']

/** The angle seen from the centre and the one seen from a point M of the circle, over the same arc AB. */
export function InscribedAngle() {
  const [at, setAt] = useState<Record<Name, number>>({ A: 210, B: 330, M: 100 })
  const arc = arcAvoiding(at.A, at.B, at.M)
  const point = (name: Name) => pointOnCircle(O, R, at[name])
  const [a, b, m] = [point('A'), point('B'), point('M')]

  function move(name: Name, angle: number) {
    const to = turnBetween(0, Math.round(angle / STEP) * STEP)
    const free = NAMES.every((other) => {
      const apart = turnBetween(at[other], to)
      return other === name || Math.min(apart, 360 - apart) >= APART
    })
    if (free) setAt({ ...at, [name]: to })
  }

  // The arc AB on the side M is not on, drawn from its start, counterclockwise.
  const [start, end] = turnBetween(at.A, at.B) === arc ? [a, b] : [b, a]

  return (
    <FigureFrame
      title="Unghiul înscris și unghiul la centru"
      hint="Trage de M pe cerc: unghiul înscris rămâne același cât timp arcul AB nu se schimbă."
      viewBox="0 0 400 320"
      values={`${arc <= 180 ? 'Unghiul la centru ∠AOB' : 'Arcul AB dintre laturile unghiului'} are ${arc}°. Unghiul înscris ∠AMB are ${arc / 2}°, jumătate.`}
    >
      <circle cx={O.x} cy={O.y} r={R} className="fill-none stroke-muted-foreground stroke-2" />
      <path d={`M ${start.x} ${start.y} A ${R} ${R} 0 ${arc > 180 ? 1 : 0} 0 ${end.x} ${end.y}`} className="fill-none stroke-chart-2 stroke-5" />
      {arc < 180 && <path d={anglePath(O, a, b, 28)} className="fill-chart-2/40" />}
      <path d={anglePath(m, a, b, 34)} className="fill-primary/40" />
      <path d={`M ${a.x} ${a.y} L ${O.x} ${O.y} L ${b.x} ${b.y}`} className="fill-none stroke-chart-2 stroke-2" />
      <path d={`M ${a.x} ${a.y} L ${m.x} ${m.y} L ${b.x} ${b.y}`} className="fill-none stroke-primary stroke-2" />
      <circle cx={O.x} cy={O.y} r={3} className="fill-foreground" />
      <FigureLabel x={O.x} y={O.y - 14}>O</FigureLabel>
      {NAMES.map((name) => (
        <DragPoint key={name} at={point(name)} name={name} onDrag={(to) => move(name, angleOnCircle(O, to))}
          onStep={(dx, dy) => move(name, at[name] + STEP * (dx || dy))} />
      ))}
      {NAMES.map((name) => <FigureLabel key={name} {...pointOnCircle(O, R + 22, at[name])}>{name}</FigureLabel>)}
    </FigureFrame>
  )
}
