/** 7.1: small helpers of the live mode pages. */

/** "482913" → "482 913": easier to read off a projector. */
export function formatCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code
}

/** Where the QR code sends a phone: the join page with the code filled in. */
export function joinUrl(origin: string, code: string): string {
  return `${origin}/live?cod=${encodeURIComponent(code)}`
}

/** Whole seconds left until {@code deadline} (epoch ms), never below 0; null when there is no countdown. */
export function secondsLeft(deadline: number | null | undefined, now: number): number | null {
  if (deadline == null) return null
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

/** A colour and a shape per option, so the letters are told apart without colour too. */
export const LIVE_COLORS = [
  { chip: 'bg-red-600 text-white', bar: 'bg-red-500', button: 'bg-red-600 hover:bg-red-700', shape: '▲' },
  { chip: 'bg-blue-600 text-white', bar: 'bg-blue-500', button: 'bg-blue-600 hover:bg-blue-700', shape: '◆' },
  { chip: 'bg-amber-500 text-black', bar: 'bg-amber-400', button: 'bg-amber-500 hover:bg-amber-600 text-black', shape: '●' },
  { chip: 'bg-emerald-600 text-white', bar: 'bg-emerald-500', button: 'bg-emerald-600 hover:bg-emerald-700', shape: '■' },
]

/** The chapter of a „Bilet de ieșire”, out of its title: "Bilet de ieșire · A3 Procente · 31.12.2026". */
export function exitTicketChapter(title: string): string {
  return title.split(' · ').slice(1, -1).join(' · ') || title
}

/** On a „Bilet de ieșire” two right answers out of three are enough to go on. */
export function understood(student: { correct: number }, total: number): boolean {
  return student.correct * 2 > total
}
