import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ApiError, startSchoolYear, type ClassSummary, type SchoolClass } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { selectClass } from '@/lib/formClasses'
import { managesClass } from '@/lib/school'
import { likelyStep, nextClassName, type YearStep } from '@/lib/schoolYear'
import { cn } from '@/lib/utils'

interface Plan {
  step: YearStep
  nextName: string
}

/**
 * „An școlar nou”: what the students of each class do, proposed from its name (5A moves to 6A, an eighth grade
 * finished) and changed row by row. Every class that ends goes in the archive with its grades; the next ones start with
 * the same students. One request, all or nothing.
 */
export function SchoolYearDialog({ classes, summaries, onClose, onStarted }: {
  classes: SchoolClass[]
  summaries: Record<number, ClassSummary>
  onClose: () => void
  /** The classes just opened, and how many went in the archive. */
  onStarted: (opened: SchoolClass[], archived: number) => Promise<void> | void
}) {
  // Only what the teacher changed: the rest follows the names.
  const [changes, setChanges] = useState<Record<number, Partial<Plan>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const mine = classes.filter((c) => managesClass(summaries[c.id]))
  const rows = mine.map((c) => ({
    c, step: likelyStep(c.name), nextName: nextClassName(c.name), ...changes[c.id],
  }))
  const change = (id: number, plan: Partial<Plan>) => setChanges((old) => ({ ...old, [id]: { ...old[id], ...plan } }))
  const ending = rows.filter((row) => row.step !== 'stay')
  const moving = rows.filter((row) => row.step === 'next')
  const ready = ending.length > 0 && moving.every((row) => row.nextName.trim() !== '')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const opened = await startSchoolYear(ending.map(({ c, step, nextName }) => ({
        classId: c.id, nextName: step === 'next' ? nextName.trim() : null,
      })))
      await onStarted(opened, ending.length)
      onClose()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? `${errorMessage(err)} Nu s-a schimbat nimic.` : errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="An școlar nou"
      description="Clasa veche intră în arhivă, cu note cu tot. Clasa nouă pornește cu aceiași elevi și cu catalogul gol."
      wide
    >
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium">Ce fac elevii fiecărei clase?</legend>
          <ul className="mt-1 divide-y divide-border">
            {rows.map(({ c, step, nextName }) => (
              <li key={c.id} data-testid="school-year-row"
                  className="grid gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_11rem_10rem] sm:items-center">
                <p className="min-w-0 truncate text-sm">
                  <span className="font-medium">{c.name}</span>
                  {summaries[c.id] && (
                    <span className="text-muted-foreground"> · {roCount(summaries[c.id].students, 'elev', 'elevi')}</span>
                  )}
                </p>
                <select
                  aria-label={`Elevii din ${c.name}`}
                  className={cn(selectClass, 'w-full')}
                  value={step}
                  disabled={busy}
                  onChange={(e) => change(c.id, { step: e.target.value as YearStep })}
                >
                  <option value="next">trec în clasa…</option>
                  <option value="finished">au terminat</option>
                  <option value="stay">rămân în ea</option>
                </select>
                {step === 'next' && (
                  <Input
                    aria-label={`Clasa în care trec elevii din ${c.name}`}
                    placeholder="numele clasei noi"
                    value={nextName}
                    maxLength={120}
                    disabled={busy}
                    onChange={(e) => change(c.id, { nextName: e.target.value })}
                  />
                )}
              </li>
            ))}
          </ul>
        </fieldset>
        {mine.length < classes.length && (
          <p className="text-sm text-muted-foreground">Clasele în care doar corectezi le mută profesorul lor.</p>
        )}

        <p className="text-sm text-muted-foreground">
          Elevii nu mai văd clasa veche, dar rezultatele lor rămân. Cărțile și temele nu trec la clasa nouă, iar testele
          le poți copia din Teste. O clasă se poate scoate oricând din arhivă.
        </p>
        <p role="status" className="text-sm font-medium">
          {ending.length === 0
            ? 'Nicio clasă nu se schimbă.'
            : [
                `${roCount(ending.length, 'clasă intră', 'clase intră')} în arhivă`,
                moving.length > 0 ? `${roCount(moving.length, 'clasă nouă se deschide', 'clase noi se deschid')}` : null,
              ].filter(Boolean).join(', ') + '.'}
        </p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Renunță</Button>
          <Button type="submit" disabled={busy || !ready}>{busy ? 'Se pregătește…' : 'Începe anul nou'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
