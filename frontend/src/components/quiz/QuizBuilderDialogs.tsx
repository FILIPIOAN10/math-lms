import { BankImportDialog } from '@/components/BankImportDialog'
import { BaremDialog } from '@/components/BaremDialog'
import { EnChapterSuggestionsDialog } from '@/components/EnChapterSuggestionsDialog'
import { FigureCropEditor } from '@/components/FigureCropEditor'
import { ImportItemsDialog } from '@/components/ImportItemsDialog'
import { ItemDialog } from '@/components/quiz/ItemDialog'
import { Dialog } from '@/components/ui/dialog'
import {
  addQuizItem,
  figureSourceUrl,
  removeQuestionImage,
  updateQuizItem,
  uploadQuestionImage,
  type ChapterOption,
  type EnChapterSummary,
  type QuizDetail,
  type QuizItemDto,
} from '@/lib/api'
import { boxToPhoto, photoToBox } from '@/lib/aiImport'
import { errorMessage } from '@/lib/errors'
import { shrinkImage } from '@/lib/image'
import { toast } from '@/lib/toast'

/** The one dialog open over a test's questions. */
export type BuilderDialog =
  /** `item` absent = a new question. */
  | { kind: 'item'; item?: QuizItemDto }
  /** The imported figure of a question, cut again; `label` is the question's number. */
  | { kind: 'recut'; item: QuizItemDto; label: string }
  | { kind: 'bank' }
  /** „Importă din text”. */
  | { kind: 'import' }
  /** "Sugerează capitolele (AI)": EN chapter proposals for this test's questions. */
  | { kind: 'chapters' }
  /** "Barem din poze (AI)". */
  | { kind: 'barem' }

/** The dialogs of a test's own page: each changes its questions, then has the test read again. */
export function QuizBuilderDialogs({
  dialog, onClose, quiz, chapters, quizChapterTitle, enChapters, tutorOn, reload, onError, onRecut,
}: {
  dialog: BuilderDialog | null
  onClose: () => void
  quiz: QuizDetail
  /** The chapters a question of this test may use. */
  chapters: ChapterOption[]
  quizChapterTitle: string | null
  enChapters: EnChapterSummary[]
  tutorOn: boolean
  reload: () => Promise<void>
  onError: (message: string) => void
  onRecut: (item: QuizItemDto, box: number[]) => void
}) {
  return (
    <>
      {dialog?.kind === 'bank' && (
        <BankImportDialog
          open
          onClose={onClose}
          quizId={quiz.id}
          onAdded={async (added) => {
            toast({ message: added === 1 ? 'O întrebare adăugată din bancă.' : `${added} întrebări adăugate din bancă.`, tone: 'success' })
            await reload()
          }}
        />
      )}

      {dialog?.kind === 'item' && (
        <ItemDialog
          open
          onClose={onClose}
          initial={dialog.item ?? null}
          chapters={chapters}
          enChapters={enChapters}
          quizChapterTitle={quizChapterTitle}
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
              onError(`Întrebarea a fost salvată, dar imaginea nu: ${errorMessage(e)} Deschide-o cu „Editează” și încearcă din nou.`)
            }
            await reload()
          }}
        />
      )}

      {dialog?.kind === 'barem' && (
        <BaremDialog
          quizId={quiz.id}
          items={quiz.items}
          onClose={onClose}
          onApplied={() => reload()}
        />
      )}

      {dialog?.kind === 'recut' && dialog.item.image && dialog.item.figureBox && (
        <Dialog open onOpenChange={(o) => !o && onClose()} title="Ajustează decupajul" wide
                description="Trage de margini sau mută chenarul, apoi salvează. Desenul se taie din nou din pagina importată, fără AI.">
          <FigureCropEditor
            src={figureSourceUrl(dialog.item.id, dialog.item.image)}
            box={boxToPhoto(dialog.item.figureBox)}
            alt={`Pagina din jurul desenului întrebării ${dialog.label}`}
            doneLabel="Salvează decupajul"
            onDone={(box) => onRecut(dialog.item, photoToBox(box))}
            onCancel={onClose}
          />
        </Dialog>
      )}

      {dialog?.kind === 'chapters' && (
        <EnChapterSuggestionsDialog
          quizId={quiz.id}
          items={quiz.items}
          enChapters={enChapters}
          onClose={onClose}
          onApplied={() => reload()}
        />
      )}

      {dialog?.kind === 'import' && (
        <ImportItemsDialog
          open
          onClose={onClose}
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
              await reload()
            }
          }}
        />
      )}
    </>
  )
}
