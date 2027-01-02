import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { EarlierQuestions } from '@/components/EarlierQuestions'
import { useEarlierPicks } from '@/components/useEarlierPicks'
import { PhotoPages } from '@/components/PhotoPages'
import {
  aiImportPageUrl, createQuizFromAiImport, type EnChapterSummary, publishAndAssign, type AiImport,
  type ChapterOption, type SchoolClass,
} from '@/lib/api'
import {
  draftPlaces, draftProblems, forgetReview, loadReview, openWarnings, saveReview, toDrafts, toFigureInputs,
  toItemInputs,
  type DraftItem,
} from '@/lib/aiImport'
import { defaultHomeworkDue, localInputToIso } from '@/lib/assignments'
import { earlierNote } from '@/lib/earlierQuestions'
import { errorMessage } from '@/lib/errors'
import { useAiGradingOn } from '@/lib/queries'
import { formatDate, roCount } from '@/lib/format'
import { selectClass } from '@/lib/formClasses'
import { isEnSubject } from '@/lib/sections'
import { DraftCard } from '@/components/aiImport/DraftCard'

/** "12 octombrie 2026": the default title names the day the pages were photographed. */
const DAY = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' })

/** The review of an AI import: the questions read, checked and edited, then made into a test (AdminAiImportPage). */
export function Review({ ai, classes, chapters, enChapters, onDiscard }: {
  ai: AiImport
  classes: SchoolClass[]
  chapters: ChapterOption[]
  enChapters: EnChapterSummary[]
  onDiscard: () => void
}) {
  const navigate = useNavigate()
  // What the AI read, before any correction: to tell whether there is anything to keep, and to start over from.
  const pristine = useMemo(() => ({
    title: `Test din manual — ${DAY.format(new Date(ai.createdAt))}`,
    classId: ai.schoolClassId, chapterId: ai.chapterId, drafts: toDrafts(ai.items ?? []),
  }), [ai])
  const [restored] = useState(() => loadReview(ai.id, ai.finishedAt))
  const [showRestored, setShowRestored] = useState(restored !== null)
  const [title, setTitle] = useState(restored?.title ?? pristine.title)
  const [classId, setClassId] = useState<number | null>(restored ? restored.classId : pristine.classId)
  const [chapterId, setChapterId] = useState<number | null>(restored ? restored.chapterId : pristine.chapterId)
  const [drafts, setDrafts] = useState<DraftItem[]>(restored?.drafts ?? pristine.drafts)
  const [busy, setBusy] = useState(false)
  const dirty = useMemo(() => JSON.stringify({ title, classId, chapterId, drafts })
    !== JSON.stringify({ title: pristine.title, classId: pristine.classId, chapterId: pristine.chapterId, drafts: pristine.drafts }),
  [title, classId, chapterId, drafts, pristine])

  // Every correction is kept in this browser at once; leaving the tab with some asks first.
  useEffect(() => {
    if (dirty) saveReview(ai.id, { readAt: ai.finishedAt, title, classId, chapterId, drafts })
    else forgetReview(ai.id)
  }, [ai.id, ai.finishedAt, dirty, title, classId, chapterId, drafts])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // Checking against the paper: only the questions the AI flagged, and the page of the one being checked beside them.
  const [onlyWarned, setOnlyWarned] = useState(false)
  const [pageShown, setPageShown] = useState(drafts[0]?.page ?? 1)
  const pageUrl = ai.pagesAvailable ? (page: number) => aiImportPageUrl(ai.id, page) : null
  const hasWarning = (d: DraftItem) => openWarnings(d, ai.pagesAvailable).length > 0
  const warned = drafts.filter(hasWarning).length

  function startOver() {
    setTitle(pristine.title)
    setClassId(pristine.classId)
    setChapterId(pristine.chapterId)
    setDrafts(pristine.drafts)
    setShowRestored(false)
  }
  const [error, setError] = useState<string | null>(null)

  const [assign, setAssign] = useState(false)
  const [due, setDue] = useState(() => defaultHomeworkDue(Date.now()))
  // "Barem din poză (AI)" on Subiectul III problems: only when the server reads barems; the barem pages chosen once
  // stay here for every problem of the review (they are never uploaded whole, only the framed part).
  const baremOn = useAiGradingOn()
  const [baremPhotos, setBaremPhotos] = useState<File[]>([])

  const problems = draftProblems(drafts)
  const kept = drafts.filter((d) => d.include).length
  // Publishing (and so homework) waits for every grilă's answer: the barem can still give it after the test is made.
  const unanswered = drafts.filter((d) => d.include && d.type === 'SINGLE_CHOICE'
    && (d.correct === null || (d.options[d.correct] ?? '').trim() === '')).length
  const homeworkClass = classes.find((c) => c.id === classId) ?? null
  const canAssign = homeworkClass !== null && unanswered === 0
  const assigning = assign && canAssign
  // Older questions to ask again: the test does not exist yet, so the server is told what it is about. Not on an EN paper.
  const included = drafts.filter((d) => d.include)
  const about = [...new Set(included.map((d) => d.enChapter))].flatMap((code) => enChapters.find((c) => c.code === code)?.id ?? [])
  const earlier = useEarlierPicks(assigning && !included.some((d) => isEnSubject(d.section))
    ? { classId: homeworkClass!.id, quizId: null, enChapterIds: about, chapterId } : null)
  const places = draftPlaces(drafts)
  const chapterChoices = classId === null ? chapters : chapters.filter((c) => c.schoolClassId === classId)
  const update = (key: number, change: Partial<DraftItem>) =>
    setDrafts((current) => current.map((d) => (d.key === key ? { ...d, ...change } : d)))

  async function create() {
    setError(null)
    if (assigning && Date.parse(localInputToIso(due)) <= Date.now()) {
      setError('Termenul trebuie să fie în viitor.')
      return
    }
    setBusy(true)
    let quizId: number
    try {
      quizId = await createQuizFromAiImport(ai.id, {
        title: title.trim(), schoolClassId: classId, chapterId, items: toItemInputs(drafts, enChapters),
        figures: toFigureInputs(drafts),
      })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
      return
    }
    forgetReview(ai.id) // in the test now
    if (!assigning) {
      navigate(`/admin/quizzes/${quizId}`)
      return
    }
    // The test exists by now: whatever the homework's fate, the teacher goes on in its editor (not here, where
    // trying again would make a second test).
    try {
      const assigned = await publishAndAssign(quizId, {
        schoolClassId: homeworkClass!.id, dueAt: localInputToIso(due), earlierItemIds: earlier.ids,
      })
      navigate(`/admin/quizzes/${quizId}`, { state: { notice: {
        text: `„${title.trim()}” e publicat și dat ca temă clasei ${assigned.schoolClassName}, termen ${formatDate(assigned.dueAt)}.${earlierNote(earlier.ids.length)}`,
        homework: true,
      } } })
    } catch (e) {
      navigate(`/admin/quizzes/${quizId}`, { state: { notice: {
        text: `Testul e creat, dar nu l-am dat ca temă: ${errorMessage(e)}`, homework: false, warn: true,
      } } })
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Am găsit {roCount(drafts.length, 'exercițiu', 'exerciții')}. {ai.pagesAvailable
          ? 'Verifică textul cu poza' : 'Pozele s-au șters între timp: verifică textul cu foaia ta'} și debifează ce nu vrei în test. Răspunsul corect al grilelor îl poți bifa acum sau îl pune baremul după ce creezi testul („Barem din
        poze” în pagina testului).
      </p>
      {showRestored && dirty && (
        <div role="status" data-testid="ai-restored"
             className="flex flex-wrap items-center gap-2 rounded-lg border border-info/40 bg-info-soft p-3 text-sm">
          <span className="mr-auto">Am păstrat modificările tale de data trecută. Nu sunt încă într-un test.</span>
          <Button type="button" size="xs" variant="outline" onClick={startOver}>Pornește de la citirea AI</Button>
        </div>
      )}
      {ai.pagesAvailable && (
        // Closed: each question opens its own page, and the photos one under another pushed the whole form off a phone.
        <details className="rounded-lg border bg-card p-3 lg:hidden">
          <summary className="cursor-pointer text-sm font-medium touch:-my-3 touch:py-3">Pozele ({ai.pageCount})</summary>
          <div className="mt-3">
            <PhotoPages urls={Array.from({ length: ai.pageCount }, (_, i) => aiImportPageUrl(ai.id, i + 1))}
                        alt={(page) => `Pagina ${page} din manual`} />
          </div>
        </details>
      )}

      <Card>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-3">
          <div className="flex flex-col gap-2 sm:col-span-3">
            <Label htmlFor="ai-title">Titlul testului</Label>
            <Input id="ai-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="ai-review-class">Clasa</Label>
            <select id="ai-review-class" className={selectClass} value={classId ?? ''}
                    onChange={(e) => { setClassId(e.target.value === '' ? null : Number(e.target.value)); setChapterId(null) }}>
              <option value="">Toți elevii</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="ai-review-chapter">Capitolul</Label>
            <select id="ai-review-chapter" className={selectClass} value={chapterId ?? ''}
                    onChange={(e) => setChapterId(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Fără capitol</option>
              {chapterChoices.map((c) => <option key={c.id} value={c.id}>{c.schoolClassName} · {c.title}</option>)}
            </select>
          </div>
        </CardContent>
      </Card>

      <div className={pageUrl ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start lg:gap-4' : undefined}>
      <div className="space-y-4">
      {warned > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="xs" variant={onlyWarned ? 'default' : 'outline'} aria-pressed={onlyWarned}
                  onClick={() => setOnlyWarned(!onlyWarned)}>
            {onlyWarned ? `Arată toate (${drafts.length})` : `Doar cu avertismente (${warned})`}
          </Button>
        </div>
      )}
      {subjectGroups(drafts).map((group) => ({ ...group, shown: group.drafts.filter((d) => !onlyWarned || hasWarning(d)) }))
        .filter((group) => group.shown.length > 0).map((group) => (
        <section key={group.drafts[0].key} className="space-y-3">
          {group.title && (
            <h2 className="text-lg font-semibold">
              {group.title}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                · {roCount(group.drafts.filter((d) => d.include).length, 'exercițiu', 'exerciții')}
              </span>
            </h2>
          )}
          <ol className="space-y-3">
            {group.shown.map((d) => (
              <li key={d.key} onFocusCapture={() => setPageShown(d.page)} onClickCapture={() => setPageShown(d.page)}>
                <DraftCard draft={d} place={places.get(d.key) ?? null} enChapters={enChapters}
                           onChange={(change) => update(d.key, change)}
                           pageUrl={pageUrl}
                           barem={baremOn ? { photos: baremPhotos, onPhotos: setBaremPhotos } : null} />
              </li>
            ))}
          </ol>
        </section>
      ))}
      </div>
      {pageUrl && (
        // Wide screens: the page of the question last clicked or typed in stays in view while the list scrolls.
        <aside data-testid="ai-page-panel" aria-label="Pagina exercițiului" className="hidden lg:block lg:sticky lg:top-4">
          <div className="space-y-2">
            {ai.pageCount > 1 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Paginile">
                {Array.from({ length: ai.pageCount }, (_, i) => i + 1).map((page) => (
                  <Button key={page} type="button" size="xs" variant={page === pageShown ? 'default' : 'outline'}
                          aria-pressed={page === pageShown} onClick={() => setPageShown(page)}>
                    {page}
                  </Button>
                ))}
              </div>
            )}
            <PhotoPages key={pageShown} stacked urls={[pageUrl(pageShown)]} alt={() => `Pagina ${pageShown} din manual`} />
          </div>
        </aside>
      )}
      </div>

      {problems.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-warning-foreground" data-testid="ai-problems">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <div className="space-y-2 rounded-lg border bg-card p-3" data-testid="ai-homework">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={assigning} disabled={!canAssign} onChange={(e) => setAssign(e.target.checked)} />
          Dă-l și ca temă{homeworkClass ? ` clasei ${homeworkClass.name}` : ''}
        </label>
        {homeworkClass === null ? (
          <p className="text-xs text-muted-foreground">Alege clasa testului (sus) ca să-l poți da direct ca temă.</p>
        ) : unanswered > 0 ? (
          <p className="text-xs text-muted-foreground">
            {roCount(unanswered, 'grilă fără răspuns', 'grile fără răspuns')}: marchează varianta corectă ca să-l dai
            direct ca temă, sau creează testul și pune baremul din poze.
          </p>
        ) : null}
        {assigning && (
          <div className="flex flex-col gap-1 sm:w-64">
            <Label htmlFor="ai-due">Termen</Label>
            <Input id="ai-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
        )}
        {assigning && <EarlierQuestions picks={earlier} />}
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void create()}
                disabled={busy || kept === 0 || problems.length > 0 || title.trim() === '' || (assigning && due === '')}>
          {busy ? 'Se creează...'
            : `${assigning ? 'Creează și dă ca temă' : 'Creează testul'} (${roCount(kept, 'întrebare', 'întrebări')})`}
        </Button>
        <Button variant="outline" onClick={() => { forgetReview(ai.id); onDiscard() }} disabled={busy}>Renunță</Button>
      </div>
    </div>
  )
}

/** The questions in runs of the same subject (the section's first line), as they follow on the paper. */
function subjectGroups(drafts: DraftItem[]): { title: string; drafts: DraftItem[] }[] {
  const groups: { title: string; drafts: DraftItem[] }[] = []
  for (const d of drafts) {
    const title = d.section.split('\n')[0].trim()
    const last = groups[groups.length - 1]
    if (last && last.title === title) last.drafts.push(d)
    else groups.push({ title, drafts: [d] })
  }
  return groups
}
