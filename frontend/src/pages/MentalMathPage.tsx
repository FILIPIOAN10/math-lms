import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronRight } from 'lucide-react'
import { MathContent } from '@/components/MathContent'
import { NumberAnswer } from '@/components/NumberAnswer'
import { ListCard, ListRow } from '@/components/ListCard'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { sendMentalMath, type MentalMathLevel } from '@/lib/api'
import { elapsedClock, formatClock } from '@/lib/countdown'
import { formatDate, roCount } from '@/lib/format'
import { answerText, GAME_SECONDS, isRight, MAX_CORRECT, MENTAL_MATH_LEVELS, nextSum, numberTyped, type Sum } from '@/lib/mentalMath'
import { useMentalMath } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

/** „Calcul rapid”: one minute of sums from a level, with the student's own record. Nobody else sees it. */
export function MentalMathPage() {
  const loaded = useMentalMath().data
  const records = loaded ?? []
  // a new number starts the minute from the beginning, at the same level
  const [game, setGame] = useState<{ level: MentalMathLevel; round: number } | null>(null)
  const level = MENTAL_MATH_LEVELS.find((l) => l.level === game?.level)
  const best = (of: MentalMathLevel) => records.find((r) => r.level === of)

  return (
    <Page width="read">
      <PageHeader
        title="Calcul rapid"
        description={level ? level.label : 'Un minut, cât mai multe calcule. Recordul îl vezi doar tu.'}
        breadcrumbs={[{ label: 'Exersez', to: '/exersez' }, { label: 'Calcul rapid' }]}
      />
      {game === null ? (
        <ListCard label="Niveluri">
          {MENTAL_MATH_LEVELS.map(({ level: of, label, example }) => {
            const record = best(of)
            return (
              <ListRow key={of} className="p-0">
                <button
                  type="button"
                  onClick={() => setGame({ level: of, round: 1 })}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{label}</span>
                    <span className="block text-sm text-muted-foreground">
                      {record ? `Record: ${record.best}, pe ${formatDate(record.playedOn)}` : 'Nejucat încă'}
                    </span>
                  </span>
                  <MathContent inline className="shrink-0 text-muted-foreground">{example}</MathContent>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </ListRow>
            )
          })}
        </ListCard>
      ) : (
        <Game key={`${game.level}-${game.round}`} level={game.level} record={loaded && (best(game.level)?.best ?? null)}
              onAgain={() => setGame({ level: game.level, round: game.round + 1 })} onLeave={() => setGame(null)} />
      )}
    </Page>
  )
}

function Game({ level, record, onAgain, onLeave }: {
  level: MentalMathLevel
  /** The record so far; null = none, undefined = not known (it did not load). */
  record: number | null | undefined
  onAgain: () => void
  onLeave: () => void
}) {
  const client = useAppQueryClient()
  const [sum, setSum] = useState<Sum>(() => nextSum(level))
  const [typed, setTyped] = useState('')
  const [correct, setCorrect] = useState(0)
  /** What happened with the sum before this one. */
  const [last, setLast] = useState<{ right: boolean; text: string } | null>(null)
  const [left, setLeft] = useState(GAME_SECONDS)
  const [started] = useState(elapsedClock)
  const [before] = useState(record)
  const [unsaved, setUnsaved] = useState(false)
  const over = left === 0
  const sent = useRef(false)

  useEffect(() => {
    if (over) return
    const timer = window.setInterval(
      () => setLeft(Math.max(0, Math.ceil(GAME_SECONDS - (elapsedClock() - started) / 1000))), 200)
    return () => window.clearInterval(timer)
  }, [over, started])

  useEffect(() => {
    document.getElementById('mental-math')?.focus()
  }, [])

  useEffect(() => {
    if (!over || sent.current) return
    sent.current = true
    sendMentalMath(level, Math.min(correct, MAX_CORRECT))
      .then((records) => client.setQueryData(queryKeys.student.mentalMath(), records))
      .catch(() => setUnsaved(true))
  }, [over, level, correct, client])

  function next(right: boolean) {
    setLast({ right, text: `${sum.text} = ${answerText(sum.answer)}` })
    if (right) setCorrect((n) => n + 1)
    setTyped('')
    let following = nextSum(level)
    while (following.text === sum.text) following = nextSum(level)
    setSum(following)
    document.getElementById('mental-math')?.focus()
  }

  function answer() {
    if (over || numberTyped(typed) === null) return
    next(isRight(sum, typed))
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) answer()
  }

  if (over) {
    const isRecord = before !== undefined && correct > (before ?? 0)
    return (
      <Card>
        <CardContent className="space-y-4 py-6 text-center">
          <div role="status" data-testid="mental-math-result" className="space-y-1">
            <p className="text-3xl font-semibold tabular-nums">{roCount(correct, 'răspuns corect', 'răspunsuri corecte')}</p>
            {before !== undefined && (
              <p className={isRecord ? 'font-medium text-success-foreground' : 'text-muted-foreground'}>
                {isRecord ? 'Record nou!' : before === null ? 'Mai încearcă un minut.' : `Recordul tău: ${before}.`}
              </p>
            )}
            {unsaved && <p className="text-sm text-warning-foreground">Scorul nu s-a putut salva. Verifică internetul.</p>}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={onAgain}>Încă un minut</Button>
            <Button variant="outline" onClick={onLeave}>Alt nivel</Button>
          </div>
        </CardContent>
      </Card>
    )
  }
  return (
    <Card>
      <CardContent className="space-y-4 py-5">
        <div className="flex items-center justify-between text-sm">
          <span role="timer" aria-label="Timp rămas" className="font-semibold tabular-nums">{formatClock(left)}</span>
          <span data-testid="mental-math-score" className="text-muted-foreground">Corecte: <span className="font-semibold text-foreground tabular-nums">{correct}</span></span>
        </div>
        <div data-testid="mental-math-sum">
          <MathContent key={sum.text} large className="py-2 text-center text-2xl">{sum.text}</MathContent>
        </div>
        {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- Enter in the box below answers, as its button does */}
        <div className="flex flex-col items-center gap-3" onKeyDown={onKeyDown}>
          <NumberAnswer id="mental-math" testId="mental-math-answer" label="Rezultatul" value={typed} onChange={setTyped}
                        hint="Scrie rezultatul și apasă Enter." warning="Nu pare un număr." />
          <div className="flex gap-2">
            <Button disabled={numberTyped(typed) === null} onClick={answer}>Răspunde</Button>
            <Button variant="outline" onClick={() => next(false)}>Sari peste</Button>
          </div>
        </div>
        <div role="status" className="min-h-7 text-center text-sm">
          {last && (
            <MathContent key={last.text} className={last.right ? 'text-success-foreground' : 'text-destructive'}>
              {`${last.right ? 'Corect' : 'Nu'}: ${last.text}`}
            </MathContent>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={onLeave}>Oprește</Button>
      </CardContent>
    </Card>
  )
}
