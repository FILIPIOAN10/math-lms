import { Fragment, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { MessageCircle } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { VideoLink } from '@/components/VideoLink'
import { Card, CardContent } from '@/components/ui/card'
import { AttemptModeBadge } from '@/components/AttemptModeBadge'
import { AttemptStatusBadge } from '@/components/AttemptStatusBadge'
import { MathContent } from '@/components/MathContent'
import { PhotoPages } from '@/components/PhotoPages'
import { QuestionImage } from '@/components/QuestionImage'
import { PartsView } from '@/components/PartsView'
import { Solution } from '@/components/Solution'
import { SectionHeadingView } from '@/components/SectionHeadingView'
import { inkOf } from '@/lib/photoInk'
import { numberItems } from '@/lib/sections'
import { ownPhotoUrl, ownVoiceNoteUrl, startConversation, type AttemptResultViewDto, type ItemResultDto } from '@/lib/api'
import { roCount } from '@/lib/format'
import { ResultMark } from '@/components/VerdictPanel'
import { readingTextClass } from '@/lib/formClasses'
import { cn } from '@/lib/utils'
import { Confetti } from '@/components/Confetti'
import { GradeFigure } from '@/components/GradeFigure'
import { celebrateFirstTen } from '@/lib/celebrate'
import { chapterExercisesHref, itemVerdict, missed, mistakesOf, practiceMistakesHref, VERDICT_LABELS, type ItemVerdict } from '@/lib/mistakes'
import { MistakeNote } from '@/components/MistakeNote'
import { CorrectionsPanel } from '@/components/CorrectionsPanel'
import { FlagItemButton } from '@/components/FlagItemButton'
import { WhyWrongButton } from '@/components/WhyWrongButton'
import { READY } from '@/lib/inWork'
import { SimilarPractice } from '@/components/SimilarPractice'
import { RevisionNote } from '@/components/RevisionNote'
import { scoreLine } from '@/lib/grades'
import { missedChaptersByLoss, revisionLinks, withReturn } from '@/lib/enChapters'

/** The teacher's words, set apart from the app's own text so they read as a note from a person. */
/** The teacher's words, with their maths set like the statements' (a comment often names the formula to revise). */
function TeacherNote({ text, testId, title }: { text: string; testId: string; title: string }) {
  return (
    <div data-testid={testId} className="rounded-lg border-l-4 border-info bg-info/10 p-3 text-sm">
      <p className="text-xs font-medium text-info-foreground">{title}</p>
      <MathContent>{text}</MathContent>
    </div>
  )
}

/** Where a question's card starts: the map above links there, focus lands on its title. */
const itemTitleId = (itemId: number) => `result-item-${itemId}`

/** Scrolls to a question and puts focus on its title, so keyboard and screen-reader users land there too. */
function goToQuestion(itemId: number) {
  const title = document.getElementById(itemTitleId(itemId))
  if (!title) return
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  title.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  title.focus({ preventScroll: true })
}

/** A verdict's colours: the left edge of a question's card, its label, its tile in the map. Always with the word too. */
const VERDICT_EDGE: Record<ItemVerdict, string> = {
  right: 'border-l-success',
  partial: 'border-l-warning',
  wrong: 'border-l-destructive',
  unanswered: 'border-l-input',
  pending: 'border-l-info',
}

const VERDICT_CHIP: Record<ItemVerdict, string> = {
  right: 'bg-success/15 text-success-foreground',
  partial: 'bg-warning/20 text-warning-foreground',
  wrong: 'bg-destructive/10 text-destructive',
  unanswered: 'bg-muted text-muted-foreground',
  pending: 'bg-info/10 text-info-foreground',
}

const VERDICT_TILE: Record<ItemVerdict, string> = {
  right: 'border-success/40 bg-success/15 text-success-foreground',
  partial: 'border-warning/50 bg-warning/20 text-warning-foreground',
  wrong: 'border-destructive/30 bg-destructive/10 text-destructive',
  unanswered: 'border-dashed border-input bg-background text-muted-foreground',
  pending: 'border-border bg-muted text-muted-foreground',
}

const VERDICT_COUNTS: { verdict: ItemVerdict; one: string; many: string }[] = [
  { verdict: 'right', one: 'corectă', many: 'corecte' },
  { verdict: 'partial', one: 'parțială', many: 'parțiale' },
  { verdict: 'wrong', one: 'greșită', many: 'greșite' },
  { verdict: 'unanswered', one: 'fără răspuns', many: 'fără răspuns' },
  { verdict: 'pending', one: 'în corectare', many: 'în corectare' },
]

/**
 * The whole paper at a glance, under the grade: one tile per question in its verdict's colour (the verdict is in each
 * tile's name and in the count line, never only in the colour); a tile jumps to its question.
 */
function ResultMap({ items, onGo }: { items: ItemResultDto[]; onGo: (itemId: number) => void }) {
  const numbered = numberItems(items)
  const verdicts = numbered.map((n) => itemVerdict(n.item))
  const counts = VERDICT_COUNTS.map((c) => ({ ...c, n: verdicts.filter((v) => v === c.verdict).length })).filter((c) => c.n > 0)
  return (
    <div data-testid="result-map" className="space-y-2 border-t pt-3">
      <nav aria-label="Întrebările lucrării" className="flex flex-wrap gap-1.5">
        {numbered.map((n, i) => (
          <button
            key={n.item.itemId}
            type="button"
            data-verdict={verdicts[i]}
            aria-label={`Întrebarea ${n.label}: ${VERDICT_LABELS[verdicts[i]]}`}
            onClick={() => onGo(n.item.itemId)}
            className={cn(
              'h-9 min-w-9 rounded-lg border px-1.5 text-sm font-semibold tabular-nums outline-none transition-transform',
              'hover:-translate-y-px focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none touch:h-11 touch:min-w-11',
              VERDICT_TILE[verdicts[i]],
            )}
          >
            {n.label}
          </button>
        ))}
      </nav>
      <p data-testid="result-counts" className="text-sm text-muted-foreground">
        {counts.map((c, i) => (
          <Fragment key={c.verdict}>
            {i > 0 && ' · '}
            <span className="font-medium text-foreground tabular-nums">{c.n}</span> {c.n === 1 ? c.one : c.many}
          </Fragment>
        ))}
      </p>
    </div>
  )
}

/** How many chapters the mistakes card names before "Vezi toate capitolele". */
const CHAPTERS_SHOWN = 3

/**
 * What to do after the mistakes: one main button and the few chapters that cost the most points, the rest folded. The
 * questions themselves are one tap away in the map above and in full below, so they are only counted here.
 */
function PracticeMistakes({ result }: { result: AttemptResultViewDto }) {
  const here = useLocation()
  const [allChapters, setAllChapters] = useState(false)
  const mistakes = mistakesOf(result.items)
  const count = mistakes.itemIds.length
  if (count === 0) return null
  const chapters = missedChaptersByLoss(result.items)
  const shown = allChapters ? chapters : chapters.slice(0, CHAPTERS_SHOWN)
  // While the key is hidden (a retake is open) nothing here may show an answer: a practice would, so the chapters lead
  // to their lessons and the mistake notebook waits for the grade.
  const correcting = result.items.some((i) => i.correctionOpen)
  const keyHidden = (result.answerKeyHidden ?? false) || correcting
  const practice = result.practiceAllowed
    ? practiceMistakesHref(result.quizId, mistakes.itemIds)
    : keyHidden ? null : '/caiet-greseli'
  return (
    <Card data-testid="practice-mistakes">
      <CardContent className="space-y-3 py-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56 space-y-1">
            <p className="font-medium">
              {roCount(count, 'întrebare nu a ieșit complet', 'întrebări nu au ieșit complet')}
            </p>
            {mistakes.wrongChoices > 0 && (
              <p className="text-muted-foreground">
                {roCount(mistakes.wrongChoices, 'grilă greșită revine', 'grile greșite revin')} în{' '}
                <Link to="/review" className="text-primary hover:underline">recapitularea zilnică</Link>
                {correcting ? ' după ce îți corectezi greșelile.' : keyHidden ? ' după ce termini testul și primești nota.' : ', începând de mâine.'}
              </p>
            )}
          </div>
          {practice && (
            <Link to={practice} className={buttonVariants()} data-testid="practice-mistakes-link">
              Exersează greșelile
            </Link>
          )}
        </div>
        {chapters.length > 0 && (
          <div data-testid="missed-chapters" className="flex flex-wrap items-center gap-1.5 border-t pt-3">
            <span>{keyHidden ? 'De recitit:' : 'De exersat mai întâi:'}</span>
            {shown.map((chapter) => (
              <Link
                key={chapter.id}
                // The lesson keeps the way back to this result, for its "Înapoi la test".
                to={keyHidden
                  ? withReturn(`/capitole/${chapter.id}`, here.pathname + here.search)
                  : `/capitole/${chapter.id}/exersare`}
                className="inline-flex min-h-8 items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary outline-none hover:bg-primary/15 focus-visible:ring-3 focus-visible:ring-ring/50 touch:min-h-11"
              >
                {chapter.title}
              </Link>
            ))}
            {chapters.length > CHAPTERS_SHOWN && (
              <Button size="sm" variant="ghost" aria-expanded={allChapters} onClick={() => setAllChapters((v) => !v)}>
                {allChapters ? 'Arată mai puține' : `Vezi toate capitolele (${chapters.length})`}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** The numbered items that pass `keep`, each section heading moved onto the first one kept under it. */
function withHeadings<T extends { heading: unknown }>(numbered: T[], keep: (n: T) => boolean): T[] {
  let pending: T['heading'] = null
  const out: T[] = []
  for (const n of numbered) {
    if (n.heading) pending = n.heading
    if (!keep(n)) continue
    out.push({ ...n, heading: pending })
    pending = null
  }
  return out
}

/** Who is reading: only the wording changes ("Răspunsul tău" vs "Răspunsul elevului"). */
export type ResultAudience = 'student' | 'parent'

function ItemResult({
  item,
  label,
  title,
  audience,
  attemptId,
  canAsk,
  keyHidden = false,
}: {
  item: ItemResultDto
  /** "3" or "I.3" (a test with sections) */
  label: string
  /** What the card is headed with: "Subiectul 3", or just "3." under a section heading. */
  title: string
  audience: ResultAudience
  attemptId: number
  canAsk: boolean
  /** The grade is not in yet (or a retake is open): no answer key, so nothing to ask about either. */
  keyHidden?: boolean
}) {
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState<string | null>(null)
  const navigate = useNavigate()
  const own = audience === 'student'
  // A grilă or a number answered right has nothing left to explain: no solution, no question to the teacher.
  const settled = item.type !== 'OPEN' && item.correct === true
  const asks = canAsk && !settled
  const whyWrong = READY.whyWrong && own && !keyHidden && item.type === 'SINGLE_CHOICE' && item.correct === false
    && item.selectedOptionText !== null && !item.mistake
  const similar = READY.similarPractice && own && missed(item)
  const exercises = missed(item) ? item.chapter ?? null : null
  // An unanswered grilă has no response row at all, so null there means 0 — only OPEN waits for the teacher.
  const points =
    item.type === 'OPEN' && item.awardedPoints === null
      ? 'în corectare'
      : `${item.awardedPoints ?? 0} / ${item.points} p`

  const ink = inkOf(item)
  const verdict = itemVerdict(item)
  return (
    <Card data-verdict={verdict} className={cn('border-l-4', VERDICT_EDGE[verdict])}>
      <CardContent className={cn('space-y-3 py-4', readingTextClass)}>
        <div className="flex items-center justify-between gap-2">
          <p id={itemTitleId(item.itemId)} tabIndex={-1} className="scroll-mt-4 text-sm font-medium outline-none">{title}</p>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <span data-testid="item-verdict" className={cn('rounded-md px-2 py-0.5 text-xs font-semibold', VERDICT_CHIP[verdict])}>
              {VERDICT_LABELS[verdict]}
            </span>
            {verdict !== 'pending' && <span className="tabular-nums">{points}</span>}
          </span>
        </div>
        <MathContent>{item.statement}</MathContent>
        <QuestionImage itemId={item.itemId} image={item.image} />
        <PartsView
          parts={(item.parts ?? []).map((p) => ({
            label: p.label,
            statement: p.statement,
            points: p.points,
            awardedPoints: p.awardedPoints,
            barem: p.barem,
            typedResult: p.typedResult,
            expectedResult: p.expectedResult,
            resultCheck: p.resultCheck,
          }))}
        />
        {item.hintsAvailable > 0 && (
          <p data-testid="hints-used" className="text-xs text-muted-foreground">
            Indicii folosite: {item.hintsUsed} din {item.hintsAvailable}
          </p>
        )}

        {item.type !== 'OPEN' ? (
          <div className="space-y-1 text-sm max-sm:text-base">
            <p className={cn('flex flex-wrap items-center gap-x-1.5', item.correct ? 'text-success-foreground'
              : verdict === 'unanswered' ? 'text-muted-foreground' : 'text-destructive')}>
              {verdict !== 'unanswered' && <ResultMark right={item.correct === true} />}
              {own ? 'Răspunsul tău:' : 'Răspunsul elevului:'}{' '}
              {item.selectedOptionText === null ? (
                <em>fără răspuns</em>
              ) : (
                <>
                  {item.selectedOptionLetter && `${item.selectedOptionLetter}) `}
                  <MathContent inline large>{item.selectedOptionText}</MathContent>
                </>
              )}
            </p>
            {item.correctionOpen && (
              <p data-testid="correction-open" className="text-muted-foreground">
                {own ? 'Răspunsul corect apare după ce încerci să-ți corectezi greșeala.'
                  : 'Răspunsul corect apare după ce elevul încearcă să-și corecteze greșeala.'}
              </p>
            )}
            {item.correctedPoints != null && (
              <p data-testid="item-corrected">
                {item.correctedPoints > 0 ? `${own ? 'Ai corectat' : 'A corectat'}: +${item.correctedPoints} p, lângă notă.`
                  : own ? 'Ai încercat s-o corectezi, dar nu a fost bine.' : 'A încercat s-o corecteze, dar nu a fost bine.'}
              </p>
            )}
            {!item.correct && item.correctOptionText !== null && (
              <p>
                Răspuns corect: {item.correctOptionLetter && `${item.correctOptionLetter}) `}
                <MathContent inline large>{item.correctOptionText}</MathContent>
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {item.photoIds.length > 0
              ? `${own ? 'Ai trimis' : 'Elevul a trimis'} ${roCount(item.photoIds.length, 'pagină', 'pagini')} cu rezolvarea.`
              : own
                ? 'Nu ai trimis nicio poză pentru această întrebare.'
                : 'Elevul nu a trimis nicio poză pentru această întrebare.'}
          </p>
          {/* Only the student's own API serves the photos; the parent view has no endpoint for them. */}
          {own && ink.some((lines) => lines.length > 0) && (
            <p>Profesorul a scris pe poză. Apas-o ca să vezi mare.</p>
          )}
          {own && (
            <PhotoPages
              urls={item.photoIds.map((photoId) => ownPhotoUrl(attemptId, item.itemId, photoId))}
              alt={(page) => `Poza ta pentru întrebarea ${label}, pagina ${page}`}
              ink={ink}
            />
          )}
          </div>
        )}

        {item.barem && !settled && (
          <div className="rounded-lg bg-muted p-3" data-testid="item-solution">
            <Solution text={item.barem} />
          </div>
        )}

        {item.teacherComment && (
          <TeacherNote text={item.teacherComment} testId="item-teacher-comment" title="Comentariul profesorului" />
        )}
        {/* Like the photos: only the student's own API has the recording. */}
        {own && item.teacherAudio && (
          <div className="space-y-1" data-testid="item-voice-note">
            <p className="font-medium">Comentariul vocal al profesorului</p>
            <audio controls preload="none" src={ownVoiceNoteUrl(attemptId, item.itemId)} className="w-full max-w-md"
                   aria-label={`Comentariul vocal la întrebarea ${label}`} />
          </div>
        )}

        {item.mistake && <MistakeNote text={item.mistake} lesson={item.mistakeLesson ?? null} />}
        {/* The question's own actions side by side, not stacked (a found exercise opens below them, full width). */}
        {(whyWrong || similar || asks) && (
          <div className="flex flex-wrap items-start gap-2">
        {whyWrong && (
          <WhyWrongButton attemptId={attemptId} itemId={item.itemId} requested={item.explanationRequested ?? false} />
        )}
        {similar && <SimilarPractice itemId={item.itemId} />}

        {asks && (
          <div className="space-y-1">
            <Button size="sm" variant="outline" disabled={asking} onClick={() => {
              setAsking(true)
              setAskError(null)
              startConversation({ attemptId, itemId: item.itemId })
                .then((conversation) => navigate(`/mesaje/${conversation.id}`))
                .catch(() => setAskError('Nu am putut deschide conversația cu profesorul.'))
                .finally(() => setAsking(false))
            }}>
              <MessageCircle aria-hidden="true" className="mr-1 size-4" />Întreabă profesorul despre această întrebare
            </Button>
            {askError && <p role="alert" className="text-xs text-destructive">{askError}</p>}
          </div>
        )}
          </div>
        )}

        {(revisionLinks(item).length > 0 || exercises) && (
          <div className="space-y-3" data-testid="revision-links">
            {revisionLinks(item).map(({ chapter, parts }) => (
              <RevisionNote key={chapter.id} chapter={chapter} parts={parts} />
            ))}
            {exercises && (
              <Link to={chapterExercisesHref(exercises)} className={buttonVariants({ size: 'sm', variant: 'secondary' })}>
                Exerciții: {exercises.title} →
              </Link>
            )}
          </div>
        )}

        <VideoLink videoId={item.videoId} />
        {own && <FlagItemButton itemId={item.itemId} label={label} flagged={item.flagged ?? false} />}
      </CardContent>
    </Card>
  )
}

/**
 * The result of one attempt: score (or "waiting for the teacher"), then every item with right/wrong
 * and the barem. Shared by the student's own result page and the parent's view of a child's result.
 */
export function AttemptResultView({ result, audience = 'student' }: { result: AttemptResultViewDto; audience?: ResultAudience }) {
  const pointsSoFar = result.items.reduce((sum, i) => sum + (i.awardedPoints ?? 0), 0)
  const practice = result.mode === 'PRACTICE'
  const choiceItems = result.items.filter((i) => i.type === 'SINGLE_CHOICE')
  const choiceCorrect = choiceItems.filter((i) => i.correct).length
  const hintsUsed = result.items.reduce((sum, i) => sum + i.hintsUsed, 0)
  const hintsAvailable = result.items.reduce((sum, i) => sum + i.hintsAvailable, 0)
  // The student starts with the questions not fully right, when there are some right ones to hide; a parent with all of
  // them. A section heading goes with the first question shown under it, so the filtered list still says SUBIECTUL I / II.
  const [onlyMistakes, setOnlyMistakes] = useState(audience === 'student')
  const mistakeIds = new Set(result.status === 'GRADED' && !practice ? mistakesOf(result.items).itemIds : [])
  // A right answer the teacher said something about, or the student acted on, is never folded away.
  const keptIds = new Set([...mistakeIds, ...result.items
    .filter((i) => i.teacherComment || i.teacherAudio || i.flagged || i.correctedPoints != null || inkOf(i).some((lines) => lines.length > 0))
    .map((i) => i.itemId)])
  const offerFilter = mistakeIds.size > 0 && keptIds.size < result.items.length
  const shown = withHeadings(numberItems(result.items), (n) => !offerFilter || !onlyMistakes || keptIds.has(n.item.itemId))
  const hiddenCount = result.items.length - keptIds.size
  /** A tile of the map: a question folded away is shown first, then focused. */
  function openQuestion(itemId: number) {
    if (offerFilter && onlyMistakes && !keptIds.has(itemId)) flushSync(() => setOnlyMistakes(false))
    goToQuestion(itemId)
  }
  // The student's first 10, on their own result; read once, so a later render does not ask again.
  const [celebrate] = useState(() =>
    audience === 'student' && !practice && result.status === 'GRADED' && result.maxScore > 0
    && result.finalScore === result.maxScore && celebrateFirstTen())

  return (
    <>
      {celebrate && <Confetti />}
      <Card>
        <CardContent className="space-y-2 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-semibold">{result.quizTitle}</h1>
            {practice ? <AttemptModeBadge mode={result.mode} /> : <AttemptStatusBadge status={result.status} />}
          </div>
          {practice ? (
            <p data-testid="result-practice" className="text-sm text-muted-foreground">
              Exersare — fără notă și fără efect asupra progresului.
              {choiceItems.length > 0 && ` Grile corecte: ${choiceCorrect} din ${choiceItems.length}.`}
              {hintsAvailable > 0 && ` Indicii folosite: ${hintsUsed} din ${hintsAvailable}.`}
            </p>
          ) : result.status === 'GRADED' && result.finalScore !== null ? (
            <>
              <GradeFigure score={result.finalScore} maxScore={result.maxScore} testId="result-score" />
              {result.correctedScore != null && (
                <p data-testid="result-corrected" className="text-sm font-medium text-success-foreground">
                  Cu corecturi: {scoreLine(result.correctedScore, result.maxScore)}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Grilele sunt corectate ({pointsSoFar} puncte până acum). Întrebările cu rezolvare
              așteaptă corectura profesorului — revino mai târziu pentru nota finală.
            </p>
          )}
          {result.items.length > 1 && <ResultMap items={result.items} onGo={openQuestion} />}
          {result.answerKeyHidden && (
            <p data-testid="answer-key-hidden" className="text-sm text-muted-foreground">
              {audience === 'student'
                ? 'Răspunsurile corecte și rezolvarea apar după ce termini testul și primești nota. Până atunci vezi ce ai făcut bine și ce nu.'
                : 'Răspunsurile corecte și rezolvarea apar după ce elevul termină testul și primește nota.'}
            </p>
          )}
          {result.teacherComment && (
            <TeacherNote text={result.teacherComment} testId="teacher-comment" title="Comentariul profesorului pentru toată lucrarea" />
          )}
        </CardContent>
      </Card>

      {audience === 'student' && !practice && result.status === 'GRADED' && <CorrectionsPanel key={result.attemptId} result={result} />}
      {audience === 'student' && !practice && result.status === 'GRADED' && <PracticeMistakes result={result} />}

      {offerFilter && (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            data-testid="result-filter"
            onClick={() => setOnlyMistakes((v) => !v)}
          >
            {onlyMistakes ? `Arată și răspunsurile corecte (${hiddenCount})` : `Doar greșelile (${mistakeIds.size})`}
          </Button>
        </div>
      )}

      {shown.map(({ item, label, local, heading }, index) => (
        <Fragment key={item.position + '-' + index}>
          {heading && <SectionHeadingView heading={heading} />}
          <ItemResult
            item={item}
            label={label}
            title={label.includes('.') ? `${local}.` : `Întrebarea ${label}`}
            audience={audience}
            attemptId={result.attemptId}
            canAsk={audience === 'student' && !practice}
            keyHidden={(result.answerKeyHidden ?? false) || (item.correctionOpen ?? false)}
          />
        </Fragment>
      ))}
    </>
  )
}
