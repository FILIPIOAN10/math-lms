/** The school year starts on 1 September: in January 2027 the current year is 2026–2027. */
export function schoolYearStart(today: Date): number {
  return today.getMonth() >= 8 ? today.getFullYear() : today.getFullYear() - 1
}

export type PeriodChoice = 'sem1' | 'sem2' | 'all' | 'custom'

/** The days a choice covers (YYYY-MM-DD, both included); `all` = no limits. Semester I: 1 Sep–31 Jan, II: 1 Feb–31 Aug. */
export function periodDays(choice: PeriodChoice, today: Date, custom: { from: string; to: string } = { from: '', to: '' }):
  { from?: string; to?: string } {
  const year = schoolYearStart(today)
  switch (choice) {
    case 'sem1':
      return { from: `${year}-09-01`, to: `${year + 1}-01-31` }
    case 'sem2':
      return { from: `${year + 1}-02-01`, to: `${year + 1}-08-31` }
    case 'all':
      return {}
    case 'custom':
      return { from: custom.from || undefined, to: custom.to || undefined }
  }
}

/** A custom range that ends before it starts cannot be asked for. */
export function periodValid(days: { from?: string; to?: string }): boolean {
  return !days.from || !days.to || days.from <= days.to
}
