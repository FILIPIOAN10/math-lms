import { type CalendarEvent } from '@/lib/api'
import { useCalendarEvents } from '@/lib/queries'

const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/**
 * What the calendar holds for the next seven days (undefined until it has loaded). Shown at once on the way back to a
 * home, then refreshed; the dates are in the key, so tomorrow loads its own week. The same entry as the calendar
 * page's for these dates (lib/queries).
 */
export function useWeekEvents(studentId?: number): CalendarEvent[] | undefined {
  const today = new Date()
  const from = key(today)
  const to = key(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6))
  // Homework already handed in stays in the full calendar (ticked) but is not something to do this week.
  return useCalendarEvents(from, to, studentId).data?.filter((event) => event.type !== 'ASSIGNMENT_DONE')
}
