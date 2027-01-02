import { DifferentiatedQuizRow } from '@/components/DifferentiatedQuizRow'
import { EmptyState } from '@/components/EmptyState'
import { FilterBar, FilterSelect, NoMatches } from '@/components/FilterBar'
import { ListCard } from '@/components/ListCard'
import { FolderRow, type FolderRowActions } from '@/components/quiz/FolderRow'
import { QuizRow, type QuizRowActions } from '@/components/quiz/QuizRow'
import type { QuizListView, QuizOrder } from '@/components/quiz/useQuizListView'
import { SelectionBar } from '@/components/SelectionBar'
import { Button } from '@/components/ui/button'
import type { DifferentiatedHomework, QuizListSummary } from '@/lib/api'
import { foldDifferentiatedQuizzes } from '@/lib/differentiation'
import { EMPTY } from '@/lib/emptyStates'
import { roCount } from '@/lib/format'
import { FILTER_FROM } from '@/lib/search'
import { useGrowingList } from '@/lib/useShown'

/** How many rows the list starts with, and how many „Arată încă” adds. */
const ROWS = 30

/** The teacher's tests: the filters, the ticks for deleting several, the rows and the way to the archived classes' tests. */
export function QuizList({ view, loading, failed, differentiated, summaries, sharedIds, actions, folderActions, onDeleteSelected,
  onPublishSelected, onMoveSelected, onTemplatesSelected, templatesProgress }: {
  view: QuizListView
  loading: boolean
  /** The tests or the classes could not be loaded (the page says so): "you have no tests" would be wrong. */
  failed: boolean
  differentiated: DifferentiatedHomework[]
  summaries: Record<number, QuizListSummary>
  sharedIds: ReadonlySet<number>
  actions: QuizRowActions
  folderActions: FolderRowActions
  onDeleteSelected: () => void
  onPublishSelected: () => void
  /** Absent where there are no folders (the server did not answer). */
  onMoveSelected?: () => void
  onTemplatesSelected: () => void
  /** "Se salvează… 10 din 100", null when nothing is being saved. */
  templatesProgress: string | null
}) {
  const { shown, more } = useGrowingList(ROWS)
  // Folded before it is cut, so a differentiated homework is never counted by half.
  const rows = foldDifferentiatedQuizzes(view.visible, differentiated)
  const { openId, folders, filters, order, setOrder, listed, visible, classNames, archivedCount, selection, selected } = view
  return (
    <>
      {loading && <ListCard label="Teste" loading />}
      {!loading && !failed && openId === null && listed.length === 0 && folders.length === 0 && <EmptyState text={EMPTY.teacher.noQuizzes} />}
      {!loading && !failed && openId !== null && !filters.active && visible.length === 0 && folders.length === 0 && (
        <EmptyState text={EMPTY.teacher.emptyFolder} />
      )}
      {(listed.length >= FILTER_FROM || filters.active) && (
        <FilterBar
          label="Caută test sau clasă"
          search={filters.query}
          onSearch={filters.setQuery}
          active={filters.active}
          onClear={filters.clear}
          shown={view.found}
          total={listed.length}
          foldedOn={filters.chosen}
        >
          <FilterSelect
            label="Stare"
            value={filters.status}
            onChange={filters.setStatus}
            options={[{ value: '', label: 'Publicate și ciorne' }, { value: 'PUBLISHED', label: 'Publicate' }, { value: 'DRAFT', label: 'Ciorne' }]}
          />
          <FilterSelect
            label="Teme și lucrări"
            value={filters.use}
            onChange={filters.setUse}
            options={[
              { value: '', label: 'Teme și lucrări: toate' },
              { value: 'HOMEWORK', label: 'Date ca temă' },
              { value: 'NO_HOMEWORK', label: 'Nedate ca temă' },
              { value: 'PAPERS', label: 'Cu lucrări' },
              { value: 'NO_PAPERS', label: 'Fără lucrări' },
              { value: 'TO_CHECK', label: 'Cu răspunsuri de verificat' },
            ]}
          />
          {classNames.length > 0 && (
            <FilterSelect
              label="Clasa"
              value={filters.className}
              onChange={filters.setClassName}
              options={[{ value: '', label: 'Toate clasele' }, ...classNames.map((name) => ({ value: name, label: name }))]}
            />
          )}
          <FilterSelect
            label="Ordine"
            value={order}
            onChange={(value) => setOrder(value as QuizOrder)}
            options={[
              { value: 'NAME', label: 'Ordine: după nume' },
              { value: 'NEWEST', label: 'Ordine: cele mai noi' },
              { value: 'DUE', label: 'Ordine: termenul temei' },
              { value: 'AVERAGE', label: 'Ordine: media cea mai mică' },
            ]}
          />
        </FilterBar>
      )}
      {!loading && folders.length > 0 && (
        <ListCard label="Foldere">
          {folders.map((row) => <FolderRow key={row.folder.id} {...row} onOpen={() => filters.setQuery('')} actions={folderActions} />)}
        </ListCard>
      )}
      {filters.active && visible.length === 0 && folders.length === 0 && <NoMatches onClear={filters.clear} />}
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
          {onMoveSelected && <Button size="sm" variant="outline" onClick={onMoveSelected}>Mută în folder</Button>}
          <Button size="sm" variant="outline" disabled={templatesProgress !== null} onClick={onTemplatesSelected}>
            {templatesProgress ?? 'Salvează ca șabloane'}
          </Button>
        </SelectionBar>
      )}
      {!loading && visible.length > 0 && (
        <ListCard label="Teste">
          {rows.slice(0, shown).map((entry) => {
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
                where={view.whereIs(q)}
                description={view.descriptionOf(q)}
                shared={sharedIds.has(q.id)}
                checked={selection.has(q.id)}
                onToggle={() => selection.toggle(q.id)}
                actions={actions}
              />
            )
          })}
        </ListCard>
      )}
      {/* Only on a press: a list that grew by itself would be as long as before. „Selectează toate” still ticks all. */}
      {!loading && rows.length > shown && (
        <div className="flex justify-center">
          <Button variant="outline" data-testid="more-tests" onClick={() => more(ROWS)}>
            Arată încă (mai sunt {rows.length - shown})
          </Button>
        </div>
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
