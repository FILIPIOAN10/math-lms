import type { ReactNode } from 'react'
import { Card, CardContent } from '@/components/ui/card'

/** What the figures that move share: the title, what to do, the drawing, and the values in words, read out as they change. */
export function FigureFrame({ title, hint, viewBox, values, controls, children }: {
  title: string
  hint: string
  /** "0 0 width height" */
  viewBox: string
  /** The values now; a screen reader hears each change. */
  values: ReactNode
  controls?: ReactNode
  children: ReactNode
}) {
  return (
    <Card className="py-0">
      <CardContent className="space-y-3 py-4">
        <div>
          <h3 className="font-medium">{title}</h3>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
        <svg viewBox={viewBox} role="group" aria-label={title} className="mx-auto block w-full max-w-md rounded-lg border bg-background select-none">
          {children}
        </svg>
        {controls}
        <p aria-live="polite" data-testid="figure-values" className="text-center font-medium tabular-nums">{values}</p>
      </CardContent>
    </Card>
  )
}

/** A letter or a number on the drawing. The values are also in the text below, so a screen reader skips it. */
export function FigureLabel({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <text x={x} y={y} aria-hidden="true" textAnchor="middle" dominantBaseline="central" className="pointer-events-none fill-foreground text-base font-medium">
      {children}
    </text>
  )
}
