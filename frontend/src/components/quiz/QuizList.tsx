import { DifferentiatedQuizRow } from '@/components/DifferentiatedQuizRow'
import { EmptyState } from '@/components/EmptyState'
import { FilterBar, FilterSelect, NoMatches } from '@/components/FilterBar'
import { ListCard } from '@/components/ListCard'
import { QuizRow, type QuizRowActions } from '@/components/quiz/QuizRow'
import type { QuizListView } from '@/components/quiz/useQuizListView'
import { SelectionBar } from '@/components/SelectionBar'
import { Button } from '@/components/ui/button'
import type { DifferentiatedHomework, QuizListSummary } from '@/lib/api'
import { foldDifferentiatedQuizzes } from '@/lib/differentiation'
import { EMPTY } from '@/lib/emptyStates'
import { roCount } from '@/lib/format'
import { FILTER_FROM } from '@/lib/search'

/** The teacher's tests: the filters, the ticks for deleting several, the rows and the way to the archived classes' tests. */
export function QuizList({ view, loading, failed, differentiated, summaries, sharedIds, actions, onDeleteSelected, onPublishSelected,
  onTemplatesSelected, templatesProgress }: {
  view: QuizListView
  loading: boolean
  /** The tests or the classes could not be loaded (the page says so): "you have no tests" would be wrong. */
  failed: boolean
  differentiated: DifferentiatedHomework[]
  summaries: Record<number, QuizListSummary>
  sharedIds: ReadonlySet<number>
  actions: QuizRowActions
  onDeleteSelected: () => void
  onPublishSelected: () => void
  onTemplatesSelected: () => void
  /** "Se salvează… 10 din 100", null when nothing is being saved. */
  templatesProgress: string | null
}) {
  const { filters, listed, visible, classNames, archivedCount, selection, selected } = view
  return (
    <>
      {loading && <ListCard label="Teste" loading />}
      {!loading && !failed && listed.length === 0 && <EmptyState text={EMPTY.teacher.noQuizzes} />}
      {listed.length >= FILTER_FROM && (
        <FilterBar
          label="Caută test sau clasă"
          search={filters.query}
          onSearch={filters.setQuery}
          active={filters.active}
          onClear={filters.clear}
          shown={visible.length}
          total={listed.length}
        >
          <FilterSelect
            label="Stare"
            value={filters.status}
            onChange={filters.setStatus}
            options={[{ value: '', label: 'Toate' }, { value: 'PUBLISHED', label: 'Publicate' }, { value: 'DRAFT', label: 'Ciorne' }]}
          />
          {classNames.length > 0 && (
            <FilterSelect
              label="Clasa"
              value={filters.className}
              onChange={filters.setClassName}
              options={[{ value: '', label: 'Toate clasele' }, ...classNames.map((name) => ({ value: name, label: name }))]}
            />
          )}
        </FilterBar>
      )}
      {listed.length > 0 && visible.length === 0 && <NoMatches onClear={filters.clear} />}
      {visible.length > 0 && (
        <SelectionBar
          visible={visible.map((q) => q.id)}
          selection={selection}
          counted={(n) => roCount(n, 'test selectat', 'teste selectate')}
          onDelete={onDeleteSelected}
        >
          {selected.some((q) => q.status === 'DRAFT') && (
            <Button size="sm" onClick={onPublishSelected}>Publică selectate</Button>
          )}
          <Button size="sm" variant="outline" disabled={templatesProgress !== null} onClick={onTemplatesSelected}>
            {templatesProgress ?? 'Salvează ca șabloane'}
          </Button>
        </SelectionBar>
      )}
      {!loading && visible.length > 0 && (
        <ListCard label="Teste">
          {foldDifferentiatedQuizzes(visible, differentiated).map((entry) => {
            if ('homework' in entry) {
              const ids = entry.quizzes.map((x) => x.id)
              return (
                <DifferentiatedQuizRow
                  key={`homework-${entry.homework.id}`}
                  homework={entry.homework}
                  tests={ids.length}
                  checked={ids.every(selection.has)}
                  onToggle={() => selection.toggle(...ids)}
                />
              )
            }
            const q = entry.quiz
            return (
              <QuizRow
                key={q.id}
                quiz={q}
                summary={summaries[q.id]}
                shared={sharedIds.has(q.id)}
                checked={selection.has(q.id)}
                onToggle={() => selection.toggle(q.id)}
                actions={actions}
              />
            )
          })}
        </ListCard>
      )}
      {!loading && archivedCount > 0 && (
        <p data-testid="archived-tests" className="flex flex-wrap items-center gap-x-2 px-4 text-sm text-muted-foreground">
          {filters.showArchived ? `Lista are și testele claselor din arhivă (${archivedCount}).`
            : `Testele claselor din arhivă (${archivedCount}) nu apar aici.`}
          <Button size="sm" variant="ghost" onClick={() => { filters.setShowArchived(!filters.showArchived); filters.setClassName('') }}>
            {filters.showArchived ? 'Ascunde-le' : 'Arată-le'}
          </Button>
        </p>
      )}
    </>
  )
}
