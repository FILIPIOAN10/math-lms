import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader, type Crumb } from '@/components/PageHeader'
import { BuilderNotices } from '@/components/quiz/BuilderNotices'
import { ItemCard } from '@/components/quiz/ItemCard'
import { QuestionOutline } from '@/components/quiz/QuestionOutline'
import { QuizBuilderDialogs, type BuilderDialog } from '@/components/quiz/QuizBuilderDialogs'
import { QuizStatusBadge } from '@/components/quiz/QuizStatusBadge'
import { useQuestionActions } from '@/components/quiz/useQuestionActions'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { SectionHeadingView } from '@/components/SectionHeadingView'
import { CorrectionsSwitch } from '@/components/CorrectionsSwitch'
import { ShuffleSwitches } from '@/components/ShuffleSwitches'
import { Button } from '@/components/ui/button'
import type { ChapterOption, EnChapterSummary, QuizDetail, QuizItemDto, QuizSummary } from '@/lib/api'
import { EMPTY } from '@/lib/emptyStates'
import { roCount } from '@/lib/format'
import { numberItems } from '@/lib/sections'

/** Whether two questions sit under the same heading: one moves only inside its own section. */
const sameSection = (a: QuizItemDto | undefined, b: QuizItemDto | undefined) =>
  a !== undefined && b !== undefined && (a.section ?? null) === (b.section ?? null)

