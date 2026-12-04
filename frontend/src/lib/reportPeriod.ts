/** 7.4: the default period of a meeting report — the school semester that `today` falls in (as the gradebook names them). */
export function currentSemester(today: Date): { from: string; to: string } {
  const year = today.getFullYear()
  const month = today.getMonth() + 1
  if (month >= 9) return { from: `${year}-09-01`, to: `${year + 1}-01-31` }
  if (month === 1) return { from: `${year - 1}-09-01`, to: `${year}-01-31` }
  return { from: `${year}-02-01`, to: `${year}-08-31` }
}
