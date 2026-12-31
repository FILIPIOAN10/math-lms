import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { FilterSelect } from '@/components/FilterBar'
import { JournalTabs } from '@/components/JournalTabs'
import { LoadingCards } from '@/components/LoadingCards'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { markFeedback, type Feedback, type FeedbackStatus } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { useFeedback, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { roleLabel } from '@/lib/roles'
import { usePageTitle } from '@/lib/usePageTitle'

/** What people wrote with „Spune-ne ce nu merge” (V131), the ones not solved yet first to see. Admin only. */
export function AdminFeedbackPage() {
  usePageTitle('Ce nu merge')
  const [status, setStatus] = useState<FeedbackStatus | ''>('NEW')
  const query = useFeedback(status || undefined)
  const refresh = useRefresh()
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const messages = query.data

  async function mark(feedback: Feedback) {
    setBusy(feedback.id)
    setError(null)
    try {
      await markFeedback(feedback.id, feedback.status === 'NEW' ? 'RESOLVED' : 'NEW')
      await refresh(queryKeys.feedback.all)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Page width="work">
      <PageHeader
        title="Ce nu merge"
        description="Mesajele trimise din aplicație cu „Spune-ne ce nu merge”."
        breadcrumbs={[{ label: 'Acasă', to: '/' }, { label: 'Ce nu merge' }]}
      />
      <JournalTabs current="feedback" />
      <FilterSelect
        label="Arată mesajele"
        value={status}
        onChange={(value) => setStatus(value as FeedbackStatus | '')}
        options={[{ value: 'NEW', label: 'Nerezolvate' }, { value: 'RESOLVED', label: 'Rezolvate' }, { value: '', label: 'Toate' }]}
      />

      {(error || (query.isError && !messages)) && <ErrorState message={error ?? errorMessage(query.error)} />}
      {query.isPending && <LoadingCards />}
      {messages?.length === 0 && (
        <EmptyState symbol="✓" title={status === 'NEW' ? 'Niciun mesaj nerezolvat' : 'Niciun mesaj'} />
      )}
      {messages && messages.length > 0 && (
        <Card>
          <CardContent className="py-2">
            <ul className="divide-y" aria-label="Mesaje, cele mai noi primele">
              {messages.map((m) => (
                <li key={m.id} data-testid="feedback-row" className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-64 space-y-1">
                    <p className="text-sm break-words whitespace-pre-wrap">{m.message}</p>
                    <p className="text-xs break-words text-muted-foreground">
                      {m.author ?? 'cont șters'}{m.role && ` · ${roleLabel(m.role)}`} · {formatDate(m.createdAt)}
                      {m.page && ` · pagina ${m.page}`}
                    </p>
                    {m.userAgent && <p className="text-xs break-words text-muted-foreground">{m.userAgent}</p>}
                  </div>
                  <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void mark(m)}>
                    {m.status === 'NEW' ? 'Rezolvat' : 'Redeschide'}
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </Page>
  )
}
