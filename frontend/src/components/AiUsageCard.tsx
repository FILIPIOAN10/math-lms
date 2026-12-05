import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { useEffect, useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { Card, CardContent } from '@/components/ui/card'
import { getAiUsage as getAiUsageRequest, type AiUsageRow } from '@/lib/api'

const FEATURE_LABELS: Record<string, string> = {
  GRADING: 'Propuneri de notă',
  BAREM: 'Barem din poze',
  IMPORT: 'Import din poze',
  CHAPTERS: 'Sugestii de capitole',
  MISTAKES: 'Explicații de greșeli',
  'tutor-mistake': '„De ce am greșit?” (tutor)',
  'tutor-hints': 'Indicii AI în editor (tutor)',
}

const number = new Intl.NumberFormat('ro-RO')

/**
 * This month's AI bill for the admin, one line per feature and model: calls and tokens (output includes the thinking,
 * the expensive part). Every billed call counts, also the ones whose answer was then refused. Nothing shows while the
 * month has no calls, and a failed load hides the card: the journal below works without it.
 */
export function AiUsageCard({ getAiUsage = getAiUsageRequest }: { getAiUsage?: typeof getAiUsageRequest }) {
  const [rows, setRows] = useState<AiUsageRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    getAiUsage()
      .then((usage) => { if (!cancelled) { setRows(usage.rows); setFailed(false) } })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [getAiUsage, attempt])

  if (failed) {
    return (
      <Card>
        <CardContent className="py-3">
          <LoadFailed message="Consumul AI nu s-a încărcat." onRetry={() => setAttempt((n) => n + 1)} />
        </CardContent>
      </Card>
    )
  }
  if (!rows || rows.length === 0) return null
  return (
    <Card>
      <CardContent className="space-y-2 py-4">
        <h2 className="text-sm font-medium">Consum AI luna aceasta</h2>
        <DataTable label="Consum AI luna aceasta">
            <thead>
              <tr>
                <Th>Ce</Th>
                <Th>Model</Th>
                <Th numeric>Apeluri</Th>
                <Th numeric>Tokeni intrare</Th>
                <Th numeric>Tokeni ieșire</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Tr key={`${r.feature}-${r.model}`}>
                  <Th scope="row">{FEATURE_LABELS[r.feature] ?? r.feature}</Th>
                  <Td className="text-muted-foreground">{r.model}</Td>
                  <Td numeric>{number.format(r.calls)}</Td>
                  <Td numeric>{number.format(r.inputTokens)}</Td>
                  <Td numeric>{number.format(r.outputTokens)}</Td>
                </Tr>
              ))}
            </tbody>
          </DataTable>
        <p className="text-xs text-muted-foreground">
          Fiecare apel plătit, și cele al căror răspuns a fost respins. Tokenii de ieșire includ „gândirea” modelului și
          costă de câteva ori mai mult decât cei de intrare.
        </p>
      </CardContent>
    </Card>
  )
}
