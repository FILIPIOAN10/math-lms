import { useEffect, useId, useState, type FormEvent } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  getSimulationSettings,
  saveSimulationSettings,
  type SimulationGrading,
  type SimulationSettings,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'

const GRADINGS: { value: SimulationGrading; label: string; hint: string }[] = [
  { value: 'SELF', label: 'Elevul își corectează singur', hint: 'după barem, imediat după ce predă; nota apare pe loc.' },
  { value: 'TEACHER', label: 'Le corectez eu', hint: 'problemele ajung la „De corectat”; nota apare după corectare.' },
]

/**
 * „Simulări EN" on a class (6.3): who corrects SUBIECTUL al III-lea of a simulation, and how many a student may start
 * in a week (0 = none). The grile and short answers are always marked automatically.
 */
export function SimulationSettingsDialog({ classId, className, onClose, load = getSimulationSettings, save = saveSimulationSettings }: {
  classId: number
  className: string
  onClose: () => void
  /** Injected in tests. */
  load?: (classId: number) => Promise<SimulationSettings>
  save?: (classId: number, settings: SimulationSettings) => Promise<SimulationSettings>
}) {
  const perWeekId = useId()
  const [grading, setGrading] = useState<SimulationGrading | null>(null)
  const [perWeek, setPerWeek] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    load(classId)
      .then((s) => {
        if (cancelled) return
        setGrading(s.grading)
        setPerWeek(String(s.perWeek))
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [classId, load])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!grading) return
    setBusy(true)
    setError(null)
    try {
      await save(classId, { grading, perWeek: Number(perWeek) })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Simulări EN — ${className}`}
            description="Grilele și răspunsurile scurte se corectează automat; aici alegi cine corectează problemele.">
      {grading === null && !error && <LoadingRows rows={3} />}
      {grading !== null && (
        <form onSubmit={submit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">SUBIECTUL al III-lea</legend>
            {GRADINGS.map((g) => (
              <label key={g.value} className="flex items-start gap-2 text-sm">
                <input type="radio" name="simulation-grading" className="mt-1" checked={grading === g.value}
                       onChange={() => setGrading(g.value)} />
                <span><span className="font-medium">{g.label}</span> <span className="text-muted-foreground">— {g.hint}</span></span>
              </label>
            ))}
          </fieldset>
          <div className="space-y-1">
            <Label htmlFor={perWeekId}>Simulări pe săptămână, de elev</Label>
            <Input id={perWeekId} type="number" min={0} max={14} inputMode="numeric" className="w-24" value={perWeek}
                   onChange={(e) => setPerWeek(e.target.value)} />
            <p className="text-xs text-muted-foreground">0 = elevii clasei nu pot porni simulări.</p>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Renunță</Button>
            <Button type="submit" disabled={busy || perWeek.trim() === ''}>Salvează</Button>
          </div>
        </form>
      )}
      {grading === null && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </Dialog>
  )
}
