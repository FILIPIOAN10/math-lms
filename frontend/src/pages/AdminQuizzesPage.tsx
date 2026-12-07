import { Page } from '@/components/Page'
import { Fragment, useEffect, useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { ErrorState } from '@/components/ErrorState'
import { ShuffleSwitches } from '@/components/ShuffleSwitches'
import { ImportItemsDialog } from '@/components/ImportItemsDialog'
import { PageHeader } from '@/components/PageHeader'
import { FilterBar, FilterSelect, NoMatches } from '@/components/FilterBar'
import { PrintTestDialog } from '@/components/PrintTestDialog'
import { StartLiveDialog } from '@/components/StartLiveDialog'
import { ListCard, ListRow } from '@/components/ListCard'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { TemplatePickerDialog } from '@/components/TemplatePickerDialog'
import { BankImportDialog } from '@/components/BankImportDialog'
import { TestsTabs } from '@/components/TestsTabs'
import { PublishDialog } from '@/components/PublishDialog'
import { SectionHeadingView } from '@/components/SectionHeadingView'
import { numberItems } from '@/lib/sections'
import { useConfirm } from '@/components/useConfirm'
import {
  addQuizItem,
  copyQuiz,
  saveQuizAsTemplate,
  createQuiz,
  deleteQuiz,
  deleteQuizItem,
  restoreQuizItem,
  duplicateQuizItem,
  getAiImportSettings,
  getAiGradingSettings,
  getTutorSettings,
  getQuiz,
  getQuizActivity,
  attemptsInProgress,
  handedInAttempts,
  listChapterOptions,
  listClasses,
  listQuizSummaries,
  listQuizzes,
  moveQuizItem,
  removeQuestionImage,
  setQuizPublished,
  updateQuiz,
  updateQuizItem,
  uploadQuestionImage,
  type QuizDetail,
  type ChapterOption,
  type QuizItemDto,
  type QuizListSummary,
  type QuizSummary,
  type SchoolClass,
  listEnChapters,
  type EnChapterSummary,
  listSharedQuizIds,
  setQuizSharing,
} from '@/lib/api'
import { SchoolQuizzesDialog } from '@/components/SchoolQuizzesDialog'
import { EnChapterSuggestionsDialog } from '@/components/EnChapterSuggestionsDialog'
import { BaremDialog } from '@/components/BaremDialog'
import { attemptsLabel } from '@/lib/attempts'
import { formatDate, roCount } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { undoToast } from '@/lib/undo'
import { toast } from '@/lib/toast'
import { formatGrade, GRADE_TEXT, gradeBand } from '@/lib/grades'
import { FILTER_FROM, matchesQuery } from '@/lib/search'
import { shrinkImage } from '@/lib/image'
import { cn } from '@/lib/utils'
import { LoadingCards } from '@/components/LoadingCards'
import { useCached } from '@/lib/useCached'
import { ATTEMPT_CHOICES, QuizDialog } from '@/components/quiz/QuizDialog'
import { ItemDialog } from '@/components/quiz/ItemDialog'
import { ItemCard } from '@/components/quiz/ItemCard'

// The question dialog lives in components/quiz; re-exported for the code that still imports it from here.
export { ItemDialog } from '@/components/quiz/ItemDialog'
export type { ImageChange } from '@/components/quiz/ItemDialog'

/** Whether two questions sit under the same heading: one moves only inside its own section. */
const sameSection = (a: QuizItemDto | undefined, b: QuizItemDto | undefined) =>
  a !== undefined && b !== undefined && (a.section ?? null) === (b.section ?? null)

/** The dialog open on the page: a test's details (`quiz` absent = a new test) or a question (`item` absent = a new one). */
type Open = { kind: 'quiz'; quiz?: QuizSummary } | { kind: 'item'; item?: QuizItemDto } | null

/** What just happened, said in words; `warn` = it only partly worked (amber, no tick). */
interface Notice { text: string; homework: boolean; warn?: boolean }

/** The confirmation after "Publică": what happened, and the way to the homework when one was given. */
function PublishedNotice({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  return (
    <div role="status" className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
      notice.warn
        ? 'border-warning/40 bg-warning/10 text-warning-foreground'
        : 'border-success/40 bg-success/10 text-success-foreground'}`}>
      <span>{notice.warn ? '⚠' : '✓'} {notice.text}</span>
      <span className="flex items-center gap-3">
        {notice.homework && <Link to="/admin/assignments" className="font-medium underline-offset-4 hover:underline">Vezi tema</Link>}
        <button type="button" onClick={onClose} aria-label="Închide mesajul" className="text-lg leading-none">×</button>
      </span>
    </div>
  )
}

const statusBadge = (status: QuizSummary['status']) =>
  `rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${
    status === 'PUBLISHED'
      ? 'bg-success/15 text-success-foreground'
      : 'bg-warning/15 text-warning-foreground'
  }`

/**
 * The teacher's quizzes. The list (`/admin/quizzes`) shows each quiz with ONE main action - "Dă ca temă" once it is
 * published, "Publică" while it is a draft - and the rest in a "⋯" menu. The builder has its own address
 * (`/admin/quizzes/:quizId`), so Back, refresh and a bookmark all land on the same quiz.
 */
export function AdminQuizzesPage() {
  const { quizId: quizIdParam } = useParams<{ quizId?: string }>()
  const quizId = quizIdParam === undefined ? null : Number(quizIdParam)
  const navigate = useNavigate()
  const { confirm, dialog: confirmDialog } = useConfirm()

  // The list shows at once on the way back to it, then refreshes (lib/useCached).
  const quizList = useCached('teacher:quizzes', listQuizzes)
  const quizzes = quizList.data ?? []
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [classFilter, setClassFilter] = useState('')
  // The numbers on each row; a row simply shows none if they could not be loaded.
  const [summaries, setSummaries] = useState<Record<number, QuizListSummary>>({})
  const [classes, setClasses] = useState<SchoolClass[]>([])
  const [printing, setPrinting] = useState<{ id: number; title: string; schoolClassId: number | null } | null>(null)
  // 7.5: which of the tests are shared with the school, and the colleagues' shared tests
  const [sharedIds, setSharedIds] = useState<Set<number>>(new Set())
  const [schoolOpen, setSchoolOpen] = useState(false)
  // "Test nou": one button, then how to start it.
  const [choosingStart, setChoosingStart] = useState(false)
  // Tests ticked on the left of the list, for one delete of several.
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [goingLive, setGoingLive] = useState<{ id: number; title: string; schoolClassId: number | null } | null>(null)
  const [chapters, setChapters] = useState<ChapterOption[]>([])
  const [enChapters, setEnChapters] = useState<EnChapterSummary[]>([])
  const [loadedQuiz, setQuiz] = useState<QuizDetail | null>(null)
  const [loadError, setLoadError] = useState<{ id: number; message: string } | null>(null)
  const loading = quizList.data === null && quizList.error === null
  const [error, setError] = useState<string | null>(null)
  const [classesError, setListError] = useState<string | null>(null)
  const listError = classesError ?? (quizList.data === null && quizList.error !== null ? errorMessage(quizList.error) : null)
  // One dialog at a time: the test's details, or a question (none = a new one).
  const [dialog, setDialog] = useState<Open>(null)
  const [importing, setImporting] = useState(false)
  // "Sugerează capitolele (AI)": EN chapter proposals for this test's questions (stage 3).
  const [suggesting, setSuggesting] = useState(false)
  // "Publică" opens a dialog that can give the quiz as homework in the same step (T3).
  const [publishing, setPublishing] = useState<{ id: number; title: string; classId: number | null } | null>(null)
  // What just happened, said in words: "published and given as homework to Clasa a 8-a, due …".
  // It can also come with the page: "Creează și dă ca temă" on the AI import lands here with what it did.
  const location = useLocation()
  const [pickingTemplate, setPickingTemplate] = useState(false)
  const [bankOpen, setBankOpen] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(() => (location.state as { notice?: Notice } | null)?.notice ?? null)
  useEffect(() => {
    // said once: a reload or coming back later does not say it again
    if ((location.state as { notice?: Notice } | null)?.notice) navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])
  // Faza 3: the "Din poze (AI)" button only where the server has the reader switched on.
  const [aiImportOn, setAiImportOn] = useState(false)
  // "Barem din poze (AI)": only where the server has the barem reader (and the AI grading) switched on.
  const [aiGradingOn, setAiGradingOn] = useState(false)
  const [readingBarem, setReadingBarem] = useState(false)
  // "Sugerează indicii (AI)" in the question editor: only where the server has the tutor switched on.
  const [tutorOn, setTutorOn] = useState(false)

  const loadSummaries = () =>
    listQuizSummaries()
      .then((list) => setSummaries(Object.fromEntries(list.map((row) => [row.quizId, row]))))
      .catch(() => undefined)

  useEffect(() => {
    void loadSummaries()
    listClasses()
      .then(setClasses)
      .catch((e) => setListError(errorMessage(e)))
    listChapterOptions()
      .then(setChapters)
      .catch(() => undefined) // only the chapter choice is missing without it
    listEnChapters()
      .then(setEnChapters)
      .catch(() => undefined) // only the EN chapter choice is missing without it
    getAiImportSettings()
      .then((s) => setAiImportOn(s.enabled))
      .catch(() => undefined) // the button just stays hidden
    getAiGradingSettings()
      .then((s) => setAiGradingOn(s.enabled))
      .catch(() => undefined) // the button just stays hidden
    getTutorSettings()
      .then((s) => setTutorOn(s.enabled))
      .catch(() => undefined) // the button just stays hidden
  }, [])

  // The builder follows the address. What is shown is derived from it, so a quiz loaded for an earlier address never
  // flashes up while the next one loads.
  useEffect(() => {
    if (quizId === null) return
    let cancelled = false
    getQuiz(quizId)
      .then((q) => !cancelled && setQuiz(q))
      .catch((e) => !cancelled && setLoadError({ id: quizId, message: errorMessage(e) }))
    return () => {
      cancelled = true
    }
  }, [quizId])
  const quiz = loadedQuiz !== null && loadedQuiz.id === quizId ? loadedQuiz : null
  // Grile still waiting for their right answer (read from photos, the barem not applied yet), by their number.
  const unanswered = quiz
    ? numberItems(quiz.items)
      .filter(({ item }) => item.type === 'SINGLE_CHOICE' && !item.options.some((o) => o.correct))
      .map(({ label }) => label)
    : []
  const filtering = query.trim() !== '' || statusFilter !== '' || classFilter !== ''
  const classNames = [...new Set(quizzes.map((q) => q.schoolClassName).filter((n): n is string => n !== null))]
    .sort((a, b) => a.localeCompare(b, 'ro', { numeric: true }))
  const visibleQuizzes = quizzes.filter((q) =>
    matchesQuery(query, q.title, q.schoolClassName, q.description)
    && (statusFilter === '' || q.status === statusFilter)
    && (classFilter === '' || q.schoolClassName === classFilter))
  // Only the ticked tests the filters still show: a hidden one is never deleted unseen.
  const selectedQuizzes = visibleQuizzes.filter((q) => selected.has(q.id))
  const allSelected = visibleQuizzes.length > 0 && selectedQuizzes.length === visibleQuizzes.length
  const toggleSelected = (id: number) => setSelected((old) => {
    const next = new Set(old)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const clearFilters = () => {
    setQuery('')
    setStatusFilter('')
    setClassFilter('')
  }
  const quizError = loadError !== null && loadError.id === quizId && quiz === null ? loadError.message : null
  // The editor's AI helpers, each only where the server has it on; they need questions to work on.
  const aiTools: RowMenuItem[] = quiz && quiz.items.length > 0 ? [
    ...(aiImportOn && enChapters.length > 0 ? [{ label: 'Sugerează capitolele (AI)', onClick: () => setSuggesting(true) }] : []),
    ...(aiGradingOn ? [{ label: 'Barem din poze (AI)', onClick: () => setReadingBarem(true) }] : []),
  ] : []

  const reloadList = () => Promise.all([quizList.reload(), loadSummaries()])

  useEffect(() => {
    // (through a resolved promise: a missing answer - an older server - just means nothing is shared)
    Promise.resolve().then(() => listSharedQuizIds()).then((ids) => setSharedIds(new Set(ids ?? []))).catch(() => setSharedIds(new Set()))
  }, [])

  /** 7.5: only the author can share; anyone else gets the server's 404, shown as a plain sentence. */
  async function toggleSharing(q: { id: number; title: string }) {
    const shared = !sharedIds.has(q.id)
    setError(null)
    try {
      await setQuizSharing(q.id, shared)
      setSharedIds((prev) => {
        const next = new Set(prev)
        if (shared) next.add(q.id)
        else next.delete(q.id)
        return next
      })
      toast({ message: shared ? `„${q.title}” e partajat cu școala.` : `„${q.title}” nu mai e partajat.`, tone: 'success' })
    } catch (e) {
      const message = errorMessage(e)
      setError(/404|nu există/i.test(message) ? 'Doar autorul testului îl poate partaja cu școala.' : message)
    }
  }
  const chapterTitle = (id: number | null) => (id === null ? null : chapters.find((c) => c.id === id)?.title ?? null)
  /** The EN chapter a question sends students to: the teacher's choice, else the default for its place. */
  const enChapterOf = (item: QuizItemDto) => {
    const id = item.enChapterId ?? item.enChapterAuto ?? null
    return id === null ? null : enChapters.find((c) => c.id === id) ?? null
  }
  // A question of a class quiz may only use that class's chapters.
  const quizClassId = quiz ? quizzes.find((q) => q.id === quiz.id)?.schoolClassId ?? null : null
  const chaptersForQuiz = quizClassId === null ? chapters : chapters.filter((c) => c.schoolClassId === quizClassId)
  const reloadQuiz = (id: number) => getQuiz(id).then(setQuiz)
  const openBuilder = (id: number) => navigate(`/admin/quizzes/${id}`)

  /** Asks first, with what it interrupts counted now; without the count the question is still asked. */
  async function unpublish(q: QuizSummary | QuizDetail) {
    setError(null)
    const activity = await getQuizActivity(q.id).catch(() => null)
    const yes = await confirm({
      title: `Depublici „${q.title}”?`,
      body: (
        <span className="block space-y-2">
          <span className="block">Elevii nu îl mai pot începe și nu îl mai văd în listă.</span>
          {activity !== null && activity.studentsWriting > 0 && (
            <span className="block font-medium">
              {roCount(activity.studentsWriting, 'elev lucrează', 'elevi lucrează')} acum la el: cine are pagina deschisă
              poate preda, dar cine iese nu mai poate reveni până îl publici din nou.
            </span>
          )}
          {activity !== null && activity.homeworkClasses > 0 && (
            <span className="block">Tema dată pe acest test dispare de la elevi până îl publici din nou.</span>
          )}
        </span>
      ),
      confirmLabel: 'Depublică',
      destructive: true,
    })
    if (!yes) return
    try {
      await setQuizPublished(q.id, false)
      await reloadList()
      if (quiz && quiz.id === q.id) await reloadQuiz(q.id)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  /** Variant B of a test, or the editable version of one students already took (its own items are frozen). */
  async function duplicate(q: { id: number }) {
    setError(null)
    try {
      const copy = await copyQuiz(q.id)
      await reloadList()
      openBuilder(copy.id)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  /** 4.1: a copy kept as a template; the test stays as it is. */
  async function keepAsTemplate(q: { id: number; title: string }) {
    setError(null)
    try {
      await saveQuizAsTemplate(q.id)
      toast({ message: `„${q.title}” e salvat ca șablon. Îl găsești la „Din șablon”.`, tone: 'success' })
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function removeQuiz(q: QuizSummary) {
    const yes = await confirm({
      title: `Ștergi testul „${q.title}”?`,
      body: 'Se șterg și întrebările lui, și încercările începute de elevi dar nepredate. Dacă elevii l-au predat deja, '
        + 'te mai întreb o dată înainte să șterg și notele; unul pe care îl lucrează acum se depublică întâi.',
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!yes) return
    setError(null)
    try {
      await deleteQuiz(q.id)
      await reloadList()
    } catch (e) {
      const handedIn = handedInAttempts(e)
      if (handedIn === null) {
        setError(errorMessage(e))
        return
      }
      await removeWithResults(q, handedIn)
    }
  }

  /**
   * Deletes the ticked tests after one question. Those students already handed in are kept back and named in a second,
   * explicit question, because their grades would go too.
   */
  async function removeSelected() {
    const chosen = selectedQuizzes
    if (chosen.length === 0) return
    const yes = await confirm({
      title: `Ștergi ${roCount(chosen.length, 'test', 'teste')}?`,
      body: (
        <>
          <ul className="mb-2 list-disc pl-5">{chosen.map((q) => <li key={q.id}>{q.title}</li>)}</ul>
          Se șterg și întrebările lor, și încercările începute de elevi dar nepredate. Dacă elevii au predat deja vreunul,
          te mai întreb o dată înainte să șterg și notele.
        </>
      ),
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!yes) return
    setError(null)
    const handedIn: { quiz: QuizSummary; attempts: number }[] = []
    const beingWritten: { quiz: QuizSummary; attempts: number }[] = []
    const failures: string[] = []
    const tryDelete = async (q: QuizSummary) => {
      try {
        await deleteQuiz(q.id)
      } catch (e) {
        const graded = handedInAttempts(e)
        const open = attemptsInProgress(e)
        if (graded !== null) handedIn.push({ quiz: q, attempts: graded })
        else if (open !== null) beingWritten.push({ quiz: q, attempts: open })
        else failures.push(`${q.title}: ${errorMessage(e)}`)
      }
    }
    for (const q of chosen) await tryDelete(q)
    // Published tests students are writing right now: unpublished first, after their own question.
    if (beingWritten.length > 0) {
      const one = beingWritten.length === 1
      const unpublishFirst = await confirm({
        title: `Elevii lucrează acum la ${roCount(beingWritten.length, 'test', 'teste')}. ${one ? 'Îl depublic și îl șterg' : 'Le depublic și le șterg'}?`,
        body: (
          <>
            <ul className="mb-2 list-disc pl-5">
              {beingWritten.map(({ quiz: q, attempts }) => <li key={q.id}>{q.title}: {roCount(attempts, 'încercare începută', 'încercări începute')}</li>)}
            </ul>
            Elevii care le lucrează acum nu le mai pot preda: încercările neterminate se șterg odată cu testul.
          </>
        ),
        confirmLabel: 'Depublică și șterge',
        destructive: true,
      })
      if (unpublishFirst) {
        for (const { quiz: q } of beingWritten) {
          try {
            await setQuizPublished(q.id, false)
          } catch (e) {
            failures.push(`${q.title}: ${errorMessage(e)}`)
            continue
          }
          await tryDelete(q)
        }
      }
    }
    if (handedIn.length > 0) {
      const withGrades = await confirm({
        title: 'Ștergi și testele predate, cu tot cu note?',
        body: (
          <>
            <ul className="mb-2 list-disc pl-5">
              {handedIn.map(({ quiz: q, attempts }) => <li key={q.id}>{q.title}: {roCount(attempts, 'încercare predată', 'încercări predate')}</li>)}
            </ul>
            Dacă continui, se șterg definitiv și răspunsurile, notele și pozele elevilor de la aceste teste. Nu se poate anula.
          </>
        ),
        confirmLabel: 'Șterge și notele',
        destructive: true,
      })
      if (withGrades) {
        for (const { quiz: q } of handedIn) {
          try {
            await deleteQuiz(q.id, true)
          } catch (e) {
            failures.push(`${q.title}: ${errorMessage(e)}`)
          }
        }
      }
    }
    setSelected(new Set())
    if (failures.length > 0) setError(failures.join(' · '))
    await reloadList()
  }

  /** The second, explicit question: the grades students already got on this test go too, for good. */
  async function removeWithResults(q: QuizSummary, handedIn: number) {
    const yes = await confirm({
      title: `Ștergi testul „${q.title}” cu tot cu note?`,
      body: `Elevii au predat deja ${roCount(handedIn, 'încercare', 'încercări')}. Dacă continui, se șterg definitiv `
        + 'și răspunsurile, notele și pozele lor de la acest test. Nu se poate anula.',
      confirmLabel: 'Șterge și notele',
      destructive: true,
    })
    if (!yes) return
    try {
      await deleteQuiz(q.id, true)
      await reloadList()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  /** 3.6: no question asked - gone at once, with "Anulează" for 8 seconds (the server keeps it 10 minutes). */
  async function removeItem(item: QuizItemDto, number: string) {
    if (!quiz) return
    const quizId = quiz.id
    setError(null)
    setQuiz((q) => (q && q.id === quizId ? { ...q, items: q.items.filter((i) => i.id !== item.id) } : q))
    try {
      await deleteQuizItem(item.id)
    } catch (e) {
      setError(errorMessage(e))
      await reloadQuiz(quizId).catch(() => undefined)
      return
    }
    undoToast(`Întrebarea ${number} a fost ștearsă.`, async () => {
      await restoreQuizItem(item.id)
      await reloadQuiz(quizId)
    }, `item-deleted-${item.id}`)
    await reloadQuiz(quizId).catch(() => undefined)
  }

  async function moveItem(item: QuizItemDto, up: boolean) {
    if (!quiz) return
    setError(null)
    try {
      await moveQuizItem(item.id, up)
      await reloadQuiz(quiz.id)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function duplicateItem(item: QuizItemDto) {
    if (!quiz) return
    setError(null)
    try {
      await duplicateQuizItem(item.id)
      await reloadQuiz(quiz.id)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <>
      <Page width="work">
        {quizId !== null ? (
          /* ----- Builder ----- */
          quizError ? (
            <>
              <PageHeader title="Test" breadcrumbs={[{ label: 'Teste', to: '/admin/quizzes' }, { label: 'Test' }]} />
              <ErrorState message={quizError} />
              <Link to="/admin/quizzes" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                Înapoi la teste
              </Link>
            </>
          ) : !quiz ? (
            <LoadingCards />
          ) : (
            <div className="space-y-4">
              <PageHeader
                title={quiz.title}
                breadcrumbs={[{ label: 'Teste', to: '/admin/quizzes' }, { label: quiz.title }]}
                description={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={statusBadge(quiz.status)}>{quiz.status === 'PUBLISHED' ? 'Publicat' : 'Ciornă'}</span>
                    <span data-testid="quiz-total">
                      {roCount(quiz.items.length, 'întrebare', 'întrebări')} · Total: {quiz.items.reduce((sum, item) => sum + item.points, 0)} p
                    </span>
                    <span>· Capitol: {chapterTitle(quiz.chapterId) ?? 'niciunul'}</span>
                  </span>
                }
                actions={
                  <>
                    {quiz.status !== 'PUBLISHED' && (
                      <Button size="sm" variant="outline"
                              onClick={() => setPublishing({ id: quiz.id, title: quiz.title, classId: quizClassId })}
                              disabled={quiz.items.length === 0}
                              title={quiz.items.length === 0 ? 'Adaugă cel puțin o întrebare înainte să publici' : undefined}>
                        Publică
                      </Button>
                    )}
                    {/* On the toolbar only while the test is empty; once its questions are in, it waits in „…”. */}
                    {quiz.items.length === 0 && (
                      <Button size="sm" variant="outline" onClick={() => setImporting(true)} disabled={quiz.taken}>Importă din text</Button>
                    )}
                    {aiTools.length > 0 && <RowMenu label="Instrumente AI" text="Instrumente AI" items={aiTools} />}
                    <Button size="sm" variant="outline" onClick={() => setBankOpen(true)} disabled={quiz.taken}>Din bancă</Button>
                    <Button size="sm" onClick={() => setDialog({ kind: 'item' })} disabled={quiz.taken}>Adaugă întrebare</Button>
                    {/* Depublică interrupts students: never the first button, and it asks before doing anything. */}
                    <RowMenu
                      label={`Mai multe acțiuni pentru ${quiz.title}`}
                      items={[
                        { label: 'Vezi ca elev', to: `/admin/quizzes/${quiz.id}/preview` },
                        // A test students took takes no new questions (the server refuses them).
                        ...(quiz.items.length > 0 && !quiz.taken
                          ? [{ label: 'Importă din text', onClick: () => setImporting(true) }]
                          : []),
                        ...(quiz.status === 'PUBLISHED'
                          ? [{ label: 'Depublică', destructive: true, onClick: () => void unpublish(quiz) }]
                          : []),
                      ]}
                    />
                  </>
                }
              />

              {notice && <PublishedNotice notice={notice} onClose={() => setNotice(null)} />}
              {quiz.items.length > 1 && <ShuffleSwitches key={quiz.id} quizId={quiz.id} />}
              {quiz.taken && (
                <div data-testid="quiz-taken"
                     className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                  <p className="min-w-0 flex-1 basis-56">
                    Elevii au dat deja acest test, așa că nu mai poți adăuga sau șterge întrebări și nici schimba punctajele.
                    Poți corecta doar textele, cu „Editează”.
                  </p>
                  <Button size="sm" onClick={() => void duplicate(quiz)}>Copiază și editează</Button>
                </div>
              )}
              {unanswered.length > 0 && (
                <div data-testid="unanswered-grile"
                     className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                  <p>
                    {unanswered.length === 1 ? '1 grilă nu are' : `${unanswered.length} grile nu au`} încă răspunsul corect:{' '}
                    {unanswered.join(', ')}. Testul nu se poate publica până atunci.
                  </p>
                  {aiGradingOn && (
                    <Button size="sm" onClick={() => setReadingBarem(true)}>Barem din poze (AI)</Button>
                  )}
                </div>
              )}
              {error && <p className="text-sm text-destructive">{error}</p>}

              {quiz.items.length === 0 ? (
                <EmptyState text={EMPTY.teacher.noQuestions} />
              ) : (
                <div className="space-y-2">
                  {numberItems(quiz.items).map(({ item, label, local, heading }, index) => (
                    <Fragment key={item.id}>
                    {heading && <SectionHeadingView heading={heading} />}
                    <ItemCard
                      item={item}
                      label={label}
                      local={local}
                      chapterTitle={item.chapterId === null ? null : chapterTitle(item.chapterId)}
                      enChapter={enChapterOf(item) ?? null}
                      onEdit={() => setDialog({ kind: 'item', item })}
                      menu={quiz.taken ? [] : [
                        ...(sameSection(quiz.items[index - 1], item)
                          ? [{ label: 'Mută mai sus', onClick: () => void moveItem(item, true) }]
                          : []),
                        ...(sameSection(item, quiz.items[index + 1])
                          ? [{ label: 'Mută mai jos', onClick: () => void moveItem(item, false) }]
                          : []),
                        { label: 'Duplică', onClick: () => void duplicateItem(item) },
                        { label: 'Șterge întrebarea', destructive: true, onClick: () => void removeItem(item, label) },
                      ]}
                    />
                    </Fragment>
                  ))}
                </div>
              )}
            </div>
          )
        ) : (
          /* ----- List ----- */
          <>
            <PageHeader
              title="Teste"
              description="Creează teste, publică-le și dă-le ca temă. Deschide un test ca să-i adaugi întrebări."
              actions={
                <Button size="sm" onClick={() => setChoosingStart(true)}>Test nou</Button>
              }
            />
            <TestsTabs current="quizzes" />
            {notice && <PublishedNotice notice={notice} onClose={() => setNotice(null)} />}
            {listError && <ErrorState message={listError} />}
            {error && <p className="text-sm text-destructive">{error}</p>}
            {loading && <ListCard label="Teste" loading />}
            {!loading && !listError && quizzes.length === 0 && <EmptyState text={EMPTY.teacher.noQuizzes} />}
            {quizzes.length >= FILTER_FROM && (
              <FilterBar
                label="Caută test sau clasă"
                search={query}
                onSearch={setQuery}
                active={filtering}
                onClear={clearFilters}
                shown={visibleQuizzes.length}
                total={quizzes.length}
              >
                <FilterSelect
                  label="Stare"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[{ value: '', label: 'Toate' }, { value: 'PUBLISHED', label: 'Publicate' }, { value: 'DRAFT', label: 'Ciorne' }]}
                />
                {classNames.length > 0 && (
                  <FilterSelect
                    label="Clasa"
                    value={classFilter}
                    onChange={setClassFilter}
                    options={[{ value: '', label: 'Toate clasele' }, ...classNames.map((name) => ({ value: name, label: name }))]}
                  />
                )}
              </FilterBar>
            )}
            {quizzes.length > 0 && visibleQuizzes.length === 0 && <NoMatches onClear={clearFilters} />}
            {visibleQuizzes.length > 0 && (
              <div className="flex min-h-9 flex-wrap items-center gap-3 px-4 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(visibleQuizzes.map((q) => q.id)))}
                  />
                  <span>Selectează toate</span>
                </label>
                {selectedQuizzes.length > 0 && (
                  <>
                    <span className="text-muted-foreground">{roCount(selectedQuizzes.length, 'test selectat', 'teste selectate')}</span>
                    <Button size="sm" variant="destructive" onClick={() => void removeSelected()}>Șterge selectate</Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Deselectează</Button>
                  </>
                )}
              </div>
            )}
            {visibleQuizzes.length > 0 && (
              <ListCard label="Teste">
                {visibleQuizzes.map((q) => (
                  <ListRow key={q.id} data-testid="quiz-row">
                    <input
                      type="checkbox"
                      aria-label={`Selectează ${q.title}`}
                      className="mt-1 size-4 shrink-0 self-start accent-primary"
                      checked={selected.has(q.id)}
                      onChange={() => toggleSelected(q.id)}
                    />
                    <div className="min-w-0 flex-1 basis-56 space-y-0.5">
                      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <Link to={`/admin/quizzes/${q.id}`} className="truncate font-medium hover:underline">
                          {q.title}
                        </Link>
                        <span className={statusBadge(q.status)}>{q.status === 'PUBLISHED' ? 'Publicat' : 'Ciornă'}</span>
                        {/* A wrong key marks every paper wrong: the warning sits on the row, not only on Statistici. */}
                        {(summaries[q.id]?.toCheck ?? 0) > 0 && (
                          <Link
                            to={`/admin/quizzes/${q.id}/stats`}
                            data-testid="quiz-to-check"
                            className="rounded-md bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground hover:underline"
                          >
                            {roCount(summaries[q.id].toCheck, 'răspuns', 'răspunsuri')} de verificat
                          </Link>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted-foreground" data-testid="quiz-audience">
                        {q.schoolClassName ? `Clasa: ${q.schoolClassName}` : 'Toți elevii'}
                        {q.timeLimitMinutes !== null && ` · ⏱ ${q.timeLimitMinutes} min`}
                        {` · ${attemptsLabel(q.maxAttempts)}`}
                        {q.practiceAllowed && ' · exersare permisă'}
                      </p>
                      {q.description && <p className="truncate text-sm text-muted-foreground">{q.description}</p>}
                      {summaries[q.id] && <QuizRowNumbers summary={summaries[q.id]} />}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {(q.status === 'PUBLISHED' || (summaries[q.id]?.papers ?? 0) > 0) && (
                        <Link
                          to={`/admin/quizzes/${q.id}/stats`}
                          data-testid="quiz-stats"
                          className={buttonVariants({ size: 'sm', variant: 'ghost' })}
                        >
                          Statistici
                        </Link>
                      )}
                      {q.status === 'PUBLISHED' ? (
                        <Link to={`/admin/assignments?quizId=${q.id}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                          Dă ca temă
                        </Link>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => setPublishing({ id: q.id, title: q.title, classId: q.schoolClassId })}>
                          Publică
                        </Button>
                      )}
                      <RowMenu
                        label={`Mai multe acțiuni pentru ${q.title}`}
                        items={[
                          { label: 'Editează detaliile', onClick: () => setDialog({ kind: 'quiz', quiz: q }) },
                          { label: 'Copiază', onClick: () => void duplicate(q) },
                          { label: 'Salvează ca șablon', onClick: () => void keepAsTemplate(q) },
                          { label: 'Tipărește', onClick: () => setPrinting({ id: q.id, title: q.title, schoolClassId: q.schoolClassId }) },
                          { label: sharedIds.has(q.id) ? 'Nu mai partaja cu școala' : 'Partajează cu școala', onClick: () => void toggleSharing(q) },
                          { label: 'Pornește la clasă', onClick: () => setGoingLive({ id: q.id, title: q.title, schoolClassId: q.schoolClassId }) },
                          ...(q.status === 'PUBLISHED' ? [{ label: 'Depublică', onClick: () => void unpublish(q) }] : []),
                          { label: 'Șterge', onClick: () => void removeQuiz(q), destructive: true },
                        ]}
                      />
                    </div>
                  </ListRow>
                ))}
              </ListCard>
            )}
          </>
        )}
      </Page>

      {confirmDialog}

      {bankOpen && quiz && (
        <BankImportDialog
          open
          onClose={() => setBankOpen(false)}
          quizId={quiz.id}
          onAdded={async (added) => {
            toast({ message: added === 1 ? 'O întrebare adăugată din bancă.' : `${added} întrebări adăugate din bancă.`, tone: 'success' })
            await reloadQuiz(quiz.id)
          }}
        />
      )}

      {printing && <PrintTestDialog open onClose={() => setPrinting(null)} quiz={printing} classes={classes} />}
      <NewTestDialog open={choosingStart} onOpenChange={setChoosingStart} fromPhotos={aiImportOn}
                     onBlank={() => setDialog({ kind: 'quiz' })} onTemplate={() => setPickingTemplate(true)}
                     onSchool={() => setSchoolOpen(true)} />
      {schoolOpen && <SchoolQuizzesDialog onClose={() => setSchoolOpen(false)} onCopy={async (sq) => { await duplicate(sq); setSchoolOpen(false) }} />}
      {goingLive && <StartLiveDialog open onClose={() => setGoingLive(null)} quiz={goingLive} classes={classes} />}

      {pickingTemplate && (
        <TemplatePickerDialog
          open
          onClose={() => setPickingTemplate(false)}
          classes={classes}
          onCreated={(created) => {
            setPickingTemplate(false)
            void reloadList()
            openBuilder(created.id)
          }}
        />
      )}

      {dialog?.kind === 'quiz' && (
        <QuizDialog
          open
          onClose={() => setDialog(null)}
          initialTitle={dialog.quiz?.title ?? ''}
          initialDescription={dialog.quiz?.description ?? ''}
          initialClassId={dialog.quiz?.schoolClassId ?? null}
          initialTimeLimit={dialog.quiz?.timeLimitMinutes ?? null}
          initialPracticeAllowed={dialog.quiz?.practiceAllowed ?? false}
          initialMaxAttempts={dialog.quiz ? dialog.quiz.maxAttempts : ATTEMPT_CHOICES[0]}
          initialChapterId={dialog.quiz?.chapterId ?? null}
          classes={classes}
          chapters={chapters}
          onSubmit={async (input) => {
            if (dialog.quiz) {
              await updateQuiz(dialog.quiz.id, input)
              await reloadList()
            } else {
              const created = await createQuiz(input)
              await reloadList()
              openBuilder(created.id) // a new quiz has no items yet: go straight to adding them
            }
          }}
        />
      )}

      {publishing && (
        <PublishDialog
          open
          onClose={() => setPublishing(null)}
          quiz={publishing}
          quizClassId={publishing.classId}
          classes={classes}
          onPublished={async (assigned) => {
            setNotice(assigned
              ? {
                  text: `„${publishing.title}” e publicat și dat ca temă clasei ${assigned.schoolClassName}, termen ${formatDate(assigned.dueAt)}.`,
                  homework: true,
                }
              : { text: `„${publishing.title}” e publicat — elevii îl văd la „Testele mele”.`, homework: false })
            if (!assigned) {
              // 3.6: a publish without homework can be taken back while nobody has started it.
              const published = publishing
              undoToast(`„${published.title}” e publicat.`, async () => {
                const activity = await getQuizActivity(published.id)
                if (activity.studentsWriting > 0) {
                  toast({ message: 'Un elev a început deja testul: nu mai poate fi anulat. Folosește „Depublică”.', tone: 'warning' })
                  return
                }
                await setQuizPublished(published.id, false)
                setNotice(null)
                await reloadList()
                if (quiz && quiz.id === published.id) await reloadQuiz(published.id)
              }, `published-${published.id}`)
            }
            await reloadList()
            if (quiz && quiz.id === publishing.id) await reloadQuiz(quiz.id)
          }}
        />
      )}

      {dialog?.kind === 'item' && quiz && (
        <ItemDialog
          open
          onClose={() => setDialog(null)}
          initial={dialog.item ?? null}
          chapters={chaptersForQuiz}
          enChapters={enChapters}
          quizChapterTitle={chapterTitle(quiz.chapterId)}
          defaultSection={quiz.items.at(-1)?.section ?? null}
          tutorOn={tutorOn}
          typeEditable={quiz.status !== 'PUBLISHED' && !quiz.taken}
          onSubmit={async (input, image) => {
            const saved = dialog.item
              ? await updateQuizItem(dialog.item.id, input)
              : await addQuizItem(quiz.id, { ...input, position: quiz.items.length }) // new items go to the end
            try {
              if (image instanceof File) {
                await uploadQuestionImage(saved.id, await shrinkImage(image, 1600))
              } else if (image === 'remove') {
                await removeQuestionImage(saved.id)
              }
            } catch (e) {
              // The question itself is saved: say so on the page instead of keeping the dialog (a retry would add it twice).
              setError(`Întrebarea a fost salvată, dar imaginea nu: ${errorMessage(e)} Deschide-o cu „Editează” și încearcă din nou.`)
            }
            await reloadQuiz(quiz.id)
          }}
        />
      )}

      {readingBarem && quiz && (
        <BaremDialog
          quizId={quiz.id}
          items={quiz.items}
          onClose={() => setReadingBarem(false)}
          onApplied={() => reloadQuiz(quiz.id)}
        />
      )}

      {suggesting && quiz && (
        <EnChapterSuggestionsDialog
          quizId={quiz.id}
          items={quiz.items}
          enChapters={enChapters}
          onClose={() => setSuggesting(false)}
          onApplied={() => reloadQuiz(quiz.id)}
        />
      )}

      {importing && quiz && (
        <ImportItemsDialog
          open
          onClose={() => setImporting(false)}
          onImport={async (items) => {
            let added = 0
            try {
              for (const item of items) {
                await addQuizItem(quiz.id, { ...item, position: quiz.items.length + added }) // after the existing items
                added++
              }
              return null
            } catch (e) {
              return `S-au adăugat ${added} din ${items.length}. ${errorMessage(e)}`
            } finally {
              await reloadQuiz(quiz.id)
            }
          }}
        />
      )}
    </>
  )
}

