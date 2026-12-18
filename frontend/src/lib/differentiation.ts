import type { AssignmentSummary, DifferentiatedHomework } from '@/lib/api'

/** 7.2: how the teacher's pages name the levels of a differentiated homework (students never see them). */
export const LEVEL_NAMES: Record<number, string> = { 1: 'Nivel 1 (de bază)', 2: 'Nivel 2', 3: 'Nivel 3 (avansat)' }

/** One row of the Teste list: a test, or (7.2) a differentiated homework with the tests made for each student. */
export type QuizListEntry<T> = { quiz: T } | { homework: DifferentiatedHomework; quizzes: T[] }

/**
 * Folds the tests of each differentiated homework (one per student, all with the homework's title) into one entry,
 * where the first of them stood: twenty look-alike rows would bury the teacher's other tests.
 */
export function foldDifferentiatedQuizzes<T extends { id: number }>(
  quizzes: T[],
  homeworks: DifferentiatedHomework[],
): QuizListEntry<T>[] {
  const homeworkOf = new Map<number, DifferentiatedHomework>()
  for (const h of homeworks) for (const id of h.quizIds ?? []) homeworkOf.set(id, h)
  const groups = new Map<number, T[]>()
  const entries: QuizListEntry<T>[] = []
  for (const quiz of quizzes) {
    const homework = homeworkOf.get(quiz.id)
    if (!homework) {
      entries.push({ quiz })
      continue
    }
    const group = groups.get(homework.id)
    if (group) {
      group.push(quiz)
      continue
    }
    const first = [quiz]
    groups.set(homework.id, first)
    entries.push({ homework, quizzes: first })
  }
  return entries
}

/**
 * A deadline on the teacher's home: one homework, or (7.2) a differentiated homework whose per-student homeworks are
 * added up into one row. `members`: those per-student homeworks still missing their paper - a reminder goes to each.
 */
export type DeadlineRow = AssignmentSummary & { differentiatedId?: number; members?: number[] }

/**
 * Folds each differentiated homework's per-student homeworks (one student each) into one row where the first of them
 * stood, under the homework's own title, with the counts added up and the latest reminder kept.
 */
export function foldDifferentiated(list: AssignmentSummary[], homeworks: DifferentiatedHomework[]): DeadlineRow[] {
  const homeworkOf = new Map<number, DifferentiatedHomework>()
  for (const h of homeworks) for (const id of h.assignmentIds) homeworkOf.set(id, h)
  const folded = new Map<number, DeadlineRow>()
  const rows: DeadlineRow[] = []
  for (const a of list) {
    const homework = homeworkOf.get(a.id)
    if (!homework) {
      rows.push(a)
      continue
    }
    const missing = a.done < a.enrolled ? [a.id] : []
    const row = folded.get(homework.id)
    if (!row) {
      const first: DeadlineRow = { ...a, quizTitle: homework.title, differentiatedId: homework.id, members: missing }
      folded.set(homework.id, first)
      rows.push(first)
      continue
    }
    row.enrolled += a.enrolled
    row.done += a.done
    row.late += a.late
    row.inProgress += a.inProgress
    row.notStarted += a.notStarted
    row.excused += a.excused
    row.forStudents += a.forStudents
    row.overdue = row.overdue && a.overdue
    row.members = [...(row.members ?? []), ...missing]
    if (a.manualReminderAt && (!row.manualReminderAt || Date.parse(a.manualReminderAt) > Date.parse(row.manualReminderAt))) {
      row.manualReminderAt = a.manualReminderAt
    }
  }
  return rows
}

/**
 * The overrides after moving a student. Kept even when it is the level the rule gives: the server marks a student
 * moved only when the level differs from the rule's.
 */
export function moveStudent(overrides: { studentId: number; level: number }[], studentId: number, level: number) {
  return [...overrides.filter((o) => o.studentId !== studentId), { studentId, level }]
}
