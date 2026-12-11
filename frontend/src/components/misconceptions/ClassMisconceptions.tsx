import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { HomeSection } from '@/components/home/HomeBits'
import { LoadFailed } from '@/components/LoadFailed'
import { MathContent } from '@/components/MathContent'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  createMisconceptionCatchUp,
  getClassMisconceptions,
  type ClassMisconception,
  type ClassMisconceptions,
} from '@/lib/api'
import { localInputToIso } from '@/lib/assignments'
import { defaultCatchUpDue } from '@/lib/catchUp'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { catchUpStudentIds, classMisconceptionLine } from '@/lib/misconceptions'
import { useCached } from '@/lib/useCached'

/**
 * „Greșeli tipice” on the class page (V118): each typical mistake the class's students made in handed-in papers, the
 * most students still making it first, with who and a catch-up homework aimed at it. Nothing until a tagged wrong
 * option was chosen; a teacher without tags gets a pointer to the catalogue instead.
 */
export function ClassMisconceptionsSection({ classId }: { classId: number }) {
  const cached = useCached<ClassMisconceptions>(`class-misconceptions:${classId}`, () => getClassMisconceptions(classId))
  const data = cached.data
  const [open, setOpen] = useState<ClassMisconception | null>(null)
  const [given, setGiven] = useState<string | null>(null)

  if (cached.error !== null && !data) {
    return <LoadFailed message="Greșelile tipice nu s-au încărcat." onRetry={() => void cached.reload()} />
  }
  if (!data) return null
  return (
    <HomeSection title="Greșeli tipice"
                 action={<Link to="/admin/greseli-tipice" className="text-xs underline">Catalogul de greșeli</Link>}>
      {data.misconceptions.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="class-misconceptions-empty">
          Nicio greșeală tipică încă. Etichetează variantele greșite cu o greșeală din catalog (din statisticile unui
          test) și aici vezi cine o face, în toate testele.
        </p>
      ) : (
        <Card>
          <CardContent className="divide-y p-0" data-testid="class-misconceptions">
            {data.misconceptions.map((m) => (
              <div key={m.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-medium"><MathContent inline>{m.name}</MathContent></p>
                  <p className="text-xs text-muted-foreground">{classMisconceptionLine(m, data.classSize)}</p>
                  <p className="text-xs">
                    {m.hits.map((h, i) => (
                      <span key={h.studentId}>
                        {i > 0 && ', '}
                        <Link to={`/admin/students/${h.studentId}`}
                              className={h.rightSince ? 'text-muted-foreground line-through hover:underline' : 'hover:underline'}>
                          {h.fullName}
                        </Link>
                        {h.times > 1 && ` (${h.times})`}
                      </span>
                    ))}
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" disabled={m.questions === 0}
                        title={m.questions === 0 ? 'Nicio întrebare din testele tale nu are această greșeală.' : undefined}
                        onClick={() => { setGiven(null); setOpen(m) }}>
                  Temă pe greșeala asta
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      {given && (
        <p role="status" className="text-sm">
          {given} <Link to="/admin/assignments" className="underline">Vezi temele</Link>
        </p>
      )}
      {open && (
        <MisconceptionCatchUpDialog
          misconception={open}
          classId={classId}
          onClose={() => setOpen(null)}
          onCreated={(text) => { setGiven(text); void cached.reload() }}
          createMisconceptionCatchUp={createMisconceptionCatchUp}
        />
      )}
    </HomeSection>
  )
}

/**
 * The catch-up homework on one typical mistake: who made it (those who have not answered it right since already
 * ticked), how many questions with it (from the teacher's tests, those the students have not met first), a deadline a
 * week out. One click makes the test, publishes it for the class and gives it to the ticked students only. The API call
 * is passed in, so the dialog is tested without the network.
 */
export function MisconceptionCatchUpDialog({ misconception, classId, onClose, onCreated, createMisconceptionCatchUp }: {
  misconception: ClassMisconception
  classId: number
  onClose: () => void
  onCreated: (text: string) => void
  createMisconceptionCatchUp: typeof import('@/lib/api').createMisconceptionCatchUp
}) {
  const [studentIds, setStudentIds] = useState<number[]>(() => catchUpStudentIds(misconception))
  const [count, setCount] = useState(() => String(Math.min(3, Math.max(1, misconception.questions))))
  const [due, setDue] = useState(() => defaultCatchUpDue())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const max = Math.max(1, Math.min(10, misconception.questions))

  function toggle(id: number) {
    setStudentIds((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const iso = localInputToIso(due)
    if (Date.parse(iso) <= Date.now()) {
      setError('Termenul trebuie să fie în viitor.')
      return
    }
    setBusy(true)
    try {
      const chosen = misconception.hits.map((h) => h.studentId).filter((id) => studentIds.includes(id))
      const result = await createMisconceptionCatchUp(misconception.id, {
        schoolClassId: classId, studentIds: chosen, count: Math.min(max, Number(count)), dueAt: iso,
      })
      onCreated(`Am dat tema pe „${misconception.name}” (${roCount(result.questionCount, 'întrebare', 'întrebări')}) la `
        + `${roCount(chosen.length, 'elev', 'elevi')}.`)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Temă pe o greșeală tipică">
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <p className="text-sm font-medium"><MathContent inline>{misconception.name}</MathContent></p>
        <p className="text-sm text-muted-foreground">
          Copiez în test întrebări din testele tale care au această greșeală ca variantă ({misconception.questions}
          {' '}{misconception.questions === 1 ? 'găsită' : 'găsite'}; întâi cele pe care elevii nu le-au văzut), îl public
          pentru clasă și îl dau doar elevilor bifați. Sunt bifați cei care nu au răspuns corect de atunci.
        </p>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-2 text-sm font-medium">Elevi</legend>
          {misconception.hits.map((h) => {
            const label = `${h.fullName} (${roCount(h.times, 'dată', 'ori')}${h.rightSince ? ', corect de atunci' : ''})`
            return (
              <label key={h.studentId} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={studentIds.includes(h.studentId)}
                       onChange={() => toggle(h.studentId)} aria-label={label} />
                {label}
              </label>
            )
          })}
        </fieldset>
        <div className="flex flex-col gap-2">
          <Label htmlFor="mcount">Câte întrebări</Label>
          <Input id="mcount" type="number" min={1} max={max} value={count} onChange={(e) => setCount(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="mdue">Termen</Label>
          <Input id="mdue" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || studentIds.length === 0 || due === '' || !(Number(count) >= 1)}>
            {`Dă tema (${roCount(studentIds.length, 'elev', 'elevi')})`}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
