import { useState } from 'react'
import { MathContent } from '@/components/MathContent'
import { Button } from '@/components/ui/button'

/** The teacher's hints, in order, revealed one at a time. */
export function Hints({ hints, testId }: { hints: string[]; testId: string }) {
  const [shown, setShown] = useState(0)
  if (hints.length === 0) return null
  return (
    <div data-testid={testId} className="space-y-2">
      {hints.slice(0, shown).map((hint, i) => (
        <div key={i} className="rounded-lg border border-info/40 bg-info-soft p-3 text-sm">
          <p className="text-xs font-medium text-info-foreground">Indiciul {i + 1}</p>
          <MathContent>{hint}</MathContent>
        </div>
      ))}
      {shown < hints.length && (
        <Button size="sm" variant="outline" onClick={() => setShown((n) => n + 1)}>
          {hints.length === 1 ? 'Arată un indiciu' : `Arată indiciul ${shown + 1} din ${hints.length}`}
        </Button>
      )}
    </div>
  )
}
