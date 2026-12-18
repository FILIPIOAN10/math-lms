import { useEffect, useState, type FormEvent } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  enrollStudent, listActiveUsers, listRoster, unenroll, type AdminUserSummary, type Difficulty, type Enrollment,
  type Exercise, type SchoolClass,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'

const DIFFICULTIES: Difficulty[] = ['EASY', 'MEDIUM', 'HARD']

/** Create/edit dialog for a class, book or chapter (name/title + optional description). */
export function TitleDescriptionDialog({
  open,
  onClose,
  heading,
  nameLabel,
  initialName,
  initialDescription,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  heading: string
  nameLabel: string
  initialName: string
  initialDescription: string
  onSubmit: (name: string, description: string | null) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await onSubmit(name.trim(), description.trim() || null)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={heading}>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">{nameLabel}</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="description">Descriere (opțional)</Label>
          <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Anulează
          </Button>
          <Button type="submit" disabled={busy || name.trim() === ''}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** Create/edit dialog for an exercise (statement/solution LaTeX + difficulty). */
export function ExerciseDialog({
  open,
  onClose,
  initial,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  initial: Exercise | null
  onSubmit: (input: { statement: string; solution: string | null; difficulty: Difficulty | null }) => Promise<void>
}) {
  const [statement, setStatement] = useState(initial?.statement ?? '')
  const [solution, setSolution] = useState(initial?.solution ?? '')
  const [difficulty, setDifficulty] = useState<Difficulty | ''>(initial?.difficulty ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await onSubmit({
        statement: statement.trim(),
        solution: solution.trim() || null,
        difficulty: difficulty === '' ? null : difficulty,
      })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={initial ? 'Editează exercițiul' : 'Adaugă exercițiu'}
      description="Enunțul și soluția pot conține LaTeX între $…$ sau $$…$$."
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="statement">Enunț</Label>
          <Textarea id="statement" value={statement} onChange={(e) => setStatement(e.target.value)} required autoFocus />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="solution">Soluție (opțional)</Label>
          <Textarea id="solution" value={solution} onChange={(e) => setSolution(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="difficulty">Dificultate</Label>
          <select
            id="difficulty"
            className={selectClass}
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty | '')}
          >
            <option value="">— nespecificată —</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Anulează
          </Button>
          <Button type="submit" disabled={busy || statement.trim() === ''}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** Roster management for one class: list enrolled students, add, remove. */
export function EnrollDialog({ open, onClose, schoolClass }: { open: boolean; onClose: () => void; schoolClass: SchoolClass }) {
  const [roster, setRoster] = useState<Enrollment[]>([])
  const [students, setStudents] = useState<AdminUserSummary[]>([])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    Promise.all([listRoster(schoolClass.id), listActiveUsers('STUDENT')])
      .then(([r, s]) => {
        setRoster(r)
        setStudents(s)
      })
      .catch((e) => setError(errorMessage(e)))
  }, [schoolClass.id])

  const enrolledIds = new Set(roster.map((r) => r.studentId))
  const candidates = students.filter((s) => !enrolledIds.has(s.id))

  function toggle(id: number) {
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  /** One request per student, in order; one that fails does not stop the others, and is reported by name. */
  async function addPicked() {
    setError(null)
    setBusy(true)
    const failures: string[] = []
    for (const id of picked) {
      try {
        const created = await enrollStudent(schoolClass.id, id)
        setRoster((prev) => [...prev, created])
      } catch (e) {
        failures.push(`${students.find((s) => s.id === id)?.fullName ?? id}: ${errorMessage(e)}`)
      }
    }
    setPicked(new Set())
    setBusy(false)
    if (failures.length > 0) setError(failures.join(' · '))
  }

  async function remove(enrollmentId: number) {
    setError(null)
    try {
      await unenroll(enrollmentId)
      setRoster((prev) => prev.filter((r) => r.id !== enrollmentId))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={`Elevi — ${schoolClass.name}`}>
      <div className="space-y-4">
        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">Toți elevii activi sunt deja în această clasă.</p>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Adaugă elevi</span>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground hover:underline"
                onClick={() => setPicked(picked.size === candidates.length ? new Set() : new Set(candidates.map((s) => s.id)))}
              >
                {picked.size === candidates.length ? 'Deselectează tot' : 'Selectează tot'}
              </button>
            </div>
            <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {candidates.map((s) => (
                <li key={s.id}>
                  <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm">
                    <input type="checkbox" checked={picked.has(s.id)} disabled={busy} onChange={() => toggle(s.id)} />
                    {s.fullName} <span className="text-muted-foreground">({s.email})</span>
                  </label>
                </li>
              ))}
            </ul>
            <Button onClick={addPicked} disabled={busy || picked.size === 0}>
              {busy ? 'Se adaugă…' : `Adaugă selectații (${picked.size})`}
            </Button>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        {roster.length === 0 ? (
          <EmptyState text={EMPTY.teacher.noStudents} inline />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {roster.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  <Link to={`/admin/students/${r.studentId}`} className="hover:underline">{r.studentName}</Link>{' '}
                  <span className="text-muted-foreground">({r.studentEmail})</span>
                </span>
                <Button variant="destructive" size="xs" onClick={() => remove(r.id)}>
                  Scoate
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Închide
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/** Picks the teacher a class belongs to. */
export function TeacherDialog({ schoolClass, teachers, onClose, onSave }: {
  schoolClass: SchoolClass
  teachers: AdminUserSummary[]
  onClose: () => void
  onSave: (teacherId: number) => Promise<void>
}) {
  const [teacherId, setTeacherId] = useState<string>(schoolClass.teacherId === null ? '' : String(schoolClass.teacherId))
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (teacherId === '') return
    setBusy(true)
    try {
      await onSave(Number(teacherId))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Profesorul clasei ${schoolClass.name}`}>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="class-teacher">Profesor</Label>
          <select
            id="class-teacher"
            data-testid="class-teacher-select"
            className={selectClass}
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
          >
            {schoolClass.teacherId === null && <option value="">Fără profesor</option>}
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.fullName}</option>
            ))}
          </select>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || teacherId === '' || Number(teacherId) === schoolClass.teacherId}>
            Salvează
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
