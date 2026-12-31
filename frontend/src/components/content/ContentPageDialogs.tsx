import { useNavigate } from 'react-router-dom'
import { ChapterQuizDialog } from '@/components/ChapterQuizDialog'
import { ClassInviteDialog } from '@/components/ClassInviteDialog'
import { ClassTeachersDialog } from '@/components/ClassTeachersDialog'
import { ExerciseDialog, TeacherDialog, TitleDescriptionDialog } from '@/components/content/ContentDialogs'
import { SchoolYearDialog } from '@/components/content/SchoolYearDialog'
import { SimulationSettingsDialog } from '@/components/SimulationSettingsDialog'
import {
  createBook,
  createChapter,
  createClass,
  createExercise,
  updateBook,
  updateChapter,
  updateClass,
  updateExercise,
  type AdminUserSummary,
  type Book,
  type Chapter,
  type ClassSummary,
  type Exercise,
  type SchoolClass,
} from '@/lib/api'
import { roCount } from '@/lib/format'
import { toast } from '@/lib/toast'

/** The one dialog open over the classes, or over a class's books; `item: null` = a new one. */
export type ContentDialog =
  | { kind: 'class'; item: SchoolClass | null }
  | { kind: 'book'; item: Book | null }
  | { kind: 'chapter'; item: Chapter | null }
  | { kind: 'exercise'; item: Exercise | null }
  | { kind: 'invite'; schoolClass: SchoolClass }
  | { kind: 'teacher'; schoolClass: SchoolClass }
  | { kind: 'coteachers'; schoolClass: SchoolClass }
  | { kind: 'simulations'; schoolClass: SchoolClass }
  | { kind: 'chapterQuiz' }
  | { kind: 'schoolYear' }

/** The dialogs of „Clase” and of a class's „Cărți”: each saves, then has its own list read again. */
export function ContentPageDialogs({
  dialog, onClose, opened: { cls, book, chapter }, exercises, classes, summaries, teachers, onChangeTeacher, reload,
}: {
  dialog: ContentDialog | null
  onClose: () => void
  /** The levels open on the page: what a new book, chapter or exercise goes into. */
  opened: { cls: SchoolClass | null; book: Book | null; chapter: Chapter | null }
  exercises: Exercise[]
  classes: SchoolClass[]
  summaries: Record<number, ClassSummary>
  teachers: AdminUserSummary[]
  onChangeTeacher: (schoolClass: SchoolClass, teacherId: number) => Promise<void>
  reload: Record<'classes' | 'books' | 'chapters' | 'exercises', () => Promise<unknown>>
}) {
  const navigate = useNavigate()
  return (
    <>
      {dialog?.kind === 'class' && (
        <TitleDescriptionDialog
          open onClose={onClose}
          heading={dialog.item ? 'Editează clasa' : 'Adaugă clasă'} nameLabel="Nume"
          initialName={dialog.item?.name ?? ''} initialDescription={dialog.item?.description ?? ''}
          onSubmit={async (name, desc) => { if (dialog.item) await updateClass(dialog.item.id, name, desc); else await createClass(name, desc); await reload.classes() }}
        />
      )}
      {dialog?.kind === 'schoolYear' && (
        <SchoolYearDialog
          classes={classes.filter((c) => !c.demo)}
          summaries={summaries}
          onClose={onClose}
          onStarted={async (opened, ended) => {
            toast({
              message: `Anul școlar nou a început: ${opened.length > 0 ? `${roCount(opened.length, 'clasă nouă', 'clase noi')}, ` : ''}${roCount(ended, 'clasă', 'clase')} în arhivă.`,
              tone: 'success',
            })
            await reload.classes()
          }}
        />
      )}
      {dialog?.kind === 'book' && cls && (
        <TitleDescriptionDialog
          open onClose={onClose}
          heading={dialog.item ? 'Editează cartea' : 'Adaugă carte'} nameLabel="Titlu"
          initialName={dialog.item?.title ?? ''} initialDescription={dialog.item?.description ?? ''}
          onSubmit={async (title, desc) => { if (dialog.item) await updateBook(dialog.item.id, title, desc); else await createBook(cls.id, title, desc); await reload.books() }}
        />
      )}
      {dialog?.kind === 'chapter' && book && (
        <TitleDescriptionDialog
          open onClose={onClose}
          heading={dialog.item ? 'Editează capitolul' : 'Adaugă capitol'} nameLabel="Titlu"
          initialName={dialog.item?.title ?? ''} initialDescription={dialog.item?.description ?? ''}
          onSubmit={async (title, desc) => { if (dialog.item) await updateChapter(dialog.item.id, title, desc); else await createChapter(book.id, title, desc); await reload.chapters() }}
        />
      )}
      {dialog?.kind === 'exercise' && chapter && (
        <ExerciseDialog
          open onClose={onClose} initial={dialog.item}
          onSubmit={async (input) => {
            if (dialog.item) {
              await updateExercise(dialog.item.id, { ...input, version: dialog.item.version })
            } else {
              await createExercise(chapter.id, input)
            }
            await reload.exercises()
          }}
        />
      )}
      {dialog?.kind === 'invite' && (
        <ClassInviteDialog open onClose={onClose} schoolClass={dialog.schoolClass} />
      )}
      {dialog?.kind === 'coteachers' && <ClassTeachersDialog schoolClass={dialog.schoolClass} onClose={onClose} />}
      {dialog?.kind === 'simulations' && (
        <SimulationSettingsDialog classId={dialog.schoolClass.id} className={dialog.schoolClass.name} onClose={onClose} />
      )}
      {dialog?.kind === 'teacher' && (
        <TeacherDialog
          schoolClass={dialog.schoolClass}
          teachers={teachers}
          onClose={onClose}
          onSave={async (teacherId) => {
            await onChangeTeacher(dialog.schoolClass, teacherId)
            onClose()
          }}
        />
      )}
      {dialog?.kind === 'chapterQuiz' && chapter && (
        <ChapterQuizDialog
          open onClose={onClose} chapter={chapter} exercises={exercises}
          onCreated={(quiz) => navigate(`/admin/quizzes/${quiz.id}`)}
        />
      )}
    </>
  )
}
