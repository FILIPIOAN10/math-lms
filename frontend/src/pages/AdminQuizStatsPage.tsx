import { Page } from '@/components/Page'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { QuizStudentsPanel } from '@/components/QuizStudentsPanel'
import { ErrorState } from '@/components/ErrorState'
import { MathContent } from '@/components/MathContent'
import { SectionHeadingView } from '@/components/SectionHeadingView'
import { numberItems } from '@/lib/sections'
import {
  correctAnswerKey, correctAnswerNumber, getAiImportSettings, getTutorSettings, type NumberStat, type OptionStat, type QuizItemStat,
} from '@/lib/api'
import { isNumber, itemTypeLabel } from '@/lib/numericAnswer'
import { errorMessage } from '@/lib/errors'
import { PageHeader } from '@/components/PageHeader'
import { LoadingCards } from '@/components/LoadingCards'
import { MistakeEditor } from '@/components/MistakeEditor'
import { MisconceptionTagSelect } from '@/components/misconceptions/MisconceptionTag'
import { Bar, HardestBadge } from '@/components/stats/Bar'
import { LostPointsCard } from '@/components/stats/LostPointsCard'
import { ProblemStats } from '@/components/stats/ProblemStats'
import { useMisconceptionTagging, type MisconceptionTagging } from '@/lib/useMisconceptionTagging'
import { useConfirm } from '@/components/useConfirm'
import { commonMistakes, hardest as findHardest, lostPoints } from '@/lib/quizStats'
import { guessedRightLine, optionConfidenceLine } from '@/lib/confidence'
import { roCount } from '@/lib/format'
import { formatGrade, formatPoints, GRADE_FILL, GRADE_TEXT, gradeBand, romanianGrade, type GradeBand } from '@/lib/grades'
import { cn } from '@/lib/utils'
import { useQuizStats } from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'

/** The colour of each grade group the server sends: under 5, 5 – 6,99, 7 – 8,99, 9 – 10. */
const BUCKET_BANDS: GradeBand[] = ['low', 'mid', 'high', 'high']

/** Where a question's card starts: the warning at the top links there, focus lands on its title. */
const itemTitleId = (itemId: number) => `stats-item-${itemId}`

/** Scrolls to a question and puts focus on its title, so keyboard and screen-reader users land there too. */
function goToItem(itemId: number) {
  const title = document.getElementById(itemTitleId(itemId))
  if (!title) return
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  title.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  title.focus({ preventScroll: true })
}

/** How sure the students who chose an option said they were (V117, tests with no timer); nothing when none said. */
function OptionConfidenceNote({ option }: { option: OptionStat }) {
  const line = optionConfidenceLine(option)
  return line && <p className="text-xs text-muted-foreground" data-testid="stats-option-confidence">{line}</p>
}

/**
 * What each option of a grilă drew, so the teacher sees which mistake the class made, not just how many went wrong.
 * On a suspect question the option the strongest students chose carries the fix as the main button; the other
 * "Asta e varianta corectă" buttons wait behind the question's "Schimbă răspunsul corect" (`keyOpen`), so a page of
 * numbers is not a page of buttons. A wrong option nobody chose has no mistake to explain.
 */
