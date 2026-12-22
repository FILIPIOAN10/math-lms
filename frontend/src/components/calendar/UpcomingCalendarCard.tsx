import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { type CalendarEvent } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useCalendarEvents } from '@/lib/queries'

const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const dayLabel = new Intl.DateTimeFormat('ro-RO', { weekday: 'short', day: 'numeric', month: 'short' })
const timeLabel = new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' })

function localEventDate(event: CalendarEvent): Date {
  if (event.allDayDate) {
    const [year, month, day] = event.allDayDate.split('-').map(Number)
    return new Date(year, month - 1, day)
  }
  return new Date(event.startsAt!)
}

/** A compact preview of the next seven days, shared by student and parent home pages. */
export function UpcomingCalendarCard({ studentId, always = false }: {
  studentId?: number
  /** Shown with nothing this week too: on the student's home it is the way to the calendar, which has no menu link. */
  always?: boolean
}) {
  const today = new Date()
  const from = key(today)
  const to = key(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6))
  // Shown at once on the way back to a home, then refreshed; the dates are in the key, so tomorrow loads its own week.
  // The same entry as the calendar page's for these dates (lib/queries).
  const loaded = useCalendarEvents(from, to, studentId).data
  // Homework already handed in stays in the full calendar (ticked) but is not something to do this week.
  const events = loaded?.filter((event) => event.type !== 'ASSIGNMENT_DONE')

  if (!always && (!events || events.length === 0)) return null
  return (
    <Card data-testid="home-calendar-week">
      <CardContent className="space-y-2 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-medium">Săptămâna asta</h2>
          <Link to="/calendar" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Deschide calendarul</Link>
        </div>
        {events?.length === 0 && <p className="text-sm text-muted-foreground">Nimic în calendar săptămâna asta.</p>}
        {events && events.length > 0 && <ul className="space-y-1">
          {events.slice(0, 3).map((event) => {
            const date = localEventDate(event)
            return <li key={event.id}>
              <Link to={event.url ?? '/calendar'} className={cn('flex items-baseline justify-between gap-2 rounded-md border-l-2 bg-muted/30 px-2 py-1 text-sm hover:bg-muted',
                event.type === 'ASSIGNMENT_DUE' ? 'border-l-rose-500' : event.type === 'EN_EXAM' ? 'border-l-violet-500' : 'border-l-primary')}>
                <span className="min-w-0 truncate">{event.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {event.allDayDate ? dayLabel.format(date) : `${dayLabel.format(date)} · ${timeLabel.format(date)}`}
                </span>
              </Link>
            </li>
          })}
        </ul>}
      </CardContent>
    </Card>
  )
}
