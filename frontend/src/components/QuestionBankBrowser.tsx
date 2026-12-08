import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MathContent } from '@/components/MathContent'
import { EmptyState } from '@/components/EmptyState'
import {
  listEnChapters as listEnChaptersRequest,
  searchQuestionBank as searchRequest,
  setItemDifficulty as setDifficultyRequest,
  type BankDifficulty,
  type BankFilter,
  type BankItem,
  type BankPage,
  type EnChapterSummary,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { DIFFICULTY_LABELS, TYPE_LABELS, successLine } from '@/lib/questionBank'
import { cn } from '@/lib/utils'
import { LoadingRows } from '@/components/LoadingCards'

interface Props {
  selected: number[]
  onSelectedChange: (ids: number[]) => void
  /** Injected in tests. */
  searchQuestionBank?: typeof searchRequest
  listEnChapters?: typeof listEnChaptersRequest
  setItemDifficulty?: typeof setDifficultyRequest
  /** Changed by the page after it deleted questions: the list is fetched again. */
  reloadKey?: number
  /** Each page of questions as it arrives (the page names a refused delete by its test). */
  onItems?: (items: BankItem[]) => void
}

const TONES: Record<BankDifficulty, string> = {
  NEW: 'bg-muted text-muted-foreground',
  EASY: 'bg-success/10 text-success',
  MEDIUM: 'bg-warning/10 text-warning-foreground',
  HARD: 'bg-destructive/10 text-destructive',
}

/**
 * 4.2: the teacher's questions with the filters (text, EN chapter, kind, difficulty, success rate, never answered),
 * each with its rate and difficulty (which the teacher can overrule); ticked ones go to `selected`. Used by the
 * "Banca de întrebări" page and the "Adaugă din bancă" dialog of the test editor.
 */
export function QuestionBankBrowser({ selected, onSelectedChange, searchQuestionBank = searchRequest,
  listEnChapters = listEnChaptersRequest, setItemDifficulty = setDifficultyRequest, reloadKey = 0, onItems }: Props) {
  const [filter, setFilter] = useState<BankFilter>({ q: '', type: '', difficulty: '', maxSuccess: null, unused: false, page: 0 })
  const [page, setPage] = useState<BankPage | null>(null)
  const [chapters, setChapters] = useState<EnChapterSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const onItemsRef = useRef(onItems)
  useEffect(() => {
    onItemsRef.current = onItems
  })

  useEffect(() => {
    listEnChapters().then(setChapters).catch(() => undefined) // the filter is extra: the list works without it
  }, [listEnChapters])

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      searchQuestionBank(filter)
        .then((p) => {
          if (cancelled) return
          setPage(p)
          onItemsRef.current?.(p.items)
          setError(null)
        })
        .catch((e) => !cancelled && setError(errorMessage(e)))
    }, filter.q ? 300 : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [filter, searchQuestionBank, reloadKey])

  const change = (patch: Partial<BankFilter>) => setFilter((f) => ({ ...f, ...patch, page: patch.page ?? 0 }))
  const toggle = (id: number) =>
    onSelectedChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])

  async function overrule(item: BankItem, value: string) {
    const difficulty = value === '' ? null : (value as Exclude<BankDifficulty, 'NEW'>)
    try {
      await setItemDifficulty(item.itemId, difficulty)
      setFilter((f) => ({ ...f })) // fetch again: the computed one comes back when cleared
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const pages = page ? Math.max(1, Math.ceil(page.total / page.pageSize)) : 1
  const onPage = page?.items.map((i) => i.itemId) ?? []
  const allTicked = onPage.length > 0 && onPage.every((id) => selected.includes(id))

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1 sm:col-span-2 lg:col-span-3">
          <Label htmlFor="bank-q">Caută în enunț</Label>
          <Input id="bank-q" type="search" placeholder="ex. ecuație, arie, fracție" value={filter.q}
            onChange={(e) => change({ q: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bank-chapter">Capitol EN</Label>
          <select id="bank-chapter" className={selectClass} value={filter.enChapter ?? ''}
            onChange={(e) => change({ enChapter: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Toate</option>
            {chapters.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bank-type">Tip</Label>
          <select id="bank-type" className={selectClass} value={filter.type}
            onChange={(e) => change({ type: e.target.value as BankFilter['type'] })}>
            <option value="">Toate</option>
            {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bank-difficulty">Dificultate</Label>
          <select id="bank-difficulty" className={selectClass} value={filter.difficulty}
            onChange={(e) => change({ difficulty: e.target.value as BankFilter['difficulty'] })}>
            <option value="">Toate</option>
            {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bank-success">Rata de reușită</Label>
          <select id="bank-success" className={selectClass} value={filter.maxSuccess ?? ''}
            onChange={(e) => change({ maxSuccess: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Oricare</option>
            <option value="40">sub 40%</option>
            <option value="60">sub 60%</option>
            <option value="75">sub 75%</option>
          </select>
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" className="size-4" checked={filter.unused}
            onChange={(e) => change({ unused: e.target.checked })} />
          Doar nefolosite încă
        </label>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {page === null && !error && <LoadingRows rows={3} label="Se încarcă…" />}
      {page && page.items.length === 0 && (
        <EmptyState inline title="Nicio întrebare găsită" body="Schimbă filtrele sau caută alt cuvânt." />
      )}
      {page && page.items.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-primary" checked={allTicked}
                onChange={() => onSelectedChange(allTicked
                  ? selected.filter((id) => !onPage.includes(id))
                  : [...selected, ...onPage.filter((id) => !selected.includes(id))])} />
              Selectează toate
            </label>
            <p className="text-muted-foreground" aria-live="polite">
              {page.total === 1 ? '1 întrebare' : `${page.total} întrebări`}
              {selected.length > 0 && ` · ${selected.length} bifate`}
            </p>
          </div>
          <ul className="space-y-2" data-testid="bank-items">
            {page.items.map((item) => (
              <li key={item.itemId} className={cn('flex gap-3 rounded-lg border p-3', selected.includes(item.itemId) && 'border-primary bg-primary/5')}>
                <input type="checkbox" className="mt-1 size-4 shrink-0" checked={selected.includes(item.itemId)}
                  onChange={() => toggle(item.itemId)} aria-label={`Bifează întrebarea din „${item.quizTitle}”`} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="line-clamp-3 text-sm"><MathContent>{item.statement}</MathContent></div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className={cn('rounded px-1.5 py-0.5 font-medium', TONES[item.difficulty])}>
                      {DIFFICULTY_LABELS[item.difficulty]}{item.difficultyOverridden && ' (aleasă de tine)'}
                    </span>
                    <span>{TYPE_LABELS[item.type]} · {item.points}p</span>
                    <span>{successLine(item.successPercent, item.answers)}</span>
                    {item.enChapterCode && <span title={item.enChapterTitle ?? undefined}>{item.enChapterCode}</span>}
                    <span>din „{item.quizTitle}”{item.template && ' (șablon)'}</span>
                    <label className="ml-auto flex items-center gap-1">
                      <span className="sr-only">Dificultatea întrebării din „{item.quizTitle}”</span>
                      <select className="rounded border bg-background px-1 py-0.5" value={item.difficultyOverridden ? item.difficulty : ''}
                        onChange={(e) => void overrule(item, e.target.value)}>
                        <option value="">după răspunsuri</option>
                        <option value="EASY">ușoară</option>
                        <option value="MEDIUM">medie</option>
                        <option value="HARD">grea</option>
                      </select>
                    </label>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="flex items-center justify-between text-sm">
              <Button variant="outline" size="sm" disabled={page.page === 0} onClick={() => change({ page: page.page - 1 })}>Înapoi</Button>
              <span>Pagina {page.page + 1} din {pages}</span>
              <Button variant="outline" size="sm" disabled={page.page + 1 >= pages} onClick={() => change({ page: page.page + 1 })}>Înainte</Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