function OptionCounts({ item, graded, aiOn, tutorOn, keyOpen, tagging, onMakeCorrect, onMistakeSaved }: {
  item: QuizItemStat
  /** The catalogue of typical mistakes and this test's tags; null = not loaded (no selects). */
  tagging: MisconceptionTagging | null
  graded: number
  aiOn: boolean
  tutorOn: boolean
  keyOpen: boolean
  onMakeCorrect: (option: OptionStat) => void
  onMistakeSaved: () => void
}) {
  const blank = Math.max(0, graded - item.options.reduce((sum, o) => sum + o.chosen, 0))
  return (
    <ul className="space-y-2" data-testid="stats-options">
      {item.options.map((option) => (
        <li key={option.id} className="space-y-1 text-sm" data-testid="stats-option">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="min-w-0">
              {option.letter}) <MathContent inline>{option.text}</MathContent>
              {option.correct && (
                <span className="ml-1 font-semibold text-success-foreground">
                  <span aria-hidden="true">✓</span>
                  <span className="sr-only"> (răspunsul marcat corect)</span>
                </span>
              )}
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{roCount(option.chosen, 'elev', 'elevi')}</span>
          </div>
          <Bar fraction={graded === 0 ? 0 : option.chosen / graded} fill={GRADE_FILL[option.correct ? 'high' : 'low']} />
          <OptionConfidenceNote option={option} />
          {!option.correct && (option.chosen > 0 || option.mistake || keyOpen || item.suspect?.letter === option.letter) && (
            <div className="flex flex-wrap items-start gap-1">
              {(option.chosen > 0 || option.mistake) && (
                <MistakeEditor option={option} aiOn={aiOn} tutorOn={tutorOn} onSaved={onMistakeSaved} />
              )}
              {tagging && (option.chosen > 0 || option.mistake) && <MisconceptionTagSelect option={option} tagging={tagging} />}
              {item.suspect?.letter === option.letter ? (
                <Button type="button" size="xs" data-testid="stats-suggested-fix" onClick={() => onMakeCorrect(option)}>
                  Asta e varianta corectă
                </Button>
              ) : keyOpen && (
                <Button type="button" size="xs" variant="ghost" onClick={() => onMakeCorrect(option)}>
                  Asta e varianta corectă
                </Button>
              )}
            </div>
          )}
        </li>
      ))}
      {blank > 0 && (
        <li className="text-sm text-muted-foreground" data-testid="stats-blank">Fără răspuns: {roCount(blank, 'elev', 'elevi')}</li>
      )}
    </ul>
  )
}

/**
 * The numbers typed for a numeric question, the same value counted once however it was written. "Asta e răspunsul
 * corect" waits behind the question's "Schimbă răspunsul corect" (`keyOpen`).
 */
function NumberCounts({ item, graded, keyOpen, onMakeCorrect }: {
  item: QuizItemStat
  graded: number
  keyOpen: boolean
  onMakeCorrect: (number: NumberStat) => void
}) {
  const blank = Math.max(0, graded - item.numbers.reduce((sum, n) => sum + n.chosen, 0))
  return (
    <div className="space-y-2" data-testid="stats-numbers">
      <p className="text-sm">Răspuns corect: <span className="font-medium">{item.numericAnswer}</span></p>
      <ul className="space-y-2">
        {item.numbers.map((number) => (
          <li key={number.value} className="space-y-1 text-sm" data-testid="stats-number">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0">
                {number.value}
                {number.correct && (
                  <span className="ml-1 font-semibold text-success-foreground">
                    <span aria-hidden="true">✓</span>
                    <span className="sr-only"> (răspunsul marcat corect)</span>
                  </span>
                )}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{roCount(number.chosen, 'elev', 'elevi')}</span>
            </div>
            <Bar fraction={graded === 0 ? 0 : number.chosen / graded} fill={GRADE_FILL[number.correct ? 'high' : 'low']} />
            {keyOpen && !number.correct && isNumber(number.value) && (
              <Button type="button" size="xs" variant="ghost" onClick={() => onMakeCorrect(number)}>
                Asta e răspunsul corect
              </Button>
            )}
          </li>
        ))}
        {blank > 0 && <li className="text-sm text-muted-foreground">Altceva sau fără răspuns: {roCount(blank, 'elev', 'elevi')}</li>}
      </ul>
    </div>
  )
}

/** The two ways to read a test: who should work on what (the default), and how each question went. */
type StatsTab = 'elevi' | 'intrebari'

/**
 * Teacher analytics for one quiz: the average and the distribution on top, then two tabs - „Pe elevi” (each student
 * with what to work on, the default) and „Pe întrebări” (options, common mistakes, the answer key, and at a problem how
 * each requirement went). The tab is in the URL (`?vezi=intrebari`), so a link or a reload keeps it.
 */
