import { Page } from '@/components/Page'
import { useState, type FormEvent } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { useConfirm } from '@/components/useConfirm'
import { ErrorState } from '@/components/ErrorState'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  createSchool,
  removeSchoolMember,
  setSchoolMember,
  type School,
  type SchoolMember,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useRefresh, useSchoolMembers, useSchools } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { selectClass } from '@/lib/formClasses'
import { roleLabel } from '@/lib/roles'
import { toast } from '@/lib/toast'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * 7.5 `/admin/scoli` (platform admin): the schools, and who is in each - teachers and principals, put there by the
 * email of an existing staff account. A teacher's own classes move with them.
 */
export function AdminSchoolsPage() {
  usePageTitle('Școli')
  const schoolsQuery = useSchools()
  const schools = schoolsQuery.data ?? null
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (schoolsQuery.isError && !schools ? errorMessage(schoolsQuery.error) : null)
  const [name, setName] = useState('')
  const [city, setCity] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)

  const refresh = useRefresh()
  // the counts on each card and every member list open come from the server again
  const reload = () => void refresh(queryKeys.schools.all)

  async function create(e: FormEvent) {
    e.preventDefault()
    if (creating) return
    setCreating(true)
    setError(null)
    try {
      await createSchool({ name: name.trim(), city: city.trim() })
      setName('')
      setCity('')
      toast({ message: 'Școala a fost creată.', tone: 'success' })
      reload()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setCreating(false)
    }
  }

  return (
    <Page width="work">
      <div>
        <h1 className="text-2xl font-semibold">Școli</h1>
        <p className="text-sm text-muted-foreground">Profesorii aceleiași școli își pot partaja testele; directorul vede cifrele claselor școlii lui.</p>
      </div>
      {error && <ErrorState message={error} />}
      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="school-name">Școală nouă</Label>
          <Input id="school-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="school-city">Localitatea</Label>
          <Input id="school-city" value={city} maxLength={100} onChange={(e) => setCity(e.target.value)} />
        </div>
        <Button type="submit" disabled={!name.trim() || creating}>Creează</Button>
      </form>
      <div className="space-y-3" data-testid="schools">
        {schools?.length === 0 && (
          <EmptyState title="Nicio școală încă" body="Creează prima școală mai sus, apoi pune profesorii și directorul în ea." />
        )}
        {schools?.map((s) => (
          <Card key={s.id}>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{s.name}{s.city ? ` · ${s.city}` : ''}</h2>
                  <p className="text-sm text-muted-foreground">
                    {s.teachers} profesori · {s.principals} directori · {s.classes} clase
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setOpen(open === s.id ? null : s.id)}>
                  {open === s.id ? 'Ascunde oamenii' : 'Oamenii școlii'}
                </Button>
              </div>
              {open === s.id && <SchoolMembers school={s} onChanged={reload} />}
            </CardContent>
          </Card>
        ))}
      </div>
    </Page>
  )
}

function SchoolMembers({ school, onChanged }: { school: School; onChanged: () => void }) {
  const membersQuery = useSchoolMembers(school.id)
  const members = membersQuery.data ?? null
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'TEACHER' | 'PRINCIPAL'>('TEACHER')
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (membersQuery.isError && !members ? errorMessage(membersQuery.error) : null)
  const [busy, setBusy] = useState(false)
  const { confirm, dialog } = useConfirm()

  async function run(action: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
      onChanged() // the school's counts and this list
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    await run(async () => {
      await setSchoolMember(school.id, { email: email.trim(), role })
      setEmail('')
    })
  }

  async function remove(member: SchoolMember) {
    const yes = await confirm({
      title: `Scoți pe ${member.name} din școală?`,
      body: 'Nu mai vede datele școlii până nu e pus din nou.',
      confirmLabel: 'Scoate',
      destructive: true,
    })
    if (yes) await run(() => removeSchoolMember(school.id, member.id))
  }

  return (
    <div className="space-y-3">
      {dialog}
      <ul className="divide-y rounded-md border text-sm">
        {members?.length === 0 && <li className="px-3 py-2 text-muted-foreground">Nimeni încă.</li>}
        {members?.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <span>
              <span className="font-medium">{m.name}</span>
              <span className="block text-xs text-muted-foreground">{m.email} · {roleLabel(m.role)}</span>
            </span>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void remove(m)} aria-label={`Scoate pe ${m.name} din școală`}>Scoate</Button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor={`member-email-${school.id}`}>Email (cont de profesor sau director)</Label>
          <Input id={`member-email-${school.id}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`member-role-${school.id}`}>Ca</Label>
          <select id={`member-role-${school.id}`} className={selectClass} value={role}
                  onChange={(e) => setRole(e.target.value as 'TEACHER' | 'PRINCIPAL')}>
            <option value="TEACHER">Profesor</option>
            <option value="PRINCIPAL">Director</option>
          </select>
        </div>
        <Button type="submit" disabled={!email.trim() || busy}>Pune în școală</Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">Un cont făcut director trebuie să se reconecteze ca să vadă panoul.</p>
    </div>
  )
}
