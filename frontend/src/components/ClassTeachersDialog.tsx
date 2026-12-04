import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  addClassTeacher as addRequest,
  listClassTeachers as listRequest,
  removeClassTeacher as removeRequest,
  type ClassPermission,
  type ClassTeacher,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { PERMISSION_LABELS } from '@/lib/school'
import { LoadingRows } from '@/components/LoadingCards'

interface Props {
  schoolClass: { id: number; name: string }
  onClose: () => void
  /** Injected in tests. */
  api?: { list: typeof listRequest; add: typeof addRequest; remove: typeof removeRequest }
}

/**
 * 7.5 „Profesorii clasei”: the owner and the co-teachers. A co-teacher (a teacher of the same school, by email) gets
 * full rights or grading only; the server refuses the change to anyone without full rights on the class (404).
 */
export function ClassTeachersDialog({ schoolClass, onClose, api = { list: listRequest, add: addRequest, remove: removeRequest } }: Props) {
  const [teachers, setTeachers] = useState<ClassTeacher[] | null>(null)
  const [email, setEmail] = useState('')
  const [permission, setPermission] = useState<ClassPermission>('GRADE')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(() => {
    api.list(schoolClass.id).then(setTeachers).catch((e) => setError(errorMessage(e)))
  }, [api, schoolClass.id])

  useEffect(reload, [reload])

  async function add(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.add(schoolClass.id, { email: email.trim(), permission })
      setEmail('')
      reload()
    } catch (err) {
      const message = errorMessage(err)
      setError(/404|nu există/i.test(message) ? 'Nu există un profesor cu acest email în școala clasei (sau nu poți schimba profesorii clasei).' : message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(teacher: ClassTeacher) {
    setError(null)
    try {
      await api.remove(schoolClass.id, teacher.teacherId)
      reload()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Profesorii clasei ${schoolClass.name}`}
      description="Un coprofesor (de exemplu un suplinitor) vede clasa; cu drepturi complete lucrează ca tine, cu „doar corectare” doar citește și corectează.">
      <div className="space-y-4">
        <ul className="divide-y rounded-md border" data-testid="class-teachers">
          {(teachers ?? []).map((t) => (
            <li key={t.teacherId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                <span className="font-medium">{t.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {t.email} · {t.owner ? 'profesorul clasei' : PERMISSION_LABELS[t.permission]}
                </span>
              </span>
              {!t.owner && (
                <Button size="sm" variant="outline" onClick={() => void remove(t)} aria-label={`Scoate pe ${t.name}`}>Scoate</Button>
              )}
            </li>
          ))}
          {teachers === null && <li className="px-3"><LoadingRows label="Se încarcă…" /></li>}
        </ul>
        <form className="space-y-3" onSubmit={add}>
          <div className="space-y-1">
            <Label htmlFor="coteacher-email">Adaugă un coprofesor (email)</Label>
            <Input id="coteacher-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="coteacher-permission">Drepturi</Label>
            <select id="coteacher-permission" className={selectClass} value={permission}
                    onChange={(e) => setPermission(e.target.value as ClassPermission)}>
              <option value="GRADE">Doar corectare</option>
              <option value="FULL">Drepturi complete</option>
            </select>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Închide</Button>
            <Button type="submit" disabled={busy || !email.trim()}>Adaugă</Button>
          </div>
        </form>
      </div>
    </Dialog>
  )
}