export function AdminQuizStatsPage() {
  const { quizId } = useParams<{ quizId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: StatsTab = searchParams.get('vezi') === 'intrebari' ? 'intrebari' : 'elevi'
  const setTab = (next: StatsTab) =>
    setSearchParams((params) => {
      if (next === 'intrebari') params.set('vezi', 'intrebari')
      else params.delete('vezi')
      return params
    }, { replace: true })
  // A question the warning at the top points to while „Pe elevi” is open: reached once its tab is on screen.
  const pendingItem = useRef<number | null>(null)
  useEffect(() => {
    if (tab !== 'intrebari' || pendingItem.current === null) return
    goToItem(pendingItem.current)
    pendingItem.current = null
  }, [tab])
  const openItem = (itemId: number) => {
    if (tab === 'intrebari') {
      goToItem(itemId)
      return
    }
    pendingItem.current = itemId
    setTab('intrebari')
  }
  // `&intrebare=ID` (a question students flagged): it is reached once the numbers are here, its answers ready to change.
  const wanted = Number(searchParams.get('intrebare')) || null
  // Shown at once on the way back to it, then refreshed (lib/queries); after a change, refetch.
  const statsQ = useQuizStats(Number(quizId))
  const stats = statsQ.data
  const stale = statsQ.error !== null && stats !== undefined
  const tagging = useMisconceptionTagging(Number(quizId))
  // an action's own failure (changing the correct answer) wins over a load failure
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (statsQ.error !== null && !stats ? errorMessage(statsQ.error) : null)
  const [notice, setNotice] = useState<string | null>(null)
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [aiOn, setAiOn] = useState(false) // "Propune cu AI" only where the server has the AI switched on
  const [tutorOn, setTutorOn] = useState(false) // "Propune din lecții" only where the tutor service is on
  // The questions whose "Asta e varianta corectă" buttons the teacher opened.
  const [keyOpen, setKeyOpen] = useState<ReadonlySet<number>>(new Set(wanted === null ? [] : [wanted]))
  const toggleKey = (itemId: number) =>
    setKeyOpen((open) => {
      const next = new Set(open)
      if (next.has(itemId)) next.delete(itemId)
      else next.add(itemId)
      return next
    })

  const loaded = stats !== undefined
  useEffect(() => {
    if (loaded && wanted !== null) goToItem(wanted)
  }, [loaded, wanted])

  useEffect(() => {
    getAiImportSettings()
      .then((s) => setAiOn(s.enabled))
      .catch(() => undefined) // the button just stays hidden
    getTutorSettings()
      .then((s) => setTutorOn(s.enabled))
      .catch(() => undefined)
  }, [])

  /** A taken question keeps its answer everywhere else: this is the one place that changes it, and it says what follows. */
  async function makeCorrect(label: string, newAnswer: string, correct: () => Promise<{ changedGrades: number }>) {
    const yes = await confirm({
      title: `Schimbi răspunsul corect la întrebarea ${label}?`,
      body: `${newAnswer} devine răspunsul corect și toate lucrările se notează din nou. Elevii cărora li se schimbă nota o văd ca notă nouă.`,
      confirmLabel: 'Schimbă și recalculează',
    })
    if (!yes) return
    setError(null)
    setNotice(null)
    try {
      const { changedGrades } = await correct()
      await statsQ.refetch()
      setNotice(`✓ Răspunsul corect e acum ${newAnswer}. ${changedGrades === 0
        ? 'Nicio notă nu s-a schimbat.' : `S-au schimbat ${roCount(changedGrades, 'notă', 'note')}.`}`)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const maxBucket = stats ? Math.max(1, ...stats.distribution.map((b) => b.count)) : 1
  const hardest = stats ? findHardest(stats.items) : null
  const averageGrade = stats?.averageScore != null ? romanianGrade(stats.averageScore, stats.maxScore) : null
  const numbered = stats ? numberItems(stats.items) : []
  const hardestShown = hardest && stats && stats.gradedAttempts > 0 ? numbered.find(({ item }) => item.itemId === hardest.itemId) ?? null : null
  const suspects = numbered.filter(({ item }) => item.suspect !== null)
  const common = stats ? commonMistakes(numbered, stats.gradedAttempts) : []
  const lost = stats ? lostPoints(numbered, stats.gradedAttempts) : []

  return (
    <>
      {confirmDialog}
      <Page width="work">
        <PageHeader
          title={stats?.title ?? 'Statistici'}
          description={stats ? 'Din lucrările notate: fiecare elev o dată, cu cea mai mare notă.' : undefined}
          documentTitle={stats ? `Statistici · ${stats.title}` : 'Statistici'}
          breadcrumbs={[
            { label: 'Teste', to: '/admin/quizzes' },
            ...(stats ? [{ label: stats.title, to: `/admin/quizzes/${quizId}` }] : []),
            { label: 'Statistici' },
          ]}
        />

        {error && <ErrorState message={error} />}
        {stale && <StaleNote onRetry={() => void statsQ.refetch()} />}
        {!stats && !error && <LoadingCards />}
        {notice && <p role="status" data-testid="stats-notice" className="text-sm text-success-foreground">{notice}</p>}

        {stats && (
          <>
            {suspects.length > 0 && (
              <p role="status" data-testid="stats-suspects"
                 className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
                {suspects.length === 1 ? 'De verificat ' : 'De verificat întrebările '}
                {suspects.map((s, i) => (
                  <Fragment key={s.item.itemId}>
                    {i > 0 && ', '}
                    <button
                      type="button"
                      className="font-medium underline underline-offset-2 hover:no-underline"
                      onClick={() => openItem(s.item.itemId)}
                    >
                      {suspects.length === 1 ? `întrebarea ${s.label}` : s.label}
                    </button>
                  </Fragment>
                ))}
                : elevii cei mai buni au ales altă variantă decât cea marcată corectă.
              </p>
            )}

            {hardestShown && (
              <div data-testid="stats-conclusion" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warm-soft px-4 py-3">
                <p>
                  <span className="font-heading text-lg font-semibold">Întrebarea {hardestShown.label} a fost cea mai grea.</span>
                  {hardestShown.item.correctRate !== null && (
                    <span className="block text-sm">{Math.round(hardestShown.item.correctRate * 100)}% dintre elevi au răspuns corect.</span>
                  )}
                </p>
                <Button size="sm" variant="outline" onClick={() => openItem(hardestShown.item.itemId)}>Vezi întrebarea</Button>
              </div>
            )}

            {stats.gradedAttempts === 0 ? (
              <p className="text-sm text-muted-foreground" data-testid="stats-empty">
                Niciun elev nu a fost notat încă la acest test. Statisticile apar după prima notă finală.
              </p>
            ) : (
              <Card>
                <CardContent className="flex flex-wrap gap-8 py-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Elevi cu notă</p>
                    <p className="text-2xl font-semibold" data-testid="stats-graded">{stats.gradedAttempts}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Media</p>
                    {averageGrade !== null && (
                      <p className={cn('text-2xl font-semibold', GRADE_TEXT[gradeBand(averageGrade)])} data-testid="stats-average">
                        nota {formatGrade(averageGrade)}
                      </p>
                    )}
                    <p className="text-sm text-muted-foreground" data-testid="stats-average-points">
                      {stats.averageScore !== null && formatPoints(stats.averageScore)} / {stats.maxScore} p
                      {stats.averagePercent !== null && ` · ${stats.averagePercent}%`}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardContent className="space-y-3 py-4">
                <h2 className="font-medium">Distribuția notelor</h2>
                {stats.distribution.map((bucket, i) => (
                  <div key={bucket.label} className="grid grid-cols-[5rem_1fr_2rem] items-center gap-3 text-sm">
                    <span className="text-muted-foreground">{bucket.label}</span>
                    <Bar fraction={bucket.count / maxBucket} fill={GRADE_FILL[BUCKET_BANDS[i]]} />
                    <span className="text-right">{bucket.count}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Tabs value={tab} onValueChange={(value) => setTab(value as StatsTab)}>
              <TabsList aria-label="Cum citești testul">
                <TabsTrigger value="elevi">Pe elevi</TabsTrigger>
                <TabsTrigger value="intrebari">Pe întrebări</TabsTrigger>
              </TabsList>
              <TabsContent value="elevi">
                <QuizStudentsPanel quizId={stats.quizId} />
              </TabsContent>
              <TabsContent value="intrebari" className="space-y-4">
                {common.length > 0 && (
                  <Card>
                    <CardContent className="space-y-2 py-4" data-testid="stats-common">
                      <h2 className="font-medium">Greșeli frecvente</h2>
                      <ul className="space-y-1 text-sm">
                        {common.map(({ label, option }) => (
                          <li key={option.id}>
                            <span className="font-medium">Întrebarea {label}, varianta {option.letter}):</span>{' '}
                            {roCount(option.chosen, 'elev', 'elevi')}
                            {option.mistake
                              ? <> · <MathContent inline>{option.mistake}</MathContent></>
                              : <span className="text-muted-foreground"> · fără explicație încă</span>}
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                )}

                <LostPointsCard lost={lost} graded={stats.gradedAttempts} onOpen={goToItem} />

                <section className="space-y-2">
                  <h2 className="sr-only">Pe întrebări</h2>
                  {numbered.map(({ item, label, heading }) => (
                    <Fragment key={item.itemId}>
                    {heading && <SectionHeadingView heading={heading} />}
                    <Card>
                      <CardContent className="space-y-2 py-3" data-testid="stats-item">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span id={itemTitleId(item.itemId)} tabIndex={-1} className="scroll-mt-32 font-medium outline-none">
                            Întrebarea {label} · {itemTypeLabel(item.type)} · {item.points} p
                          </span>
                          {hardest?.itemId === item.itemId && hardest.partId === null && <HardestBadge />}
                        </div>
                        <MathContent className="text-sm">{item.statement}</MathContent>
                        {item.suspect && (
                          <p data-testid="stats-suspect" className="rounded-lg border border-warning/40 bg-warning-soft p-2 text-sm">
                            Verifică răspunsul marcat: {item.suspect.chosen} din {item.suspect.strong} elevi buni au ales{' '}
                            varianta {item.suspect.letter}). Dacă ei au dreptate, apasă „Asta e varianta corectă” la {item.suspect.letter}).
                          </p>
                        )}
                        {item.guessedRight && (
                          <p data-testid="stats-guessed-right" className="rounded-lg border border-info/40 bg-info-soft p-2 text-sm">
                            {guessedRightLine(item.guessedRight)}
                          </p>
                        )}
                        {item.correctRate !== null && (
                          <div className="grid grid-cols-[1fr_3rem] items-center gap-3 text-sm">
                            <Bar fraction={item.correctRate} />
                            <span className="text-right">{Math.round(item.correctRate * 100)}%</span>
                          </div>
                        )}
                        {item.options.length > 0 && stats.gradedAttempts > 0 && (
                          <OptionCounts
                            item={item}
                            graded={stats.gradedAttempts}
                            aiOn={aiOn}
                            tutorOn={tutorOn}
                            keyOpen={keyOpen.has(item.itemId)}
                            tagging={tagging}
                            onMakeCorrect={(option) => void makeCorrect(label, `${option.letter})`, () => correctAnswerKey(item.itemId, option.id))}
                            onMistakeSaved={() => void statsQ.refetch()}
                          />
                        )}
                        {item.type === 'NUMERIC' && stats.gradedAttempts > 0 && (
                          <NumberCounts
                            item={item}
                            graded={stats.gradedAttempts}
                            keyOpen={keyOpen.has(item.itemId)}
                            onMakeCorrect={(number) => void makeCorrect(label, number.value, () => correctAnswerNumber(item.itemId, number.value))}
                          />
                        )}
                        {item.parts.length > 0 && (
                          <ProblemStats
                            parts={item.parts}
                            graded={stats.gradedAttempts}
                            hardestPartId={hardest?.itemId === item.itemId ? hardest.partId : null}
                          />
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {item.averagePoints !== null && (
                            <p className="text-xs text-muted-foreground">
                              {item.correctRate !== null ? 'răspuns corect · ' : ''}
                              în medie {formatPoints(item.averagePoints)} / {item.points} p
                            </p>
                          )}
                          {stats.gradedAttempts > 0 && (item.options.length > 0 || item.type === 'NUMERIC') && (
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              aria-expanded={keyOpen.has(item.itemId)}
                              className="ml-auto"
                              onClick={() => toggleKey(item.itemId)}
                            >
                              Schimbă răspunsul corect <span aria-hidden="true">{keyOpen.has(item.itemId) ? '▴' : '▾'}</span>
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                    </Fragment>
                  ))}
                </section>
              </TabsContent>
            </Tabs>
          </>
        )}
      </Page>
    </>
  )
}
