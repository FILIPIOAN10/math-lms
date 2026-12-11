import { useRef, useState, type FormEvent } from 'react'
import { DifferentiationPreview } from '@/components/DifferentiationPreview'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  createDifferentiated,
  previewDifferentiation,
  type DifferentiationPreview as Preview,
  type LevelOverride,
  type SchoolClass,
} from '@/lib/api'
import { defaultHomeworkDue, isoToLocalInput, localInputToIso } from '@/lib/assignments'
import { moveStudent } from '@/lib/differentiation'
import { EN_AREAS } from '@/lib/enChapters'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { useEnChapters } from '@/lib/queries'

/**
 * 7.2 „Temă diferențiată pe capitol”: the class, the EN chapters and how many questions; the preview puts each student
 * on a level from their mastery of those chapters (the teacher may move anyone), then every student gets their own
 * test at their level, from questions they have not seen, as homework with this deadline.
 */
export function DifferentiatedHomeworkDialog({ classes, onClose, onCreated }: {
  classes: SchoolClass[]
  onClose: () => void
  onCreated: (result: { students: number; title: string; className: string }) => Promise<void> | void
}) {
  // the same list as Capitole EN: already there when the teacher came from a page that showed it
  const chaptersQuery = useEnChapters()
  const chapters = chaptersQuery.data ?? []
  const [classId, setClassId] = useState(classes.length === 1 ? String(classes[0].id) : '')
  const [picked, setPicked] = useState<number[]>([])
  const [count, setCount] = useState('8')
  const [due, setDue] = useState(() => defaultHomeworkDue(Date.now()))
  const [title, setTitle] = useState('')
  const [overrides, setOverrides] = useState<LevelOverride[]>([])
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (chaptersQuery.isError && !chaptersQuery.isFetching ? errorMessage(chaptersQuery.error) : null)

  const codes = chapters.filter((c) => picked.includes(c.id)).map((c) => c.code)
  const n = Number(count)
  const ready = classId !== '' && picked.length > 0 && Number.isInteger(n) && n >= 1 && n <= 30

  // a preview asked for before the choices changed must not land on the new choices
  const asked = useRef(0)
  function changed() {
    asked.current++
    setPreview(null)
    setOverrides([])
  }

  function toggle(id: number) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
    changed()
  }

  async function showPreview(nextOverrides: LevelOverride[]) {
    const mine = ++asked.current
    setBusy(true)
    setError(null)
    try {
      const next = await previewDifferentiation(Number(classId), { chapterIds: picked, count: n, overrides: nextOverrides })
      if (asked.current !== mine) return
      setPreview(next)
      setOverrides(nextOverrides)
    } catch (e) {
      if (asked.current === mine) setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!preview) {
      await showPreview(overrides)
      return
    }
    setBusy(true)
    setError(null)
    const name = title.trim() || `Temă pe ${codes.join(', ')}`
    try {
      const created = await createDifferentiated(Number(classId), {
        title: name, chapterIds: picked, count: n, dueAt: localInputToIso(due), overrides,
      })
      await onCreated({ students: created.students, title: name, className: classes.find((c) => String(c.id) === classId)?.name ?? '' })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Temă diferențiată pe capitol" wide
            description="Fiecare elev primește propriul test, pe nivelul lui la capitolele alese. Elevul nu vede nivelul.">
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="diff-class">Clasa</Label>
            <select id="diff-class" className={selectClass} value={classId} onChange={(e) => { setClassId(e.target.value); changed() }}>
              <option value="">Alege clasa</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="diff-count">Întrebări pentru fiecare elev</Label>
            <Input id="diff-count" type="number" min={1} max={30} value={count} onChange={(e) => { setCount(e.target.value); changed() }} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="diff-due">Termen</Label>
            <Input id="diff-due" type="datetime-local" value={due} min={isoToLocalInput(new Date().toISOString())}
                   onChange={(e) => setDue(e.target.value)} />
          </div>
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Capitolele EN</legend>
          <div className="grid max-h-48 gap-x-4 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
            {EN_AREAS.map((area) => chapters.filter((c) => c.area === area.value).map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />
                <span className="truncate">{c.code} {c.title}</span>
              </label>
            )))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1">
          <Label htmlFor="diff-title">Titlul temei</Label>
          <Input id="diff-title" value={title} maxLength={160} placeholder={codes.length ? `Temă pe ${codes.join(', ')}` : 'Temă pe capitolele alese'}
                 onChange={(e) => setTitle(e.target.value)} />
        </div>

        {preview && (
          <DifferentiationPreview preview={preview} disabled={busy}
                                  onMove={(studentId, level) => showPreview(moveStudent(overrides, studentId, level))} />
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || !ready || due === ''}>{preview ? 'Dă tema' : 'Vezi nivelurile'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
