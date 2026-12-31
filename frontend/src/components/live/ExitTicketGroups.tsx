import { useState } from 'react'
import { CatchUpDialog } from '@/components/CatchUpDialog'
import { Button } from '@/components/ui/button'
import {
  createCatchUpAssignment, listAssignments, listQuizzes, type ClassMastery, type LiveReport, type QuizSummary,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { exitTicketChapter, understood } from '@/lib/live'

/** The tests of a teacher are tagged with the chapters of their books, the ticket is on an EN chapter: none is "the" one. */
const NO_BOOK_CHAPTER = -1

/** The ticket's answers as the one-column mastery grid the catch-up dialog reads: those of „De reluat” come ticked. */
function gridOf(report: LiveReport): ClassMastery {
  return {
    chapters: [{ id: NO_BOOK_CHAPTER, title: exitTicketChapter(report.quizTitle), bookTitle: '' }],
    students: report.students.map((s) => ({
      studentId: s.studentId, fullName: s.name,
      cells: [{ chapterId: NO_BOOK_CHAPTER, percent: Math.round((100 * s.correct) / report.total), questions: s.answered }],
    })),
  }
}

/** The end of a „Bilet de ieșire”: who understood today's lesson, who needs it again, and homework for the latter. */
export function ExitTicketGroups({ report }: { report: LiveReport }) {
  const groups = [
    { key: 'understood', title: 'Au înțeles', students: report.students.filter((s) => understood(s, report.total)) },
    { key: 'again', title: 'De reluat', students: report.students.filter((s) => !understood(s, report.total)) },
  ]
  const [offer, setOffer] = useState<{ quizzes: QuizSummary[]; givenQuizIds: number[] } | null>(null)
  const [given, setGiven] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function open() {
    setError(null)
    Promise.all([listQuizzes(), listAssignments()])
      .then(([quizzes, assignments]) => setOffer({
        quizzes, givenQuizIds: assignments.filter((a) => a.schoolClassId === report.classId).map((a) => a.quizId),
      }))
      .catch((e) => setError(errorMessage(e)))
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {groups.map((g) => (
          <section key={g.key} data-testid={`ticket-${g.key}`} aria-label={g.title} className="rounded-xl border-2 border-white/20 p-4">
            <h2 className="mb-2 text-xl font-semibold">{g.title} ({g.students.length})</h2>
            {g.students.length === 0 ? <p className="text-neutral-400">Nimeni.</p> : (
              <ul className="space-y-1 text-lg">
                {g.students.map((s) => (
                  <li key={s.studentId} className="flex justify-between gap-3">
                    <span>{s.name}</span><span className="font-mono">{s.correct}/{report.total}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      {groups[1].students.length > 0 && !given && (
        <Button size="lg" onClick={open}>
          Dă o temă de recuperare ({roCount(groups[1].students.length, 'elev', 'elevi')})
        </Button>
      )}
      {given && <p role="status" className="text-lg">{given}</p>}
      {error && <p role="alert" className="rounded bg-red-900/60 px-3 py-2">{error}</p>}
      {offer && (
        <CatchUpDialog open onClose={() => setOffer(null)} grid={gridOf(report)} column={0} classId={report.classId}
          quizzes={offer.quizzes} givenQuizIds={offer.givenQuizIds} createCatchUpAssignment={createCatchUpAssignment}
          onCreated={(a) => setGiven(`Tema „${a.quizTitle}” a fost dată (${roCount(a.forStudents, 'elev', 'elevi')}).`)} />
      )}
    </div>
  )
}
