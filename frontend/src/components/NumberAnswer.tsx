import { useState, type ReactNode } from 'react'
import { MathAnswerInput, type MathFieldFactory } from '@/components/MathAnswerInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { isLatex, isNumber, MAX_NUMBER_LENGTH } from '@/lib/numericAnswer'

/**
 * Where a student types a number. A plain text box (a phone's number pad has no comma, slash or brackets); "fx" swaps
 * it for the math keyboard (3.2), where a fraction is drawn as one - the answer is then LaTeX, read the same by the
 * server. An answer already written with the keyboard opens with it.
 */
export function NumberAnswer({ id, label, value, disabled, onChange, onCommit, children, hint, warning, testId = 'item-number', loadMath }: {
  id: string
  label: string
  value: string
  disabled?: boolean
  /** The line under the box; the default is for a numeric question. */
  hint?: string
  /** What to say when the text is not a number; the default warns that it earns no points. */
  warning?: string
  testId?: string
  onChange: (value: string) => void
  /** The student left the box or pressed Enter. */
  onCommit?: () => void
  children?: ReactNode
  /** Injected in tests: the math field to use instead of MathLive. */
  loadMath?: () => Promise<MathFieldFactory>
}) {
  const hintId = `${id}-hint`
  const [math, setMath] = useState(() => isLatex(value))
  const tooLong = value.length > MAX_NUMBER_LENGTH
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {math ? (
          <MathAnswerInput id={id} label={label} value={value} disabled={disabled} onChange={onChange} onCommit={onCommit}
            load={loadMath} />
        ) : (
          <Input
            id={id}
            data-testid={testId}
            value={value}
            disabled={disabled}
            maxLength={MAX_NUMBER_LENGTH}
            autoComplete="off"
            aria-label={label}
            aria-describedby={hintId}
            className="w-44 max-sm:w-full"
            onChange={(e) => onChange(e.target.value)}
            onBlur={onCommit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onCommit?.()
              }
            }}
          />
        )}
        <Button
          type="button"
          size="sm"
          variant={math ? 'secondary' : 'outline'}
          disabled={disabled}
          aria-pressed={math}
          aria-label={math ? 'Înapoi la căsuța simplă' : 'Tastatura matematică (fracții, radicali, puteri)'}
          title={math ? 'Căsuța simplă' : 'Tastatura matematică'}
          onClick={() => {
            // Back to the plain box: the LaTeX would read badly there, so it starts empty.
            if (math && isLatex(value)) onChange('')
            setMath(!math)
          }}
        >
          fx
        </Button>
        {children}
      </div>
      <p id={hintId} className="text-xs text-muted-foreground">
        {hint ?? (math ? 'Scrie numărul cu tastatura de mai jos: fracția ca fracție, perioada între paranteze.'
          : 'Scrie doar numărul: 12, 0,5, 1/2 sau 0,(3).')}
      </p>
      {tooLong && (
        <p role="status" className="text-sm text-warning-foreground">Răspunsul e prea lung: scrie doar numărul.</p>
      )}
      {!tooLong && value.trim() !== '' && !isNumber(value) && (
        <p role="status" className="text-sm text-warning-foreground">
          {warning ?? 'Nu pare un număr. Așa nu primește puncte, chiar dacă rezultatul e corect.'}
        </p>
      )}
    </div>
  )
}