/** How a test is doing at a glance: its size, the papers handed in, their mean grade and the homework deadline. */
function QuizRowNumbers({ summary }: { summary: QuizListSummary }) {
  return (
    <p data-testid="quiz-numbers" className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
      <span>{roCount(summary.questions, 'întrebare', 'întrebări')}</span>
      <span>{roCount(summary.papers, 'lucrare', 'lucrări')}</span>
      {summary.average !== null && (
        <span>
          media{' '}
          <span className={cn('font-semibold tabular-nums', GRADE_TEXT[gradeBand(summary.average)])}>
            {formatGrade(summary.average)}
          </span>
        </span>
      )}
      {summary.dueAt && <span>Termen: {formatDate(summary.dueAt)}</span>}
    </p>
  )
}

/** The ways to start a test, in one place; the photo import first, where the server reads photos. */
function NewTestDialog({ open, onOpenChange, fromPhotos, onBlank, onTemplate, onSchool }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  fromPhotos: boolean
  onBlank: () => void
  onTemplate: () => void
  onSchool: () => void
}) {
  const choice = 'flex w-full flex-col items-start gap-0.5 rounded-lg border p-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
  const pick = (then: () => void) => () => { onOpenChange(false); then() }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Test nou" description="Cum vrei să-l începi?">
      <div className="space-y-2">
        {fromPhotos && (
          <Link to="/admin/quizzes/ai-import" className={choice}>
            <span className="font-medium">Din poze (AI)</span>
            <span className="text-sm text-muted-foreground">Fotografiezi paginile din culegere; AI-ul scrie întrebările, tu le verifici.</span>
          </Link>
        )}
        <button type="button" className={choice} onClick={pick(onBlank)}>
          <span className="font-medium">Test gol</span>
          <span className="text-sm text-muted-foreground">Scrii tu întrebările, una câte una.</span>
        </button>
        <button type="button" className={choice} onClick={pick(onTemplate)}>
          <span className="font-medium">Din șablon</span>
          <span className="text-sm text-muted-foreground">Pornești de la un test salvat ca șablon.</span>
        </button>
        <button type="button" className={choice} onClick={pick(onSchool)}>
          <span className="font-medium">Ale școlii</span>
          <span className="text-sm text-muted-foreground">Copiezi un test pus în comun de colegii din școală.</span>
        </button>
      </div>
      <div className="flex justify-end pt-3">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Anulează</Button>
      </div>
    </Dialog>
  )
}
