/** The sums behind the figures that move („Mișcă figura”). Points are in the drawing's units, y growing downwards. */

export interface Point {
  x: number
  y: number
}

export const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

const degrees = (radians: number) => (radians * 180) / Math.PI

/** The angle at `vertex` between the ways to `p` and to `q`, 0–180°. */
export function angleAt(vertex: Point, p: Point, q: Point): number {
  const a = Math.atan2(p.y - vertex.y, p.x - vertex.x)
  const b = Math.atan2(q.y - vertex.y, q.x - vertex.x)
  const between = Math.abs(degrees(a - b)) % 360
  return between > 180 ? 360 - between : between
}

export const triangleAngles = (a: Point, b: Point, c: Point): [number, number, number] =>
  [angleAt(a, b, c), angleAt(b, a, c), angleAt(c, a, b)]

export const triangleArea = (a: Point, b: Point, c: Point) =>
  Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2

/**
 * Whole numbers that still add up to what the exact ones do: rounding each on its own can show 59° + 60° + 60°. The
 * ones left over go to the numbers that lost most by being cut.
 */
export function roundKeepingSum(values: number[]): number[] {
  const whole = values.map(Math.floor)
  let missing = Math.round(values.reduce((s, v) => s + v, 0)) - whole.reduce((s, v) => s + v, 0)
  const byLoss = values.map((_, i) => i).sort((i, j) => (values[j] - whole[j]) - (values[i] - whole[i]))
  for (const i of byLoss) {
    if (missing <= 0) break
    whole[i] += 1
    missing -= 1
  }
  return whole
}

/** The point of a circle at `angle` degrees, measured from the right, counterclockwise as on paper. */
export function pointOnCircle(center: Point, radius: number, angle: number): Point {
  const t = (angle * Math.PI) / 180
  return { x: center.x + radius * Math.cos(t), y: center.y - radius * Math.sin(t) }
}

/** Where a point is seen from the centre, 0–360°, counterclockwise from the right. */
export function angleOnCircle(center: Point, p: Point): number {
  return (degrees(Math.atan2(center.y - p.y, p.x - center.x)) + 360) % 360
}

/** How far it is from `from` to `to` going counterclockwise, 0–360°. */
export const turnBetween = (from: number, to: number) => (((to - from) % 360) + 360) % 360

/** The measure of the arc from a to b that does not pass through c (all three given as angles on the circle). */
export function arcAvoiding(a: number, b: number, c: number): number {
  const ab = turnBetween(a, b)
  return turnBetween(a, c) < ab ? 360 - ab : ab
}

/** The small arc that marks an angle, as an SVG path of radius `r` around `vertex`. */
export function anglePath(vertex: Point, p: Point, q: Point, r: number): string {
  const on = (to: Point) => {
    const d = distance(vertex, to) || 1
    return { x: vertex.x + ((to.x - vertex.x) * r) / d, y: vertex.y + ((to.y - vertex.y) * r) / d }
  }
  const from = on(p)
  const to = on(q)
  const cross = (p.x - vertex.x) * (q.y - vertex.y) - (p.y - vertex.y) * (q.x - vertex.x)
  return `M ${vertex.x} ${vertex.y} L ${from.x} ${from.y} A ${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${to.x} ${to.y} Z`
}

/** A number as it is written in a Romanian book: 2,5 and −3; at most two decimals. */
export const roNumber = (n: number) => String(Math.round(n * 100) / 100 || 0).replace('.', ',').replace('-', '−')

/** „2x − 1”, „−x”, „3”: ax + b the way it is written by hand. */
export function linearText(a: number, b: number): string {
  if (a === 0) return roNumber(b)
  const ax = a === 1 ? 'x' : a === -1 ? '−x' : `${roNumber(a)}x`
  if (b === 0) return ax
  return `${ax} ${b > 0 ? '+' : '−'} ${roNumber(Math.abs(b))}`
}
