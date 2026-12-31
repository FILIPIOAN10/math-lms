import { useId, useState } from 'react'
import { FigureFrame, FigureLabel } from '@/components/figures/FigureFrame'
import { linearText, roNumber } from '@/lib/geometry'

const UNIT = 30
/** The axes go from −6 to 6. */
const EDGE = 6
const SIZE = 2 * EDGE * UNIT
const MIDDLE = SIZE / 2
const TICKS = Array.from({ length: 2 * EDGE + 1 }, (_, i) => i - EDGE)
const x = (n: number) => MIDDLE + n * UNIT
const y = (n: number) => MIDDLE - n * UNIT

function meaning(a: number, b: number): string {
  if (a === 0) return b === 0 ? 'graficul este chiar axa Ox' : `graficul este paralel cu axa Ox, prin (0; ${roNumber(b)})`
  const zero = -b / a
  const rounded = Math.abs(zero * 100 - Math.round(zero * 100)) > 1e-9
  return `graficul taie axa Oy în (0; ${roNumber(b)}) și axa Ox în (${rounded ? '≈ ' : ''}${roNumber(zero)}; 0)`
}

/** f(x) = ax + b, with a and b on two sliders: a leans the line, b moves it up and down. */
export function LinearFunction() {
  const [a, setA] = useState(1)
  const [b, setB] = useState(2)
  const clip = useId()

  const slider = (name: string, what: string, value: number, set: (n: number) => void, max: number, step: number) => (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-40 shrink-0">{name} = <span className="tabular-nums">{roNumber(value)}</span> <span className="text-muted-foreground">({what})</span></span>
      <input type="range" min={-max} max={max} step={step} value={value} aria-label={`${name}, ${what}`} aria-valuetext={roNumber(value)}
        onChange={(e) => set(Number(e.target.value))} className="h-9 min-w-0 flex-1 accent-primary" />
    </label>
  )

  return (
    <FigureFrame
      title="Graficul funcției f(x) = ax + b"
      hint="Schimbă a și b și urmărește dreapta."
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      values={`f(x) = ${linearText(a, b)}: ${meaning(a, b)}.`}
      controls={
        <div className="mx-auto max-w-md space-y-1">
          {slider('a', 'înclinarea', a, setA, 3, 0.5)}
          {slider('b', 'înălțimea', b, setB, 5, 1)}
        </div>
      }
    >
      <clipPath id={clip}><rect width={SIZE} height={SIZE} /></clipPath>
      {TICKS.map((n) => (
        <path key={n} d={`M ${x(n)} 0 V ${SIZE} M 0 ${y(n)} H ${SIZE}`} className="stroke-border" />
      ))}
      <path d={`M ${MIDDLE} 0 V ${SIZE} M 0 ${MIDDLE} H ${SIZE}`} className="stroke-foreground stroke-2" />
      <FigureLabel x={SIZE - 12} y={MIDDLE + 16}>x</FigureLabel>
      <FigureLabel x={MIDDLE - 14} y={12}>y</FigureLabel>
      <FigureLabel x={x(1)} y={MIDDLE + 16}>1</FigureLabel>
      <FigureLabel x={MIDDLE - 14} y={y(1)}>1</FigureLabel>
      <g clipPath={`url(#${clip})`}>
        <line data-testid="graph" x1={x(-EDGE)} y1={y(-EDGE * a + b)} x2={x(EDGE)} y2={y(EDGE * a + b)} className="stroke-primary stroke-3" />
      </g>
      <circle cx={x(0)} cy={y(b)} r={5} className="fill-primary" />
      {a !== 0 && Math.abs(b / a) <= EDGE && <circle cx={x(-b / a)} cy={y(0)} r={5} className="fill-chart-2" />}
    </FigureFrame>
  )
}
