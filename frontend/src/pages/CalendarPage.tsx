import { Page } from '@/components/Page'
import { useMemo, useState } from 'react'
import { useConfirm } from '@/components/useConfirm'
import { LoadFailed } from '@/components/LoadFailed'
import { CalendarDays, ChevronLeft, ChevronRight, Clipboard, ExternalLink, RotateCw, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ErrorState } from '@/components/ErrorState'
import { useAuth } from '@/context/AuthContext'
import {
  createCalendarSubscription,
  revokeCalendarSubscription,
  type CalendarEvent,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useCalendarEvents, useCalendarSubscription, useClasses, useMyChildren } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { cn } from '@/lib/utils'
import { usePageTitle } from '@/lib/usePageTitle'
import { LoadingRows } from '@/components/LoadingCards'

type View = 'month' | 'week'
const WEEKDAYS = ['Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ', 'Du']
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const localDate = (key: string) => {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}
const addDays = (date: Date, count: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + count)
const mondayStart = (date: Date) => addDays(date, -((date.getDay() + 6) % 7))
const monthGridStart = (date: Date) => mondayStart(new Date(date.getFullYear(), date.getMonth(), 1))
const displayMonth = new Intl.DateTimeFormat('ro-RO', { month: 'long', year: 'numeric' })
const displayDay = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' })
const displayDate = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short' })
const displayTime = new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' })

// The day an event falls on is the school's day, like the hour shown next to it - not the device's (another time
// zone would move a midnight deadline to the day before). en-CA gives 2026-12-06, the form of dateKey.
const schoolDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit',
})
const eventKey = (event: CalendarEvent) => event.allDayDate ?? schoolDay.format(new Date(event.startsAt!))

function eventTime(event: CalendarEvent): string {
  return event.allDayDate ? 'Toată ziua' : displayTime.format(new Date(event.startsAt!))
}

function eventTone(type: string): string {
  if (type === 'ASSIGNMENT_DUE') return 'border-l-rose-500'
  if (type === 'ASSIGNMENT_DONE') return 'border-l-success'
  if (type === 'ASSIGNMENT_OPEN') return 'border-l-sky-500'
  if (type === 'EN_EXAM') return 'border-l-violet-500'
  if (type === 'ANNOUNCEMENT') return 'border-l-amber-500'
  return 'border-l-emerald-500'
}