/** One test on its own page: its questions, what can be done to each, and the ways to add more. */
export function QuizBuilder({
  quiz, folders, classId, ofArchive, chapters, enChapters, ai, notice, error, onError, reload, onPublish, onUnpublish, onDuplicate,
  onChooseClass, openAt = null,
}: {
  quiz: QuizDetail
  /** The folders it lies in, outermost first. */
  folders: Crumb[]
  /** The class the test is only for, when it is. */
  classId: number | null
  /** The test as the list has it, when its class is in the archive: it needs another class (or a copy) first. */
  ofArchive: QuizSummary | null
  chapters: ChapterOption[]
  enChapters: EnChapterSummary[]
  /** Which AI helpers the server has switched on: the photo reader, the barem reader, the tutor. */
  ai: { importOn: boolean; gradingOn: boolean; tutorOn: boolean }
  /** What just happened to the test, above its questions. */
  notice: ReactNode
  error: string | null
  onError: (message: string | null) => void
  /** Asks the server for the test again; throws its refusal, like any save. */
  reload: () => Promise<void>
  onPublish: () => void
  onUnpublish: () => void
  onDuplicate: () => void
  onChooseClass: (quiz: QuizSummary) => void
  /** The question to show first (a link from Acasă); null = from the top. */
  openAt?: number | null
}) {
  useEffect(() => {
    const card = openAt === null ? null : document.getElementById(`intrebarea-${openAt}`)
    card?.scrollIntoView?.({ block: 'start' })
    card?.focus({ preventScroll: true })
  }, [openAt])
  const [dialog, setDialog] = useState<BuilderDialog | null>(null)
  const questions = useQuestionActions({ quizId: quiz.id, reload, onError, onRecut: () => setDialog(null) })

  const chapterTitle = (id: number | null) => (id === null ? null : chapters.find((c) => c.id === id)?.title ?? null)
  // Grile still waiting for their right answer (read from photos, the barem not applied yet), by their number.
  const unanswered = numberItems(quiz.items)
    .filter(({ item }) => item.type === 'SINGLE_CHOICE' && !item.options.some((o) => o.correct))
    .map(({ label }) => label)
  // The editor's AI helpers, each only where the server has it on; they need questions to work on.
  const aiTools: RowMenuItem[] = quiz.items.length > 0 ? [
    ...(ai.importOn && enChapters.length > 0 ? [{ label: 'Sugerează capitolele (AI)', onClick: () => setDialog({ kind: 'chapters' }) }] : []),
    ...(ai.gradingOn ? [{ label: 'Barem din poze (AI)', onClick: () => setDialog({ kind: 'barem' }) }] : []),
  ] : []

  /** The EN chapter a question sends students to: the teacher's choice, else the default for its place. */
  const enChapterOf = (item: QuizItemDto) => {
    const id = item.enChapterId ?? item.enChapterAuto ?? null
    return id === null ? null : enChapters.find((c) => c.id === id) ?? null
  }
  // A question of a class quiz may only use that class's chapters.
  const chaptersForItems = classId === null ? chapters : chapters.filter((c) => c.schoolClassId === classId)

  return (
    <div className="space-y-4">
      <PageHeader
        title={quiz.title}
        breadcrumbs={[{ label: 'Teste', to: '/admin/quizzes' }, ...folders, { label: quiz.title }]}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <QuizStatusBadge status={quiz.status} />
            <span data-testid="quiz-total">
              {roCount(quiz.items.length, 'întrebare', 'întrebări')} · Total: {quiz.items.reduce((sum, item) => sum + item.points, 0)} p
            </span>
            <span>· Capitol: {chapterTitle(quiz.chapterId) ?? 'niciunul'}</span>
          </span>
        }
        actions={
          <>
            {quiz.status !== 'PUBLISHED' && !ofArchive && (
              <Button size="sm" variant="outline"
                      onClick={onPublish}
                      disabled={quiz.items.length === 0}
                      title={quiz.items.length === 0 ? 'Adaugă cel puțin o întrebare înainte să publici' : undefined}>
                Publică
              </Button>
            )}
            {/* On the toolbar only while the test is empty; once its questions are in, it waits in „…”. */}
            {quiz.items.length === 0 && (
              <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'import' })} disabled={quiz.taken}>Importă din text</Button>
            )}
            {aiTools.length > 0 && <RowMenu label="Instrumente AI" text="Instrumente AI" items={aiTools} />}
            <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'bank' })} disabled={quiz.taken}>Din bancă</Button>
            <Button size="sm" onClick={() => setDialog({ kind: 'item' })} disabled={quiz.taken}>Adaugă întrebare</Button>
            {/* Depublică interrupts students: never the first button, and it asks before doing anything. */}
            <RowMenu
              label={`Mai multe acțiuni pentru ${quiz.title}`}
              items={[
                { label: 'Vezi ca elev', to: `/admin/quizzes/${quiz.id}/preview` },
                // A test students took takes no new questions (the server refuses them).
                ...(quiz.items.length > 0 && !quiz.taken
                  ? [{ label: 'Importă din text', onClick: () => setDialog({ kind: 'import' }) }]
                  : []),
                ...(quiz.status === 'PUBLISHED'
                  ? [{ label: 'Depublică', destructive: true, onClick: onUnpublish }]
                  : []),
              ]}
            />
          </>
        }
      />

      {notice}
      {quiz.items.length > 1 && <ShuffleSwitches key={quiz.id} quizId={quiz.id} />}
      {quiz.items.some((i) => i.type !== 'OPEN') && (
        <CorrectionsSwitch key={`corecturi-${quiz.id}`} quizId={quiz.id} />
      )}
      <BuilderNotices
        quiz={quiz}
        ofArchive={ofArchive}
        unanswered={unanswered}
        baremOn={ai.gradingOn}
        onDuplicate={onDuplicate}
        onChooseClass={onChooseClass}
        onReadBarem={() => setDialog({ kind: 'barem' })}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}

      {quiz.items.length === 0 ? (
        <EmptyState text={EMPTY.teacher.noQuestions} />
      ) : (
        <div className="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <QuestionOutline items={quiz.items} />
        <div className="space-y-2">
          {numberItems(quiz.items).map(({ item, label, local, heading }, index) => (
            <Fragment key={item.id}>
            {heading && <SectionHeadingView heading={heading} />}
            <div id={`intrebarea-${item.id}`} tabIndex={-1} className="scroll-mt-4 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <ItemCard
              item={item}
              label={label}
              local={local}
              chapterTitle={item.chapterId === null ? null : chapterTitle(item.chapterId)}
              enChapter={enChapterOf(item) ?? null}
              onEdit={() => setDialog({ kind: 'item', item })}
              onAdjustFigure={() => setDialog({ kind: 'recut', item, label })}
              menu={quiz.taken ? [] : [
                ...(sameSection(quiz.items[index - 1], item)
                  ? [{ label: 'Mută mai sus', onClick: () => void questions.moveItem(item, true) }]
                  : []),
                ...(sameSection(item, quiz.items[index + 1])
                  ? [{ label: 'Mută mai jos', onClick: () => void questions.moveItem(item, false) }]
                  : []),
                { label: 'Duplică', onClick: () => void questions.duplicateItem(item) },
                { label: 'Șterge întrebarea', destructive: true, onClick: () => void questions.removeItem(item, label) },
              ]}
            />
            </div>
            </Fragment>
          ))}
        </div>
        </div>
      )}

      <QuizBuilderDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        quiz={quiz}
        chapters={chaptersForItems}
        quizChapterTitle={chapterTitle(quiz.chapterId)}
        enChapters={enChapters}
        tutorOn={ai.tutorOn}
        reload={reload}
        onError={onError}
        onRecut={(item, box) => void questions.recutFigure(item, box)}
      />
    </div>
  )
}
