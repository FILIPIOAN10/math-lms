import { cn } from '@/lib/utils'

/** A horizontal bar: `fraction` (0..1) of the track is filled, in `fill` (the brand colour by default). */
export function Bar({ fraction, fill = 'bg-primary' }: { fraction: number; fill?: string }) {
  return (
    <div className="h-2 w-full rounded-full bg-muted" aria-hidden="true">
      <div className={cn('h-2 rounded-full', fill)} style={{ width: `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%` }} />
    </div>
  )
}

/** Marks the question, or the requirement, where the class earned the smallest share of the points. */
export function HardestBadge() {
  return <span className="shrink-0 rounded bg-destructive/15 px-1.5 py-0.5 text-xs text-destructive">cel mai greu</span>
}
