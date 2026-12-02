/** "4 oct. 2026, 10:30" in Romanian, or an em dash when there is no date yet. */
export function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}

/** "4 oct. 2026": the day alone, where the hour says nothing. */
export function formatDay(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('ro-RO', { dateStyle: 'medium' }) : '—'
}

/** "1 minut", "19 minute", "120 de minute": counted the way Romanian counts (see roCount). */
export function formatMinutes(minutes: number): string {
  return roCount(minutes, 'minut', 'minute')
}

/** "1 subiect", "4 subiecte", "20 de subiecte": Romanian adds "de" when the last two digits are 00 or 20–99. */
export function roCount(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`
  const lastTwo = n % 100
  return `${n}${n !== 0 && (lastTwo === 0 || lastTwo >= 20) ? ' de ' : ' '}${many}`
}

/** "Ana Maria Pop" -> "AM": up to two initials, for a person's round badge. */
export function initials(fullName: string): string {
  return fullName.trim().split(/\s+/).slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('')
}

/** "a", "b", "c"... - an option's letter by its place, as a paper test prints a), b), c), d). Empty if not found. */
export function optionLetter(index: number): string {
  return index >= 0 ? String.fromCharCode(97 + index) : ''
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** "acum", "acum 5 min", "acum o oră", "acum 3 ore", "ieri", "acum 3 zile", then the date. */
export function relativeTime(iso: string, now = Date.now()): string {
  const ms = Math.max(0, now - new Date(iso).getTime())
  if (ms < MINUTE) return 'acum'
  if (ms < HOUR) return `acum ${Math.floor(ms / MINUTE)} min`
  if (ms < DAY) {
    const hours = Math.floor(ms / HOUR)
    return hours === 1 ? 'acum o oră' : `acum ${roCount(hours, 'oră', 'ore')}`
  }
  if (ms < 2 * DAY) return 'ieri'
  if (ms < 7 * DAY) return `acum ${roCount(Math.floor(ms / DAY), 'zi', 'zile')}`
  return formatDay(iso)
}
