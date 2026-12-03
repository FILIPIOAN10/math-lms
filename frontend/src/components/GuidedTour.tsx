import { useEffect, useState } from 'react'
import { Popover } from '@base-ui/react/popover'
import { Button } from '@/components/ui/button'
import { type TourStep } from '@/lib/tour'

interface Stop {
  step: TourStep
  el: HTMLElement
}

/** The element of a stop the reader can see: a menu link exists twice (side menu, tab bar), only one is on screen. */
function visibleAnchor(anchor: string): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(anchor)}"]`))
  return all.find((el) => (typeof el.checkVisibility === 'function' ? el.checkVisibility() : true)) ?? null
}

function findStops(steps: TourStep[]): Stop[] {
  return steps.flatMap((step) => {
    const el = visibleAnchor(step.anchor)
    return el ? [{ step, el }] : []
  })
}

const HIGHLIGHT = ['ring-2', 'ring-primary', 'ring-offset-2']

/**
 * A4: the first-visit tour — a bubble next to each stop of the menu ("1 din 4", Înapoi / Următorul / Sari peste).
 * The stops are looked up once the page is drawn; one missing on this screen (a link hidden under "Mai mult") is
 * skipped, and with none at all nothing shows and nothing counts as seen. Escape skips it too. `onDone` runs once,
 * when it is finished or skipped.
 */
export function GuidedTour({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const [stops, setStops] = useState<Stop[] | null>(null)
  const [index, setIndex] = useState(0)
  const [done, setDone] = useState(false)

  useEffect(() => {
    const frame = requestAnimationFrame(() => setStops(findStops(steps)))
    return () => cancelAnimationFrame(frame)
  }, [steps])

  const stop = !done && stops && stops.length > 0 ? stops[Math.min(index, stops.length - 1)] : null

  useEffect(() => {
    if (!stop) return
    stop.el.classList.add(...HIGHLIGHT)
    stop.el.scrollIntoView?.({ block: 'nearest' })
    return () => stop.el.classList.remove(...HIGHLIGHT)
  }, [stop])

  if (!stop || !stops) return null
  const last = index >= stops.length - 1

  function finish() {
    setDone(true)
    onDone()
  }

  return (
    <Popover.Root
      open
      onOpenChange={(open, details) => {
        if (!open && details.reason === 'escape-key') finish()
      }}
    >
      <Popover.Portal>
        <Popover.Positioner anchor={stop.el} side="bottom" sideOffset={10} collisionPadding={12} className="z-50">
          <Popover.Popup
            data-testid="guided-tour"
            className="w-72 max-w-[calc(100vw-24px)] space-y-2 rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none"
          >
            <p className="text-xs font-medium text-muted-foreground">{index + 1} din {stops.length}</p>
            <Popover.Title className="text-base font-semibold">{stop.step.title}</Popover.Title>
            <Popover.Description className="text-muted-foreground">{stop.step.body}</Popover.Description>
            <div className="flex items-center justify-between gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={finish}>Sari peste</Button>
              <div className="flex gap-1">
                <Button variant="outline" size="sm" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
                  Înapoi
                </Button>
                {last ? (
                  <Button size="sm" onClick={finish}>Gata</Button>
                ) : (
                  <Button size="sm" onClick={() => setIndex((i) => i + 1)}>Următorul</Button>
                )}
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
