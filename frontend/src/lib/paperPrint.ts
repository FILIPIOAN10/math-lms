/** 7.3: the print page's options and the QR code's address, shared by the dialog, the print page and the scan page. */
export type AnswerSpace = 's' | 'm' | 'l'

/** Height of the squared space under an open question, by the dialog's „mic / mediu / mare”. */
export const SPACE_MM: Record<string, number> = { s: 40, m: 70, l: 110 }

/** The print page's address: the options travel in the query, the printing (seed, token) on the server. */
export function printPageUrl(printId: number, options: { space: AnswerSpace; qr: boolean; school: string; date: string; barem?: boolean }) {
  const query = new URLSearchParams({ spatiu: options.space, qr: options.qr ? '1' : '0' })
  if (options.school.trim()) query.set('scoala', options.school.trim())
  if (options.date) query.set('data', options.date)
  if (options.barem) query.set('barem', '1')
  return `/admin/tipar/${printId}?${query.toString()}`
}

/** The URL in a sheet's QR code: opens the student's paper attempt at this variant. */
export function paperUrl(origin: string, token: string, letter: string) {
  return `${origin}/p/${token}/${letter}`
}

/** The section heading to show above each question: only where the section changes. */
export function sectionHeadings(items: { section: string | null }[]): (string | null)[] {
  return items.map((item, i) => (item.section && item.section !== (items[i - 1]?.section ?? null) ? item.section : null))
}
