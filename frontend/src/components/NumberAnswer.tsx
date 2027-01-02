import { useState, type ReactNode } from 'react'
import { MathAnswerInput, type MathFieldFactory } from '@/components/MathAnswerInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { isLatex, isNumber, MAX_NUMBER_LENGTH, plainAnswer } from '@/lib/numericAnswer'

/**
 * Where a student types a number. A plain text box (a phone's number pad has no comma, slash or brackets); "fx" swaps
 * it for the math keyboard (3.2), where a fraction is drawn as one - the answer is then LaTeX, read the same by the
 * server. An answer already written with the keyboard opens with it.
 *
 * Switching never loses the answer: back in the plain box a drawn fraction reads 3/4 (the answer itself stays as it
 * was until the student types), and "fx" draws it again. A formula the plain box cannot write (a root, a power) is
 * cleared only after a yes, and "fx" brings it back while the box is still empty. When the keyboard cannot load, the
 * plain box takes over at once, with the answer in it.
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
  // The math keyboard did not load: the plain box took over (another "fx" tries again).
  const [mathDown, setMathDown] = useState(false)
  // "fx" was pressed on a formula the plain box cannot write: asked before it is cleared.
  const [asking, setAsking] = useState(false)
  // The formula cleared after that yes, until the student types something else.
  const [kept, setKept] = useState<string | null>(null)
  const tooLong = value.length > MAX_NUMBER_LENGTH
  // In the plain box a drawn answer reads as typed; one that cannot be written plainly shows as it is, not lost.
  const shown = plainAnswer(value) ?? value

  function toPlain() {
    if (plainAnswer(value) === null) {
      setAsking(true)
      return
    }
    setMath(false)
  }

  function toMath() {
    if (kept !== null && value === '') onChange(kept)
    setKept(null)
    setMathDown(false)
    setMath(true)
  }

  function clearFormula() {
    setKept(value)
    onChange('')
    setAsking(false)
    setMath(false)
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {math ? (
          <MathAnswerInput id={id} label={label} value={value} disabled={disabled} onChange={onChange} onCommit={onCommit}
            load={loadMath}
            onUnavailable={() => {
              setAsking(false)
              setMathDown(true)
              setMath(false)
            }} />
        ) : (
          <Input
            id={id}
            data-testid={testId}
            value={shown}
            disabled={disabled}
            maxLength={MAX_NUMBER_LENGTH}
            autoComplete="off"
            aria-label={label}
            aria-describedby={hintId}
            className="w-44 max-sm:w-full"
            onChange={(e) => {
              setKept(null)
              onChange(e.target.value)
            }}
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
          onClick={math ? toPlain : toMath}
        >
          fx
        </Button>
        {children}
      </div>
      {asking && (
        <div role="group" aria-label="Treci la căsuța simplă?"
             className="space-y-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm">
          <p>
            Formula are semne pe care căsuța simplă nu le poate scrie (radical, putere, π). Dacă treci la ea, scrii
            răspunsul din nou.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={disabled} onClick={() => setAsking(false)}>Rămân la formulă</Button>
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={clearFormula}>
              Șterg formula
            </Button>
          </div>
        </div>
      )}
      {mathDown && !math && (
        <p role="status" className="text-sm text-warning-foreground">
          Tastatura matematică nu s-a putut încărca. Scrie răspunsul aici; „fx” încearcă din nou.
        </p>
      )}
      {kept !== null && !math && value === '' && (
        <p className="text-sm text-muted-foreground">Formula ta e păstrată: apasă fx ca s-o readuci.</p>
      )}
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
