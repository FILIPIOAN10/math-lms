import { useState } from 'react'
import { DragPoint } from '@/components/figures/DragPoint'
import { FigureFrame, FigureLabel } from '@/components/figures/FigureFrame'
import { clamp, roNumber, type Point } from '@/lib/geometry'

/** One unit of length on the drawing. With legs of at most 8 the three squares take 24 units each way. */
const UNIT = 16
const MIN = 2
const MAX = 8
/** The right angle. */
const A: Point = { x: 136, y: 264 }

const leg = (n: number) => clamp(Math.round(n), MIN, MAX)
const polygon = (points: Point[]) => points.map((p) => `${p.x},${p.y}`).join(' ')

/** A right triangle with the squares of its sides: the areas of the two small ones make the large one. */
export function Pythagoras() {
  const [ab, setAb] = useState(4)
  const [ac, setAc] = useState(3)
  const w = ab * UNIT
  const h = ac * UNIT
  const B = { x: A.x + w, y: A.y }
  const C = { x: A.x, y: A.y - h }
  const sum = ab * ab + ac * ac
  const hypotenuse = Math.sqrt(sum)
  const exact = Number.isInteger(hypotenuse)

  return (
    <FigureFrame
      title="Teorema lui Pitagora"
      hint="Trage de B și de C ca să schimbi catetele."
      viewBox="0 0 400 400"
      values={`AB² + AC² = ${ab}² + ${ac}² = ${ab * ab} + ${ac * ac} = ${sum}, deci BC ${exact ? '=' : '≈'} ${roNumber(hypotenuse)}`}
    >
      <rect x={A.x} y={A.y} width={w} height={w} className="fill-chart-1/25 stroke-chart-1" />
      <rect x={A.x - h} y={C.y} width={h} height={h} className="fill-chart-2/25 stroke-chart-2" />
      <polygon points={polygon([B, C, { x: C.x + h, y: C.y - w }, { x: B.x + h, y: B.y - w }])} className="fill-primary/15 stroke-primary" />
      <polygon points={polygon([A, B, C])} className="fill-background stroke-foreground stroke-2" />
      <path d={`M ${A.x + 10} ${A.y} v -10 h -10`} className="fill-none stroke-foreground" />
      <FigureLabel x={A.x + w / 2} y={A.y + w / 2}>{ab * ab}</FigureLabel>
      <FigureLabel x={A.x - h / 2} y={A.y - h / 2}>{ac * ac}</FigureLabel>
      <FigureLabel x={(B.x + C.x + h) / 2} y={(B.y + C.y - w) / 2}>{sum}</FigureLabel>
      <FigureLabel x={A.x - 12} y={A.y + 14}>A</FigureLabel>
      <DragPoint at={B} name="B" onDrag={(to) => setAb(leg((to.x - A.x) / UNIT))} onStep={(dx, dy) => setAb(leg(ab + (dx || dy)))} />
      <DragPoint at={C} name="C" onDrag={(to) => setAc(leg((A.y - to.y) / UNIT))} onStep={(dx, dy) => setAc(leg(ac + (dy || dx)))} />
      <FigureLabel x={B.x + 18} y={B.y + 14}>B</FigureLabel>
      <FigureLabel x={C.x - 14} y={C.y - 14}>C</FigureLabel>
    </FigureFrame>
  )
}
