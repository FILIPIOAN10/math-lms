import { useId, useState, type FormEvent } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { Link } from 'react-router-dom'
import { Megaphone, Pin } from 'lucide-react'
import { MathContent } from '@/components/MathContent'
import { MathField } from '@/components/MathField'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  createAnnouncement,
  deleteAnnouncement,
  markAnnouncementRead,
  updateAnnouncement,
  type Announcement,
  type TeacherAnnouncement,
} from '@/lib/api'
import { localInputToIso } from '@/lib/assignments'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { useClassAnnouncements, useMyAnnouncements } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { LoadingRows } from '@/components/LoadingCards'

type Reader = 'STUDENT' | 'PARENT'

/** One announcement for its reader: the class, who wrote it, the text (LaTeX shown as maths) and "Am citit". */
export function AnnouncementCard({
  announcement,
  onRead,
}: {
  announcement: Announcement
  onRead?: () => void
}) {
  const a = announcement
  return (
    <Card data-testid="announcement" data-read={a.read} className={cn(!a.read && 'border-primary/40 bg-primary-soft')}>
      <CardContent className="space-y-2 py-4">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {a.pinned ? <Pin aria-hidden="true" className="size-3.5 text-primary" /> : <Megaphone aria-hidden="true" className="size-3.5" />}
          <span className="font-medium text-foreground">{a.className}</span>
          {a.authorName && <span>· {a.authorName}</span>}
          <span>· {formatDate(a.createdAt)}</span>
          {a.pinned && <span className="sr-only">(fixat)</span>}
        </p>
        <MathContent className="text-sm">{a.body}</MathContent>
        {a.eventAt && <p className="text-xs text-primary">În calendar: {formatDate(a.eventAt)}</p>}
        {onRead && (
          a.read ? (
            <p className="text-xs text-muted-foreground">Citit ✓</p>
          ) : (
            <Button size="sm" variant="outline" onClick={onRead}>Am citit</Button>
          )
        )}
      </CardContent>
    </Card>
  )
}

/** The same announcement as a low band: two lines of it at most, the whole text one tap away on /anunturi. */
function AnnouncementBand({ announcement: a, onRead }: { announcement: Announcement; onRead: () => void }) {
  return (
    <div data-testid="announcement" data-read={a.read} className="flex items-center gap-3 rounded-lg bg-warm-soft px-3 py-2 text-sm">
      {a.pinned ? <Pin aria-hidden="true" className="size-4 shrink-0 text-warm-foreground" /> : <Megaphone aria-hidden="true" className="size-4 shrink-0 text-warm-foreground" />}
      <div className="min-w-0 flex-1">
        <MathContent className="line-clamp-2">{a.body}</MathContent>
        <p className="text-xs text-muted-foreground">
          {[a.className, a.authorName].filter(Boolean).join(' · ')}
          {a.eventAt && <> · În calendar: {formatDate(a.eventAt)}</>}
          {' · '}<Link to="/anunturi" className="text-primary hover:underline">Citește tot</Link>
          {a.pinned && <span className="sr-only"> (fixat)</span>}
        </p>
      </div>
      {!a.read && <Button size="sm" variant="ghost" onClick={onRead}>Am citit</Button>}
    </div>
  )
}

/**
 * Loads the reader's announcements and lets them mark one read. The mark goes into the stored copy too, so coming
 * back to Acasă before the server answers does not show it unread again; a failed mark is undone.
 */
function useAnnouncements(role: Reader) {
  const client = useAppQueryClient()
  const query = useMyAnnouncements(role)
  const list = query.data
  const error = query.error && !query.data ? errorMessage(query.error) : null
  const stale = query.error !== null && query.data !== undefined
  const retry = () => void query.refetch()
  const setRead = (id: number, read: boolean) =>
    client.setQueryData<Announcement[]>(queryKeys.announcements.mine(role),
      (l) => l?.map((a) => (a.id === id ? { ...a, read } : a)))
  const read = (id: number) => {
    setRead(id, true)
    markAnnouncementRead(role, id).catch((e) => {
      setRead(id, false)
      toast({ message: errorMessage(e), tone: 'danger' })
    })
  }
  return { list, error, read, retry, stale }
}

/**
 * Acasă: the announcements that still need the reader - not read yet, or pinned by the teacher - at most three, above
 * everything else. Nothing at all when there are none (the home page has enough without an empty card).
 * `compact` (the student's home): each is a low band, so the next task stays in the first screen of a phone.
 */
