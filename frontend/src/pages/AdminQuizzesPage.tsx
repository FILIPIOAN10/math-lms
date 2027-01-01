import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { PageHeader } from '@/components/PageHeader'
import { PrintTestDialog } from '@/components/PrintTestDialog'
import { StartLiveDialog } from '@/components/StartLiveDialog'
import { TemplatePickerDialog } from '@/components/TemplatePickerDialog'
import { TestsTabs } from '@/components/TestsTabs'
import { PublishDialog } from '@/components/PublishDialog'
import { useConfirm } from '@/components/useConfirm'
import {
  createQuiz,
  getQuizActivity,
  setQuizPublished,
  updateQuiz,
  type QuizListSummary,
  type QuizSummary,
} from '@/lib/api'
import { SchoolQuizzesDialog } from '@/components/SchoolQuizzesDialog'
import { formatDate, roCount } from '@/lib/format'
import { earlierNote } from '@/lib/earlierQuestions'
import { errorMessage } from '@/lib/errors'
import { undoToast } from '@/lib/undo'
import { toast } from '@/lib/toast'
import { LoadingCards } from '@/components/LoadingCards'
import {
  quizQuery,
  useAiGradingOn,
  useAiImportOn,
  useChapterOptions,
  useClasses,
  useDifferentiated,
  useEnChapters,
  useQuiz,
  useQuizFolderList,
  useQuizSummaries,
  useQuizzes,
  useRefresh,
  useSharedQuizIds,
  useTutorOn,
} from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { folderAddress, folderPath } from '@/lib/quizFolders'
import { ATTEMPT_CHOICES, QuizDialog } from '@/components/quiz/QuizDialog'
import { NewTestDialog } from '@/components/quiz/NewTestDialog'
import { PublishSeveralDialog } from '@/components/quiz/PublishSeveralDialog'
import { QuizBuilder } from '@/components/quiz/QuizBuilder'
import { QuizList } from '@/components/quiz/QuizList'
import type { QuizRowActions } from '@/components/quiz/QuizRow'
import { useQuizActions } from '@/components/quiz/useQuizActions'
import { useQuizFolders } from '@/components/quiz/useQuizFolders'
import { useQuizListView } from '@/components/quiz/useQuizListView'
import { type Notice, PublishedNotice } from '@/components/quiz/PublishedNotice'

/**
 * The teacher's quizzes. The list (`/admin/quizzes`) shows each quiz with ONE main action - "Dă ca temă" once it is
 * published, "Publică" while it is a draft - and the rest in a "⋯" menu. The builder has its own address
 * (`/admin/quizzes/:quizId`), so Back, refresh and a bookmark all land on the same quiz.
 */
