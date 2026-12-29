import { AttemptStatusBadge } from '@/components/AttemptStatusBadge'
import { EmptyState } from '@/components/EmptyState'
import { FilterBar, FilterSelect, NoMatches } from '@/components/FilterBar'
import type { QueueFilters } from '@/components/grading/useQueueFilters'
import { ListCard, ListRow } from '@/components/ListCard'
import { LoadingCards } from '@/components/LoadingCards'
import { Button } from '@/components/ui/button'
import type { AdminAttemptSummary, QuizAttemptStatus } from '@/lib/api'
import { EMPTY } from '@/lib/emptyStates'
import { selectClass } from '@/lib/formClasses'
import { formatDate, roCount } from '@/lib/format'
import { scoreLine } from '@/lib/grades'
import { groupByQuiz } from '@/lib/grading'
import { FILTER_FROM } from '@/lib/search'

/** The papers waiting for a grade, or the graded ones: opened one by one, or a whole test question by question. */
export function GradingQueue({ status, onStatus, attempts, filters, loading, failed, onByItem, onOpen, older }: {
  status: QuizAttemptStatus
  onStatus: (status: QuizAttemptStatus) => void
  attempts: AdminAttemptSummary[]
  filters: QueueFilters
  loading: boolean
  /** The papers could not be loaded (the page says so): "nothing to grade" would be wrong. */
  failed: boolean
  onByItem: (group: { quizTitle: string; attemptIds: number[] }) => void
  onOpen: (attemptId: number) => void
  /** „Mai vechi”, while there may be more. */
  older: { loading: boolean; onLoad: () => void } | null
}) {
  const { visible } = filters
  const byItemGroups = groupByQuiz(visible)
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Lucrări</h2>
        <select
          aria-label="Ce lucrări arăți"
          className={selectClass}
          value={status}
          onChange={(e) => onStatus(e.target.value as QuizAttemptStatus)}
        >
          <option value="SUBMITTED">De corectat</option>
          <option value="GRADED">Notate</option>
        </select>
      </div>
      {loading && <LoadingCards />}
      {!loading && attempts.length >= FILTER_FROM && (
        <FilterBar
          label="Caută elev, test sau clasă"
          search={filters.query}
          onSearch={filters.setQuery}
          active={filters.active}
          onClear={filters.clear}
          shown={visible.length}
          total={attempts.length}
        >
          {filters.classNames.length > 1 && (
            <FilterSelect
              label="Clasa"
              value={filters.className}
              onChange={filters.setClassName}
              options={[{ value: '', label: 'Toate clasele' }, ...filters.classNames.map((name) => ({ value: name, label: name }))]}
            />
          )}
        </FilterBar>
      )}
      {!loading && attempts.length > 0 && visible.length === 0 && <NoMatches onClear={filters.clear} />}
      {!loading && status === 'SUBMITTED' && byItemGroups.length > 0 && (
        <section aria-label="Pe întrebare" className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Mai repede și mai unitar: aceeași întrebare la toate lucrările unui test, una după alta.
          </p>
          <ListCard label="Teste cu lucrări de corectat">
            {byItemGroups.map((g) => (
              <ListRow key={g.quizId} data-testid="quiz-group">
                <p className="min-w-0 font-medium">
                  {g.quizTitle}{' '}
                  <span className="font-normal text-muted-foreground">· {roCount(g.attemptIds.length, 'lucrare', 'lucrări')}</span>
                </p>
                <Button size="sm" variant="secondary" onClick={() => onByItem({ quizTitle: g.quizTitle, attemptIds: g.attemptIds })}>
                  Corectează pe întrebare
                </Button>
              </ListRow>
            ))}
          </ListCard>
          <h3 className="pt-3 text-sm font-medium">Sau lucrare cu lucrare</h3>
        </section>
      )}
      {!loading && !failed && attempts.length === 0 && (
        <EmptyState text={status === 'SUBMITTED' ? EMPTY.teacher.nothingToGrade : EMPTY.teacher.nothingGraded} />
      )}
      {visible.length > 0 && (
        <ListCard label="Lucrări">
          {visible.map((a) => (
            <ListRow key={a.attemptId} data-testid="attempt-row" className="flex-nowrap">
              <div className="min-w-0 space-y-1">
                <p className="truncate font-medium">{a.studentName} — {a.quizTitle}</p>
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <AttemptStatusBadge status={a.status} />
                  {a.schoolClassName && <span data-testid="attempt-class">{a.schoolClassName}</span>}
                  <span>{formatDate(a.submittedAt)}</span>
                  {a.score !== null && <span className="text-foreground">{scoreLine(a.score, a.maxScore)}</span>}
                </p>
              </div>
              <Button size="sm" variant={a.status === 'SUBMITTED' ? 'default' : 'outline'} onClick={() => onOpen(a.attemptId)} data-testid="attempt-open">
                {a.status === 'SUBMITTED' ? 'Corectează' : 'Vezi'}
              </Button>
            </ListRow>
          ))}
        </ListCard>
      )}
      {!loading && older && (
        <Button variant="outline" onClick={older.onLoad} disabled={older.loading} data-testid="graded-older">
          {older.loading ? 'Se încarcă...' : 'Mai vechi'}
        </Button>
      )}
    </>
  )
}
