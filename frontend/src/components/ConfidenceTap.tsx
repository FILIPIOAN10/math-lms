import { Button } from '@/components/ui/button'
import type { Confidence } from '@/lib/api'
import { CONFIDENCE_CHOICES } from '@/lib/confidence'

/**
 * "Cât de bine o știi?" - one tap: before "Verifică" in the daily review, and under a chosen grilă of a test with no
 * timer (V117). Optional and never graded: in the review a right answer tapped "Am ghicit" just comes back after the
 * same gap instead of a longer one; on a test only the teacher's statistics read it. Tapping the chosen one again
 * takes it back. `note` is a short line after the question ("Nu contează la notă.").
 */
export function ConfidenceTap({
  value,
  onChange,
  disabled,
  note,
}: {
  value: Confidence | null
  onChange: (value: Confidence | null) => void
  disabled?: boolean
  note?: string
}) {
  return (
    <div data-testid="confidence-tap" role="group" aria-label="Cât de bine o știi?" className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">Cât de bine o știi?</span>
      {CONFIDENCE_CHOICES.map((choice) => (
        <Button
          key={choice.value}
          type="button"
          size="sm"
          variant={value === choice.value ? 'default' : 'outline'}
          aria-pressed={value === choice.value}
          disabled={disabled}
          onClick={() => onChange(value === choice.value ? null : choice.value)}
        >
          {choice.label}
        </Button>
      ))}
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </div>
  )
}