export function AdminQuizzesPage() {
  const { quizId: quizIdParam } = useParams<{ quizId?: string }>()
  const quizId = quizIdParam === undefined ? null : Number(quizIdParam)
  const navigate = useNavigate()
  const location = useLocation()
  const { confirm, dialog: confirmDialog } = useConfirm()

  // Everything below comes from the query cache (lib/queries): at once on the way back, then refreshed.
  const client = useAppQueryClient()
  const refresh = useRefresh()
  const quizList = useQuizzes()
  const quizzes = quizList.data ?? []
  // 7.2: the tests of a differentiated homework, one per student, are one row; waited for, so they never show apart
  // first. Without the list they simply stay apart.
  const differentiatedQuery = useDifferentiated()
  const differentiated = differentiatedQuery.data ?? []
  const summaries: Record<number, QuizListSummary> = Object.fromEntries(
    (useQuizSummaries().data ?? []).map((row) => [row.quizId, row]),
  )
  const classesQuery = useClasses()
  const classes = classesQuery.data ?? []
  const sharedIds = new Set(useSharedQuizIds().data ?? [])
  const chapters = useChapterOptions().data ?? [] // only the chapter choice is missing without it
  const enChapters = useEnChapters().data ?? [] // only the EN chapter choice is missing without it
  // The builder follows the address: each test has its own key, so an earlier one never flashes up.
  const quizResult = useQuiz(quizId)
  const quiz = quizResult.data ?? null
  // The filters and the ticks live here, not in the list: they are still there on the way back from a test.
  const folderList = useQuizFolderList()
  const folderData = folderList.data ?? { folders: [], tests: [] } // without them the list is as before: one long list
  // The open folder is in the address (?folder=3), so Back and a bookmark find it; one that is gone is the page itself.
  const openPath = quizId === null ? folderPath(folderData.folders, Number(new URLSearchParams(location.search).get('folder'))) : []
  const openFolder = openPath.at(-1) ?? null
  const view = useQuizListView(quizzes, summaries, folderData, openFolder?.id ?? null)
  const [printing, setPrinting] = useState<{ id: number; title: string; schoolClassId: number | null } | null>(null)
  // 7.5: which of the tests are shared with the school, and the colleagues' shared tests
  const [schoolOpen, setSchoolOpen] = useState(false)
  // "Test nou": one button, then how to start it.
  const [choosingStart, setChoosingStart] = useState(false)
  const [goingLive, setGoingLive] = useState<{ id: number; title: string; schoolClassId: number | null } | null>(null)
  const loading = quizList.isPending || differentiatedQuery.isPending || folderList.isPending
  const [error, setError] = useState<string | null>(null)
  const listError = classesQuery.error
    ? errorMessage(classesQuery.error)
    : quizList.data === undefined && quizList.error ? errorMessage(quizList.error) : null
  // A test's details open for changes; `quiz` absent = a new test.
  const [details, setDetails] = useState<{ quiz?: QuizSummary } | null>(null)
  // "Publică" opens a dialog that can give the quiz as homework in the same step (T3).
  const [publishing, setPublishing] = useState<{ id: number; title: string; classId: number | null } | null>(null)
  // The ticked drafts, in one step.
  const [publishingSeveral, setPublishingSeveral] = useState<QuizSummary[] | null>(null)
  // What just happened, said in words: "published and given as homework to Clasa a 8-a, due …".
  // It can also come with the page: "Creează și dă ca temă" on the AI import lands here with what it did.
  const [pickingTemplate, setPickingTemplate] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(() => (location.state as { notice?: Notice } | null)?.notice ?? null)
  useEffect(() => {
    // said once: a reload or coming back later does not say it again
    if ((location.state as { notice?: Notice } | null)?.notice) navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location.state, location.pathname, location.search, navigate])
  // Faza 3: the "Din poze (AI)" button only where the server has the reader switched on.
  const aiImportOn = useAiImportOn()
  // "Barem din poze (AI)": only where the server has the barem reader (and the AI grading) switched on.
  const aiGradingOn = useAiGradingOn()
  // "Sugerează indicii (AI)" in the question editor: only where the server has the tutor switched on.
  const tutorOn = useTutorOn()

  const quizError = quizId !== null && quiz === null && quizResult.error ? errorMessage(quizResult.error) : null
  const reloadList = () => refresh(queryKeys.quizzes.list(), queryKeys.quizzes.summaries())
  const quizClassId = quiz ? quizzes.find((q) => q.id === quiz.id)?.schoolClassId ?? null : null
  // The open test, when its class is in the archive: it needs another class (or a copy) before anyone gets it.
  const ofArchive = quiz ? quizzes.find((q) => q.id === quiz.id && q.classArchived) ?? null : null
  /** Asks the server for the test again; throws its refusal, like any save. */
  const reloadQuiz = (id: number) => client.fetchQuery({ ...quizQuery(id), staleTime: 0 }).then(() => undefined)
  const openBuilder = (id: number) => navigate(`/admin/quizzes/${id}`)
  const folders = useQuizFolders({
    data: folderData, openId: openFolder?.id ?? null, confirm, onError: setError, onMoved: view.selection.clear,
  })
  const crumbs = (path: typeof openPath) => path.map((f) => ({ label: f.name, to: folderAddress(f.id) }))
  const { unpublish, duplicate, keepAsTemplate, keepSeveralAsTemplates, templatesProgress, toggleSharing, removeQuiz, removeSeveral } = useQuizActions({
    openQuizId: quiz?.id ?? null, sharedIds, confirm, onError: setError, onDeleted: view.selection.clear,
    onCopied: folders.keepTogether, reloadList, reloadQuiz, openBuilder,
  })
  const rowActions: QuizRowActions = {
    publish: (q) => setPublishing({ id: q.id, title: q.title, classId: q.schoolClassId }),
    unpublish: (q) => void unpublish(q),
    editDetails: (q) => setDetails({ quiz: q }),
    duplicate: (q) => void duplicate(q),
    keepAsTemplate: (q) => void keepAsTemplate(q),
    print: (q) => setPrinting({ id: q.id, title: q.title, schoolClassId: q.schoolClassId }),
    toggleSharing: (q) => void toggleSharing(q),
    goLive: (q) => setGoingLive({ id: q.id, title: q.title, schoolClassId: q.schoolClassId }),
    remove: (q) => void removeQuiz(q),
    move: folderList.data && ((q) => folders.moveTests([q])),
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
            <QuizBuilder
              openAt={Number(new URLSearchParams(location.search).get('intrebare')) || null}
              quiz={quiz}
              folders={crumbs(folderPath(folderData.folders, folderData.tests.find((t) => t.quizId === quiz.id)?.folderId))}
              classId={quizClassId}
              ofArchive={ofArchive}
              chapters={chapters}
              enChapters={enChapters}
              ai={{ importOn: aiImportOn, gradingOn: aiGradingOn, tutorOn }}
              notice={notice && <PublishedNotice notice={notice} onClose={() => setNotice(null)} />}
              error={error}
              onError={setError}
              reload={() => reloadQuiz(quiz.id)}
              onPublish={() => setPublishing({ id: quiz.id, title: quiz.title, classId: quizClassId })}
              onUnpublish={() => void unpublish(quiz)}
              onDuplicate={() => void duplicate(quiz)}
              onChooseClass={(q) => setDetails({ quiz: q })}
            />
          )
        ) : (
          /* ----- List ----- */
          <>
            <PageHeader
              title={openFolder?.name ?? 'Teste'}
              breadcrumbs={openFolder ? [{ label: 'Teste', to: '/admin/quizzes' }, ...crumbs(openPath)] : undefined}
              description={openFolder ? undefined
                : 'Creează teste, publică-le și dă-le ca temă. Deschide un test ca să-i adaugi întrebări.'}
              actions={
                <>
                  {folderList.data && <Button size="sm" variant="outline" onClick={folders.create}>Folder nou</Button>}
                  <Button size="sm" onClick={() => setChoosingStart(true)}>Test nou</Button>
                </>
              }
            />
            <TestsTabs current="quizzes" />
            {notice && <PublishedNotice notice={notice} onClose={() => setNotice(null)} />}
            {listError && <ErrorState message={listError} />}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <QuizList
              view={view}
              loading={loading}
              failed={listError !== null}
              differentiated={differentiated}
              summaries={summaries}
              sharedIds={sharedIds}
              actions={rowActions}
              folderActions={folders.rowActions}
              onMoveSelected={folderList.data && (() => folders.moveTests(view.selected))}
              onDeleteSelected={() => void removeSeveral(view.selected)}
              onPublishSelected={() => { setError(null); setPublishingSeveral(view.selected.filter((q) => q.status === 'DRAFT')) }}
              onTemplatesSelected={async () => {
                const notSaved = await keepSeveralAsTemplates(view.selected)
                if (notSaved !== null) view.selection.replace(notSaved)
              }}
              templatesProgress={templatesProgress}
            />
          </>
        )}
      </Page>

      {confirmDialog}
      {folders.dialog}

      {printing && <PrintTestDialog open onClose={() => setPrinting(null)} quiz={printing} classes={classes} />}
      <NewTestDialog open={choosingStart} onOpenChange={setChoosingStart} fromPhotos={aiImportOn}
                     onBlank={() => setDetails({})} onTemplate={() => setPickingTemplate(true)}
                     onSchool={() => setSchoolOpen(true)} />
      {schoolOpen && <SchoolQuizzesDialog onClose={() => setSchoolOpen(false)} onCopy={async (sq) => { await duplicate(sq); setSchoolOpen(false) }} />}
      {goingLive && <StartLiveDialog open onClose={() => setGoingLive(null)} quiz={goingLive} classes={classes} />}

      {pickingTemplate && (
        <TemplatePickerDialog
          open
          onClose={() => setPickingTemplate(false)}
          classes={classes}
          onCreated={async (created) => {
            setPickingTemplate(false)
            await folders.keepTogether(created.id)
            void reloadList()
            openBuilder(created.id)
          }}
        />
      )}

      {details && (
        <QuizDialog
          open
          onClose={() => setDetails(null)}
          initialTitle={details.quiz?.title ?? ''}
          initialDescription={details.quiz?.description ?? ''}
          initialClassId={details.quiz?.schoolClassId ?? null}
          initialTimeLimit={details.quiz?.timeLimitMinutes ?? null}
          initialPracticeAllowed={details.quiz?.practiceAllowed ?? false}
          initialMaxAttempts={details.quiz ? details.quiz.maxAttempts : ATTEMPT_CHOICES[0]}
          initialChapterId={details.quiz?.chapterId ?? null}
          archivedClassName={details.quiz?.classArchived ? details.quiz.schoolClassName : null}
          classes={classes}
          chapters={chapters}
          onSubmit={async (input) => {
            if (details.quiz) {
              await updateQuiz(details.quiz.id, input)
              await reloadList()
              if (quiz && quiz.id === details.quiz.id) await reloadQuiz(quiz.id)
            } else {
              const created = await createQuiz(input)
              await folders.keepTogether(created.id)
              await reloadList()
              openBuilder(created.id) // a new quiz has no items yet: go straight to adding them
            }
          }}
        />
      )}

      {publishingSeveral && (
        <PublishSeveralDialog
          drafts={publishingSeveral}
          classes={classes}
          onClose={() => setPublishingSeveral(null)}
          onPublished={async ({ published, notPublished }) => {
            // the ones that stayed drafts remain ticked, with the reason of each
            view.selection.replace(notPublished.map((q) => q.id))
            setNotice(published === 0 ? null : { text: `${roCount(published, 'test publicat', 'teste publicate')}.`, homework: false })
            if (notPublished.length > 0) setError(notPublished.map((q) => `„${q.title}” a rămas ciornă: ${q.reason}`).join(' · '))
            await reloadList()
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
          onPublished={async (assigned, earlier) => {
            setNotice(assigned
              ? {
                  text: `„${publishing.title}” e publicat și dat ca temă clasei ${assigned.schoolClassName}, termen ${formatDate(assigned.dueAt)}.${earlierNote(earlier)}`,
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

    </>
  )
}
