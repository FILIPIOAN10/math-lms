import { useState } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { MathContent } from '@/components/MathContent'
import { NumberAnswer } from '@/components/NumberAnswer'
import { QuestionImage } from '@/components/QuestionImage'
import { Solution } from '@/components/Solution'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { OptionVerdict, VerdictPanel } from '@/components/VerdictPanel'
import { VideoLink } from '@/components/VideoLink'
import { getCorrections, sendCorrection, type AttemptResultViewDto, type CorrectionItem, type CorrectionResult } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { optionRowClass, optionStateClass } from '@/lib/formClasses'
import { optionLetter, roCount } from '@/lib/format'
import { useCorrections, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { numberItems } from '@/lib/sections'
import { cn } from '@/lib/utils'

/**
 * „Corectează-ți greșelile”: one more try at each grilă or number that went wrong, for half of the points lost. The
 * grade stays as it is. The questions are read once, when the student opens them, so one just answered stays on screen
 * with its verdict; the result under it is asked for again after each.
 */
export function CorrectionsPanel({ result }: { result: AttemptResultViewDto }) {
  const [open, setOpen] = useState(false)
  const left = result.correctionsLeft ?? 0
  if (left === 0 && !open) return null
  return (
    <Card data-testid="corrections">
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56 space-y-1 text-sm">
            <h2 className="text-base font-semibold">Corectează-ți greșelile</h2>
            <p className="text-muted-foreground">
              {left === 0
                ? 'Ai încercat toate întrebările.'
                : `Mai ai ${roCount(left, 'întrebare', 'întrebări')}, cu o singură încercare la fiecare. Un răspuns bun
                   aduce jumătate din punctele pierdute, scrise lângă notă; nota rămâne aceeași.`}
            </p>
          </div>
          {!open && <Button onClick={() => setOpen(true)}>Începe</Button>}
        </div>
        {open && <Questions result={result} />}
      </CardContent>
    </Card>
  )
}

function Questions({ result }: { result: AttemptResultViewDto }) {
  const query = useCorrections(result.attemptId, getCorrections)
  const labels = new Map(numberItems(result.items).map((n) => [n.item.itemId, n.label]))
  if (query.isError && !query.data) return <p role="alert" className="text-sm text-destructive">{errorMessage(query.error)}</p>
  if (!query.data) return <LoadingRows rows={3} label="Se încarcă întrebările…" />
  return (
    <ol className="space-y-4">
      {query.data.map((item) => (
        <li key={item.itemId} data-testid="correction-item" className="border-t pt-4">
          <Question attemptId={result.attemptId} item={item} label={labels.get(item.itemId) ?? ''} />
        </li>
      ))}
    </ol>
  )
}

function Question({ attemptId, item, label }: { attemptId: number; item: CorrectionItem; label: string }) {
  const refresh = useRefresh()
  const [chosen, setChosen] = useState<number | null>(null)
  const [number, setNumber] = useState('')
  const [verdict, setVerdict] = useState<CorrectionResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = item.type === 'NUMERIC' ? number.trim() !== '' : chosen !== null

  async function send() {
    setBusy(true)
    setError(null)
    try {
      setVerdict(await sendCorrection(attemptId, item.itemId, item.type === 'NUMERIC' ? { value: number.trim() } : { optionId: chosen! }))
      await refresh(queryKeys.student.result(attemptId))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">Întrebarea {label} · {item.worth} p</p>
      <MathContent>{item.statement}</MathContent>
      <QuestionImage itemId={item.itemId} image={item.image} />
      {item.type === 'NUMERIC' ? (
        <>
          {item.numericAnswer && <p className="text-sm text-muted-foreground">La test ai scris {item.numericAnswer}.</p>}
          <NumberAnswer id={`correction-${item.itemId}`} label={`Răspunsul nou la întrebarea ${label}`} value={number}
                        disabled={verdict !== null || busy} onChange={setNumber} />
        </>
      ) : (
        <div role="radiogroup" aria-label={`Variantele întrebării ${label}`} className="space-y-2">
          {item.options.map((option, i) => {
            const right = verdict !== null && option.id === verdict.correctOptionId
            const wrong = verdict !== null && option.id === chosen && !verdict.correct
            const before = option.id === item.selectedOptionId
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-label={`Varianta ${optionLetter(i)}${before ? ', aleasă la test' : ''}`}
                aria-checked={chosen === option.id}
                disabled={verdict !== null || busy || before} // the answer that was wrong is no second try
                onClick={() => setChosen(option.id)}
                className={cn(optionRowClass, 'w-full text-left disabled:cursor-default',
                  optionStateClass(right ? 'right' : wrong ? 'wrong' : chosen === option.id ? 'picked' : 'idle', verdict === null && !before))}
              >
                <span className="font-semibold">{optionLetter(i)})</span>
                <MathContent inline large>{option.text}</MathContent>
                {before && !right && <span className="ml-auto text-xs text-muted-foreground">aleasă la test</span>}
                {(right || wrong) && <OptionVerdict right={right} />}
              </button>
            )
          })}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {verdict === null ? (
        <Button disabled={!ready || busy} onClick={() => void send()} aria-label={`Trimite corectura la întrebarea ${label}`}>
          Trimite corectura
        </Button>
      ) : (
        <VerdictPanel testId="correction-verdict" right={verdict.correct}
                      title={verdict.correct ? `Corect! Ai câștigat ${verdict.points} p.` : 'Nici acum nu e bine. Uită-te la rezolvare.'}>
          {verdict.correctNumber && <p>Răspunsul corect: <MathContent inline>{verdict.correctNumber}</MathContent></p>}
          {verdict.solution && <Solution text={verdict.solution} />}
          <VideoLink videoId={verdict.videoId} />
        </VerdictPanel>
      )}
    </div>
  )
}
