import { Page } from '@/components/Page'
import { LoadFailed } from '@/components/LoadFailed'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/PageHeader'
import { JournalTabs } from '@/components/JournalTabs'
import { AiUsageCard } from '@/components/AiUsageCard'
import { type AuditCategory, type AuditEntry, type AuditQuery } from '@/lib/api'
import { AUDIT_CATEGORIES, auditActionLabel, auditActor, auditSubject, linksToStudent } from '@/lib/audit'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { LoadingCards } from '@/components/LoadingCards'
import { selectClass } from '@/lib/formClasses'
import { useActiveUsers, useAuditLog } from '@/lib/queries'

const PAGE_SIZE = 50

/** The filters live in the address, so "Istoric" on a student's page opens this page already filtered. */
function queryOf(params: URLSearchParams): AuditQuery {
  const category = params.get('category') as AuditCategory | null
  const student = Number(params.get('student'))
  return {
    category: category && AUDIT_CATEGORIES.some((c) => c.value === category) ? category : undefined,
    studentId: Number.isInteger(student) && student > 0 ? student : undefined,
    from: params.get('from') || undefined,
    to: params.get('to') || undefined,
  }
}

function AuditRow({ entry }: { entry: AuditEntry }) {
  const subject = auditSubject(entry)
  const isAccount = entry.action === 'ACCOUNT_APPROVED' || entry.action === 'ACCOUNT_REJECTED'
  return (
    <li className="space-y-0.5 py-3" data-testid="audit-row">
      <p className="text-sm">
        <span className="font-medium">{auditActionLabel(entry.action)}</span>
        {subject && <span> · {subject}</span>}
      </p>
      {entry.details && <p className="text-sm">{entry.details}</p>}
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span>{formatDate(entry.occurredAt)}</span>
        <span>de {auditActor(entry)}</span>
        {entry.studentName && (
          <span>
            {isAccount ? 'cont: ' : 'elev: '}
            {linksToStudent(entry) ? (
              <Link to={`/admin/students/${entry.studentId}`} className="text-foreground hover:underline">
                {entry.studentName}
              </Link>
            ) : (
              <span className="text-foreground">{entry.studentName}</span>
            )}
          </span>
        )}
        {entry.relatedName && (
          <span>
            părinte: <span className="text-foreground">{entry.relatedName}</span>
          </span>
        )}
        {entry.category === 'GRADING' && entry.entityId !== null && (
          <Link to={`/admin/grading?attempt=${entry.entityId}`} className="text-primary hover:underline">
            Vezi lucrarea
          </Link>
        )}
      </p>
    </li>
  )
}

/**
 * F1: who changed what, and when - grades, tests, homework, content, accounts. Answers a parent's "who changed my
 * child's grade?" with a row written in the same transaction as the change. Newest first, 50 at a time.
 */
export function AdminAuditPage() {
  const [params, setParams] = useSearchParams()
  const query = queryOf(params)
  // One cache entry per set of filters: after a filter change the old list is never shown as the new one.
  const log = useAuditLog(query, PAGE_SIZE)
  // A failed first read is the page's error; a failed „Mai vechi” keeps the rows already shown and says so below them.
  const error = log.isError && !log.data ? errorMessage(log.error) : null
  const entries = log.data ? log.data.pages.flatMap((page) => page.entries) : null
  const moreError = log.isFetchNextPageError ? errorMessage(log.error) : null
  // Only the filter's list: without it the page still works, just without the student picker.
  const students = useActiveUsers('STUDENT').data ?? null

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const loadMore = () => void log.fetchNextPage()

  const filtered = query.category || query.studentId || query.from || query.to
  const studentKnown = !query.studentId || students?.some((s) => s.id === query.studentId)

  return (
    <Page width="work">
      <PageHeader
        title="Jurnal"
        description="Cine a schimbat ce și când: note, teste, teme, conținut și conturi. Nimic de aici nu se poate modifica."
        breadcrumbs={[{ label: 'Acasă', to: '/' }, { label: 'Jurnal' }]}
      />

      <JournalTabs current="journal" />

      <AiUsageCard />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 py-4">
          <div className="space-y-1">
            <Label htmlFor="audit-category">Ce</Label>
            <select
              id="audit-category"
              className={selectClass}
              value={query.category ?? ''}
              onChange={(e) => setFilter('category', e.target.value)}
            >
              <option value="">Tot</option>
              {AUDIT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          {students && (
            <div className="space-y-1">
              <Label htmlFor="audit-student">Elev</Label>
              <select
                id="audit-student"
                className={selectClass}
                value={query.studentId ?? ''}
                onChange={(e) => setFilter('student', e.target.value)}
              >
                <option value="">Toți elevii</option>
                {!studentKnown && <option value={query.studentId}>Elevul #{query.studentId}</option>}
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName}</option>
                ))}
              </select>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="audit-from">De la</Label>
            <Input id="audit-from" type="date" className="w-auto" value={query.from ?? ''}
                   onChange={(e) => setFilter('from', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="audit-to">Până la</Label>
            <Input id="audit-to" type="date" className="w-auto" value={query.to ?? ''}
                   onChange={(e) => setFilter('to', e.target.value)} />
          </div>
          {filtered && (
            <Button variant="ghost" size="sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              Șterge filtrele
            </Button>
          )}
        </CardContent>
      </Card>

      {error && <ErrorState message={error} />}
      {!entries && !error && <LoadingCards />}

      {entries && entries.length === 0 && (
        <Card>
          <CardContent className="py-4 text-sm text-muted-foreground">
            {filtered ? 'Nimic în jurnal pentru filtrele alese.' : 'Jurnalul e gol: nicio modificare încă.'}
          </CardContent>
        </Card>
      )}

      {entries && entries.length > 0 && (
        <Card>
          <CardContent className="py-2">
            <ul className="divide-y" aria-label="Modificări, cele mai noi primele">
              {entries.map((entry) => (
                <AuditRow key={entry.id} entry={entry} />
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {moreError && entries && <LoadFailed message={moreError} onRetry={loadMore} />}
      {log.hasNextPage && entries && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={loadMore} disabled={log.isFetchingNextPage}>
            {log.isFetchingNextPage ? 'Se încarcă...' : 'Mai vechi'}
          </Button>
        </div>
      )}
    </Page>
  )
}
