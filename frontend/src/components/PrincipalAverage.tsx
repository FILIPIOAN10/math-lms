import { formatPercent } from '@/lib/school'

/** An average on the principal's pages; with too few students in it, words in its place (see AVERAGE_NOTE). */
export function PrincipalAverage({ average, hidden }: { average: number | null; hidden: boolean }) {
  return hidden
    ? <span className="text-sm font-normal text-muted-foreground">prea puține lucrări</span>
    : <>{formatPercent(average)}</>
}