export function AnnouncementsStrip({ role, compact = false }: { role: Reader; compact?: boolean }) {
  const { list, error, read, retry } = useAnnouncements(role)
  if (error && !list) return <LoadFailed message="Anunțurile nu s-au încărcat." onRetry={retry} />
  if (!list) return null
  const shown = list.filter((a) => !a.read || a.pinned).slice(0, 3)
  if (shown.length === 0) return null
  return (
    <section aria-label="Anunțuri" data-testid="announcements-strip" className="space-y-2">
      {shown.map((a) => compact
        ? <AnnouncementBand key={a.id} announcement={a} onRead={() => read(a.id)} />
        : <AnnouncementCard key={a.id} announcement={a} onRead={() => read(a.id)} />)}
      {list.length > shown.length && (
        <Link to="/anunturi" className="text-sm text-primary hover:underline">Toate anunțurile ({list.length})</Link>
      )}
    </section>
  )
}

/** /anunturi: every live announcement of the reader's classes, pinned first, then newest. */
export function AnnouncementsList({ role }: { role: Reader }) {
  const { list, error, read, retry } = useAnnouncements(role)
  if (error) return <LoadFailed message={error} onRetry={retry} />
  if (!list) return <LoadingRows label="Se încarcă…" />
  if (list.length === 0) {
    return <p className="text-sm text-muted-foreground">Niciun anunț de la profesori acum.</p>
  }
  return (
    <div className="space-y-2">
      {list.map((a) => <AnnouncementCard key={a.id} announcement={a} onRead={() => read(a.id)} />)}
    </div>
  )
}

interface Draft {
  body: string
  pinned: boolean
  visibleToParents: boolean
  expires: string // datetime-local, '' = never
  eventAt: string // datetime-local, '' = no calendar event
  sendEmail: boolean
}

const EMPTY_DRAFT: Draft = { body: '', pinned: false, visibleToParents: true, expires: '', eventAt: '', sendEmail: false }

function isoToLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * The teacher's announcements to one class: "Anunț nou" (text with LaTeX, pinned, for parents too, until when, by
 * email too), and the ones already sent with "citit de X din Y", to change or delete.
 */
