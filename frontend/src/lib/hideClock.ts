/**
 * "Ascunde ceasul": a timed test without the countdown in sight, for the student it makes anxious. The clock comes back
 * by itself for the last ten minutes. A per-device preference, like the theme: kept in this browser only.
 */
export const HIDE_CLOCK_KEY = 'mathlms-hide-clock'

export function readHideClock(): boolean {
  try {
    return localStorage.getItem(HIDE_CLOCK_KEY) === '1'
  } catch {
    return false
  }
}

export function saveHideClock(hidden: boolean): void {
  try {
    if (hidden) localStorage.setItem(HIDE_CLOCK_KEY, '1')
    else localStorage.removeItem(HIDE_CLOCK_KEY)
  } catch {
    // blocked storage: the choice lasts until the page closes
  }
}
