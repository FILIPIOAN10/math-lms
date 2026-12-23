import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { downloadClassGrades as downloadRequest, type GradebookFormat } from '@/lib/api'
import { saveBlob } from '@/lib/download'
import { errorMessage } from '@/lib/errors'
import { periodDays, periodValid, schoolYearStart, type PeriodChoice } from '@/lib/gradebookPeriod'

interface Props {
  open: boolean
  onClose: () => void
  classId: number
  className: string | null
  /** The period chosen at first; without it, the semester we are in. */
  initialPeriod?: PeriodChoice
  /** A day of the school year whose semesters are offered. */
  today?: Date
  /** Injected in tests. */
  downloadClassGrades?: typeof downloadRequest
}

const FORMATS: { value: GradebookFormat; label: string; hint: string }[] = [
  { value: 'xlsx', label: 'Excel', hint: 'cu media fiecărui elev și a fiecărui test' },
  { value: 'pdf', label: 'PDF', hint: 'de printat sau de predat' },
  { value: 'csv', label: 'CSV', hint: 'doar notele, pentru alt program' },
]

/**
 * 4.3 "Descarcă notele": which days (a semester of the current school year, everything, or a custom range - by the day
 * each paper was handed in) and which file (Excel, PDF, CSV). The file is named after the class and the period.
 */
export function GradebookExportDialog({ open, onClose, classId, className, initialPeriod, today = new Date(),
  downloadClassGrades = downloadRequest }: Props) {
  const [choice, setChoice] = useState<PeriodChoice>(
    () => initialPeriod ?? (today.getMonth() >= 1 && today.getMonth() <= 7 ? 'sem2' : 'sem1'))
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [format, setFormat] = useState<GradebookFormat>('xlsx')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const year = schoolYearStart(today)
  const days = periodDays(choice, today, custom)
  const valid = periodValid(days)
  const periods: { value: PeriodChoice; label: string }[] = [
    { value: 'sem1', label: `Semestrul I (1 sept. ${year} – 31 ian. ${year + 1})` },
    { value: 'sem2', label: `Semestrul II (1 feb. – 31 aug. ${year + 1})` },
    { value: 'all', label: 'Toate notele' },
    { value: 'custom', label: 'Alte zile' },
  ]

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    setError(null)
    try {
      const blob = await downloadClassGrades(classId, format, days)
      const suffix = choice === 'sem1' ? `-sem1-${year}` : choice === 'sem2' ? `-sem2-${year + 1}`
        : choice === 'custom' ? `-${days.from ?? 'inceput'}_${days.to ?? 'azi'}` : ''
      saveBlob(blob, `note-${className ?? `clasa-${classId}`}${suffix}.${format}`)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="Descarcă notele"
      description="Notele se iau după ziua în care elevul a predat lucrarea; la fiecare test contează nota cea mai mare.">
      <form className="space-y-4" onSubmit={submit}>
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium">Perioada</legend>
          {periods.map((p) => (
            <label key={p.value} className="flex items-center gap-2 text-sm">
              <input type="radio" name="gradebook-period" value={p.value} checked={choice === p.value}
                onChange={() => setChoice(p.value)} className="size-4" />
              {p.label}
            </label>
          ))}
          {choice === 'custom' && (
            <div className="flex flex-wrap gap-3 pt-1 pl-6">
              <div className="space-y-1">
                <Label htmlFor="gradebook-from">De la</Label>
                <Input id="gradebook-from" type="date" value={custom.from}
                  onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="gradebook-to">Până la</Label>
                <Input id="gradebook-to" type="date" value={custom.to}
                  onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
              </div>
            </div>
          )}
          {!valid && <p className="text-sm text-destructive">Ziua de sfârșit e înaintea celei de început.</p>}
        </fieldset>

        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium">Fișierul</legend>
          {FORMATS.map((f) => (
            <label key={f.value} className="flex items-center gap-2 text-sm">
              <input type="radio" name="gradebook-format" value={f.value} checked={format === f.value}
                onChange={() => setFormat(f.value)} className="size-4" />
              <span><span className="font-medium">{f.label}</span> <span className="text-muted-foreground">— {f.hint}</span></span>
            </label>
          ))}
        </fieldset>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Renunță</Button>
          <Button type="submit" disabled={busy || !valid}>{busy ? 'Se descarcă...' : 'Descarcă'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