export function ClassAnnouncements({ classId }: { classId: number }) {
  const client = useAppQueryClient()
  const listQuery = useClassAnnouncements(classId)
  const list = listQuery.data ?? null
  const setList = (change: (list: TeacherAnnouncement[] | undefined) => TeacherAnnouncement[] | undefined) =>
    client.setQueryData(queryKeys.classes.announcements(classId), change)
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [busy, setBusy] = useState(false)
  const [actionError, setError] = useState<string | null>(null)
  const loadError = listQuery.isError && !listQuery.isFetching ? errorMessage(listQuery.error) : null
  const error = actionError ?? (editing === null ? loadError : null)
  const ids = useId()

  function open(a: TeacherAnnouncement | null) {
    setError(null)
    setEditing(a ? a.id : 'new')
    setDraft(a ? {
      body: a.body, pinned: a.pinned, visibleToParents: a.visibleToParents, expires: isoToLocalInput(a.expiresAt),
      eventAt: isoToLocalInput(a.eventAt ?? null), sendEmail: false,
    } : EMPTY_DRAFT)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (draft.body.trim() === '') {
      setError('Scrie textul anunțului.')
      return
    }
    const expiresAt = draft.expires ? localInputToIso(draft.expires) : null
    const eventAt = draft.eventAt ? localInputToIso(draft.eventAt) : null
    if (expiresAt && Date.parse(expiresAt) <= Date.now()) {
      setError('Data de expirare trebuie să fie în viitor.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const request = { body: draft.body, pinned: draft.pinned, visibleToParents: draft.visibleToParents,
        expiresAt, eventAt, sendEmail: draft.sendEmail }
      if (editing === 'new') {
        const created = await createAnnouncement(classId, request)
        setList((l) => [created, ...(l ?? [])])
        toast({ message: 'Anunțul a fost trimis clasei.', tone: 'success' })
      } else if (editing !== null) {
        const updated = await updateAnnouncement(editing, request)
        setList((l) => l?.map((a) => (a.id === updated.id ? updated : a)) ?? l)
        toast({ message: 'Anunțul a fost modificat.', tone: 'success' })
      }
      setEditing(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  // the ids being deleted: a second click on the same „Șterge” does nothing
  const [removing, setRemoving] = useState<number[]>([])
  async function remove(a: TeacherAnnouncement) {
    if (removing.includes(a.id)) return
    setRemoving((r) => [...r, a.id])
    const before = list
    setList((l) => l?.filter((x) => x.id !== a.id) ?? l)
    try {
      await deleteAnnouncement(a.id)
      toast({ message: 'Anunțul a fost șters.' })
    } catch (err) {
      setList(() => before ?? undefined)
      toast({ message: errorMessage(err), tone: 'danger' })
    } finally {
      setRemoving((r) => r.filter((id) => id !== a.id))
    }
  }

  return (
    <section aria-labelledby={`${ids}-h`} className="space-y-3" data-testid="class-announcements">
      <div className="flex items-center justify-between gap-2">
        <h2 id={`${ids}-h`} className="font-medium">Anunțuri pentru clasă</h2>
        {editing === null && <Button size="sm" onClick={() => open(null)}>Anunț nou</Button>}
      </div>

      {editing !== null && (
        <Card>
          <CardContent className="py-4">
            <form className="space-y-3" onSubmit={save}>
              <div className="space-y-1.5">
                <Label htmlFor={`${ids}-body`}>Textul anunțului</Label>
                <MathField id={`${ids}-body`} multiline livePreview value={draft.body} onChange={(body) => setDraft({ ...draft, body })}
                  placeholder="Ex.: Joi avem test din fracții ($\frac{a}{b}$)." />
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={draft.pinned} onChange={(e) => setDraft({ ...draft, pinned: e.target.checked })} />
                  Fixat sus pe Acasă
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={draft.visibleToParents} onChange={(e) => setDraft({ ...draft, visibleToParents: e.target.checked })} />
                  Îl văd și părinții
                </label>
                {editing === 'new' && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={draft.sendEmail} onChange={(e) => setDraft({ ...draft, sendEmail: e.target.checked })} />
                    Trimite și pe email
                  </label>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${ids}-event`}>Data evenimentului (opțional)</Label>
                <Input id={`${ids}-event`} type="datetime-local" value={draft.eventAt}
                  onChange={(e) => setDraft({ ...draft, eventAt: e.target.value })} className="max-w-60" />
                <p className="text-xs text-muted-foreground">Dacă anunțul anunță un test sau o întâlnire, apare și în calendar.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${ids}-exp`}>Dispare după (opțional)</Label>
                <Input id={`${ids}-exp`} type="datetime-local" value={draft.expires} onChange={(e) => setDraft({ ...draft, expires: e.target.value })} className="max-w-60" />
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={busy}>Renunță</Button>
                <Button type="submit" disabled={busy}>{editing === 'new' ? 'Trimite anunțul' : 'Salvează'}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {editing === null && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {list && list.length === 0 && editing === null && (
        <p className="text-sm text-muted-foreground">Niciun anunț încă. Scrie unul când ai ceva de spus întregii clase.</p>
      )}
      {list?.map((a) => (
        <Card key={a.id} data-testid="teacher-announcement" className={cn(a.expired && 'opacity-60')}>
          <CardContent className="space-y-2 py-3">
            <MathContent className="text-sm">{a.body}</MathContent>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{formatDate(a.createdAt)}</span>
              {a.pinned && <span>fixat</span>}
              {!a.visibleToParents && <span>doar elevii</span>}
              {a.eventAt && <span>în calendar: {formatDate(a.eventAt)}</span>}
              {a.expired ? <span>expirat</span> : a.expiresAt && <span>până la {formatDate(a.expiresAt)}</span>}
              <span data-testid="read-count">citit de {a.readCount} din {a.audienceCount}</span>
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => open(a)}>Modifică</Button>
              <Button size="sm" variant="ghost" className="text-destructive" disabled={removing.includes(a.id)} onClick={() => void remove(a)}>Șterge</Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </section>
  )
}

/** The page behind the bell's link and "Toate anunțurile". */
export function AnnouncementsPage({ role }: { role: Reader }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Anunțuri</h1>
        <p className="text-sm text-muted-foreground">Ce le-au scris profesorii claselor{role === 'PARENT' ? ' copiilor tăi' : ' tale'}.</p>
      </div>
      <AnnouncementsList role={role} />
      <Link to="/" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Înapoi acasă</Link>
    </div>
  )
}