/** Monthly/week calendar with dated class events, study tasks and a revocable Google/Apple subscription link. */
export function CalendarPage() {
  usePageTitle('Calendar')
  const { user } = useAuth()
  const parent = user?.role === 'PARENT'
  const staff = user?.role === 'ADMIN' || user?.role === 'TEACHER'
  const [view, setView] = useState<View>('month')
  const [visibleDate, setVisibleDate] = useState(() => new Date())
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()))
  const childrenQuery = useMyChildren(parent)
  const children = useMemo(() => childrenQuery.data ?? [], [childrenQuery.data])
  // the child picked, else the first one (a child no longer linked falls back to the first too)
  const [pickedChild, setChildId] = useState<number | undefined>()
  const childId = pickedChild !== undefined && children.some((child) => child.id === pickedChild) ? pickedChild : children[0]?.id
  const classesQuery = useClasses(staff)
  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data])
  const [classId, setClassId] = useState<number | undefined>()
  const [feedUrl, setFeedUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setError] = useState<string | null>(null)
  const client = useAppQueryClient()
  // The calendar itself remains usable if the subscription status cannot be read.
  const subscriptionActive = useCalendarSubscription().data?.active ?? false
  const setSubscriptionActive = (active: boolean) => client.setQueryData(queryKeys.calendar.subscription(), { active })

  const range = useMemo(() => {
    if (view === 'week') {
      const start = mondayStart(visibleDate)
      return { from: dateKey(start), to: dateKey(addDays(start, 6)) }
    }
    const start = monthGridStart(visibleDate)
    return { from: dateKey(start), to: dateKey(addDays(start, 41)) }
  }, [view, visibleDate])

  // a parent's events are one child's: they wait for the list of children
  const eventsQuery = useCalendarEvents(range.from, range.to, parent ? childId : undefined, !parent || childrenQuery.isSuccess)
  const events = eventsQuery.data ?? null
  const eventsFailed = eventsQuery.isError && !events
  const loadEvents = () => void eventsQuery.refetch()
  const { confirm, dialog: confirmDialog } = useConfirm()
  const loadFailure = [childrenQuery, classesQuery, eventsQuery].find((q) => q.isError && !q.data)?.error
  const error = actionError ?? (loadFailure ? errorMessage(loadFailure) : null)

  const filteredEvents = useMemo(() => (events ?? []).filter((event) => classId === undefined || event.className === classes.find((klass) => klass.id === classId)?.name), [classId, classes, events])

  const eventsByDate = useMemo(() => {
    const byDate = new Map<string, CalendarEvent[]>()
    for (const event of filteredEvents) {
      const key = eventKey(event)
      byDate.set(key, [...(byDate.get(key) ?? []), event])
    }
    return byDate
  }, [filteredEvents])

  const displayedDays = useMemo(() => {
    const start = view === 'week' ? mondayStart(visibleDate) : monthGridStart(visibleDate)
    const count = view === 'week' ? 7 : 42
    return Array.from({ length: count }, (_, i) => addDays(start, i))
  }, [view, visibleDate])

  const selectedEvents = eventsByDate.get(selectedDate) ?? []

  function move(amount: number) {
    setVisibleDate((date) => view === 'week'
      ? addDays(date, amount * 7)
      : new Date(date.getFullYear(), date.getMonth() + amount, 1))
  }

  async function issueLink() {
    setBusy(true)
    setError(null)
    try {
      const result = await createCalendarSubscription()
      setFeedUrl(result.feedUrl)
      setSubscriptionActive(true)
      setCopied(false)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function revokeLink() {
    const yes = await confirm({
      title: 'Revoci linkul de calendar?',
      body: 'Calendarele în care l-ai adăugat nu mai primesc evenimente. Poți face oricând un link nou.',
      confirmLabel: 'Revocă',
      destructive: true,
    })
    if (!yes) return
    setBusy(true)
    setError(null)
    try {
      await revokeCalendarSubscription()
      setFeedUrl(null)
      setSubscriptionActive(false)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    if (!feedUrl) return
    try {
      await navigator.clipboard.writeText(feedUrl)
      setCopied(true)
    } catch {
      setError('Nu am putut copia linkul. Selectează-l și copiază-l manual.')
    }
  }

  const webcalUrl = feedUrl ? feedUrl.replace(/^https?:/i, 'webcal:') : null
  const googleUrl = webcalUrl ? `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl)}` : null
  const title = view === 'week'
    ? `${displayDate.format(mondayStart(visibleDate))} – ${displayDate.format(addDays(mondayStart(visibleDate), 6))}`
    : displayMonth.format(visibleDate)

  return (
    <Page width="work">
      {confirmDialog}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Calendar</h1>
          <p className="text-sm text-muted-foreground">Teme, teste, anunțuri și pașii din planul de studiu.</p>
        </div>
        {parent && children.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            Copil
            <select aria-label="Alege copilul" className="h-9 rounded-lg border border-border bg-background px-3" value={childId ?? ''}
              onChange={(e) => setChildId(Number(e.target.value))}>
              {children.map((child) => <option key={child.id} value={child.id}>{child.fullName}</option>)}
            </select>
          </label>
        )}
        {staff && classes.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Clasă
            <select aria-label="Filtrează după clasă" className="h-9 rounded-lg border border-border bg-background px-3"
              value={classId ?? ''} onChange={(e) => setClassId(e.target.value ? Number(e.target.value) : undefined)}>
              <option value="">Toate clasele</option>
              {classes.map((klass) => <option key={klass.id} value={klass.id}>{klass.name}</option>)}
            </select>
          </label>
        )}
      </header>

      {error && <ErrorState message={error} />}
      {parent && childrenQuery.data?.length === 0 && !error ? (
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Nu este încă legat niciun copil de contul tău.</CardContent></Card>
      ) : (
        <>
          <Card data-testid="calendar-view">
            <CardContent className="space-y-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Button size="icon" variant="outline" aria-label="Perioada anterioară" onClick={() => move(-1)}><ChevronLeft /></Button>
                  <h2 className="min-w-40 text-center font-medium capitalize">{title}</h2>
                  <Button size="icon" variant="outline" aria-label="Perioada următoare" onClick={() => move(1)}><ChevronRight /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { const today = new Date(); setVisibleDate(today); setSelectedDate(dateKey(today)) }}>Azi</Button>
                </div>
                <div className="flex rounded-lg bg-muted p-1" role="group" aria-label="Mod de afișare">
                  <Button size="sm" variant={view === 'month' ? 'secondary' : 'ghost'} aria-pressed={view === 'month'} onClick={() => setView('month')}>Lună</Button>
                  <Button size="sm" variant={view === 'week' ? 'secondary' : 'ghost'} aria-pressed={view === 'week'} onClick={() => setView('week')}>Săptămână</Button>
                </div>
              </div>

              <div className="grid grid-cols-7 border-b text-center text-xs font-medium text-muted-foreground">
                {WEEKDAYS.map((day) => <div key={day} className="pb-2">{day}</div>)}
              </div>
              {view === 'month' ? (
                <div className="grid grid-cols-7 overflow-hidden rounded-lg border">
                  {displayedDays.map((date) => {
                    const key = dateKey(date)
                    const dayEvents = eventsByDate.get(key) ?? []
                    const inMonth = date.getMonth() === visibleDate.getMonth()
                    const today = key === dateKey(new Date())
                    return (
                      <button type="button" key={key} onClick={() => setSelectedDate(key)} aria-label={`${displayDay.format(date)}${dayEvents.length ? `, ${dayEvents.length} evenimente` : ''}`}
                        aria-pressed={selectedDate === key} className={cn('min-h-24 border-b border-r p-1.5 text-left align-top transition-colors hover:bg-muted/70 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary sm:min-h-28',
                          !inMonth && 'bg-muted/30 text-muted-foreground', selectedDate === key && 'bg-primary/5', 'nth-[7n]:border-r-0')}>
                        <span className={cn('inline-flex size-7 items-center justify-center rounded-full text-xs', today && 'bg-primary text-primary-foreground font-semibold')}>{date.getDate()}</span>
                        <span className="mt-1 flex flex-col gap-1">
                          {dayEvents.slice(0, 2).map((event) => <span key={event.id} className={cn('truncate rounded border-l-2 bg-background/80 px-1 py-0.5 text-xs', eventTone(event.type))}>{event.title}</span>)}
                          {dayEvents.length > 2 && <span className="px-1 text-xs text-muted-foreground">+{dayEvents.length - 2} altele</span>}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-7">
                  {displayedDays.map((date) => {
                    const key = dateKey(date)
                    return <section key={key} className="min-h-28 rounded-lg border p-2" aria-label={displayDay.format(date)}>
                      <button type="button" className="mb-2 text-sm font-medium hover:text-primary" onClick={() => setSelectedDate(key)}>{displayDay.format(date)}</button>
                      <div className="space-y-1">
                        {(eventsByDate.get(key) ?? []).map((event) => <EventRow key={event.id} event={event} compact />)}
                        {(eventsByDate.get(key) ?? []).length === 0 && <p className="text-xs text-muted-foreground">Fără evenimente</p>}
                      </div>
                    </section>
                  })}
                </div>
              )}

              <section aria-live="polite" className="space-y-2 border-t pt-3">
                <h3 className="font-medium capitalize">{displayDay.format(localDate(selectedDate))}</h3>
                {events === null && eventsFailed ? <LoadFailed message="Evenimentele nu s-au încărcat." onRetry={() => void loadEvents()} />
                  : events === null ? <LoadingRows rows={3} label="Se încarcă evenimentele…" />
                  : selectedEvents.length === 0 ? <p className="text-sm text-muted-foreground">Nu ai evenimente în această zi.</p>
                    : selectedEvents.map((event) => <EventRow key={event.id} event={event} />)}
              </section>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 py-4">
              <div className="flex items-start gap-3">
                <CalendarDays aria-hidden="true" className="mt-0.5 size-5 text-primary" />
                <div className="min-w-0 flex-1">
                  <h2 className="font-medium">Abonează-te în Google sau Apple Calendar</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Calendarul se actualizează automat. Linkul este privat și poate fi revocat oricând.</p>
                </div>
              </div>
              {subscriptionActive && <p role="status" className="text-sm text-success-foreground">Abonamentul este activ.</p>}
              {feedUrl ? (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input aria-label="Adresa calendarului" readOnly value={feedUrl} onFocus={(e) => e.currentTarget.select()}
                      className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-muted/40 px-3 text-xs" />
                    <Button variant="outline" onClick={() => void copyLink()}><Clipboard />{copied ? 'Copiat' : 'Copiază'}</Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {googleUrl && <a className={buttonVariants({ variant: 'outline', size: 'sm' })} href={googleUrl} target="_blank" rel="noreferrer">Google Calendar <ExternalLink /></a>}
                    {webcalUrl && <a className={buttonVariants({ variant: 'outline', size: 'sm' })} href={webcalUrl}>Abonează-te pe iPhone</a>}
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => void issueLink()}><RotateCw />Generează link nou</Button>
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => void revokeLink()}><X />Revocă linkul</Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Generarea unui link nou îl dezactivează pe cel vechi. Pe iPhone poți folosi linkul „webcal” sau adaugi adresa din Calendar → Calendare → Adaugă un abonament.</p>
                </div>
              ) : (
                <Button disabled={busy} onClick={() => void issueLink()}>{busy ? 'Se pregătește…' : subscriptionActive ? 'Generează din nou linkul' : 'Generează linkul privat'}</Button>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </Page>
  )
}

function EventRow({ event, compact = false }: { event: CalendarEvent; compact?: boolean }) {
  const content = <>
    <span className="font-medium">{event.title}</span>
    {!compact && event.description && <span className="block text-xs text-muted-foreground">{event.description}</span>}
    <span className="block text-xs text-muted-foreground">{eventTime(event)}{event.className ? ` · ${event.className}` : ''}</span>
  </>
  const classes = cn('block w-full rounded-md border-l-2 bg-muted/30 px-2 py-1.5 text-left text-sm', eventTone(event.type), event.url && 'hover:bg-muted')
  return event.url
    ? <Link to={event.url} className={classes}>{content}</Link>
    : <div className={classes}>{content}</div>
}
