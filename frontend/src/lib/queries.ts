import { queryOptions, useMutation, useQueries, useQuery, type QueryKey } from '@tanstack/react-query'
import { useCallback } from 'react'
import {
  getAiGradingSettings,
  getAiImportSettings,
  getAssignmentStatus,
  getGamification,
  getMistakeNotebook,
  getMyAssignments,
  getMyAttempts,
  getMyEnGoal,
  getMyLatestDigest,
  getMyProgress,
  getMyStudyPlan,
  getQuiz,
  getReviewToday,
  getStudentQuizzes,
  getTutorSettings,
  listActiveUsers,
  listAssignments,
  listAttemptsForGrading,
  listChapterOptions,
  listClassSummaries,
  listClasses,
  listDifferentiated,
  listEnChapters,
  listPendingUsers,
  listQuizSummaries,
  listQuizzes,
  listSharedQuizIds,
  listStudentRows,
  type MyAttemptDto,
  type OfferedQuiz,
  type ProgressPointDto,
  type QuizAttemptStatus,
  type Role,
  type StudentAssignment,
} from '@/lib/api'
import { elapsedClock } from '@/lib/countdown'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

/*
 * Thin TanStack Query hooks over the server calls of lib/api: one per thing a page shows. They call the functions
 * through '@/lib/api', so a test that mocks that module mocks these too. A page reads `data` (undefined until the
 * first answer: show LoadingCards while `isPending`), and after a save calls useRefresh with the keys it changed.
 */

// --- Teste ---
export const quizListQuery = () => queryOptions({ queryKey: queryKeys.quizzes.list(), queryFn: () => listQuizzes() })
export const quizSummariesQuery = () =>
  queryOptions({ queryKey: queryKeys.quizzes.summaries(), queryFn: () => listQuizSummaries() })
export const quizQuery = (id: number) => queryOptions({ queryKey: queryKeys.quizzes.detail(id), queryFn: () => getQuiz(id) })
export const sharedQuizIdsQuery = () =>
  // an older server has no answer here: nothing is shared then
  queryOptions({ queryKey: queryKeys.quizzes.shared(), queryFn: async () => (await listSharedQuizIds()) ?? [] })

export const useQuizzes = () => useQuery(quizListQuery(), useAppQueryClient())
export const useQuizSummaries = () => useQuery(quizSummariesQuery(), useAppQueryClient())
/** One test with its questions; nothing is asked for while `id` is null. */
export const useQuiz = (id: number | null) =>
  useQuery({ ...quizQuery(id ?? 0), enabled: id !== null }, useAppQueryClient())
export const useSharedQuizIds = () => useQuery(sharedQuizIdsQuery(), useAppQueryClient())

// --- Clase și capitole ---
export const useClasses = () =>
  useQuery({ queryKey: queryKeys.classes.list(), queryFn: () => listClasses() }, useAppQueryClient())
export const useClassSummaries = () =>
  useQuery({ queryKey: queryKeys.classes.summaries(), queryFn: () => listClassSummaries() }, useAppQueryClient())
export const useChapterOptions = () =>
  useQuery({ queryKey: queryKeys.chapters.options(), queryFn: () => listChapterOptions() }, useAppQueryClient())
export const useEnChapters = () =>
  useQuery({ queryKey: queryKeys.chapters.en(), queryFn: () => listEnChapters() }, useAppQueryClient())

// --- What the server has switched on (a button just stays hidden while unknown or on an error) ---
export const useAiImportOn = () =>
  useQuery({ queryKey: queryKeys.settings.aiImport(), queryFn: () => getAiImportSettings() }, useAppQueryClient())
    .data?.enabled ?? false
export const useAiGradingOn = () =>
  useQuery({ queryKey: queryKeys.settings.aiGrading(), queryFn: () => getAiGradingSettings() }, useAppQueryClient())
    .data?.enabled ?? false
export const useTutorOn = () =>
  useQuery({ queryKey: queryKeys.settings.tutor(), queryFn: () => getTutorSettings() }, useAppQueryClient())
    .data?.enabled ?? false

// --- Teme ---
export const useAssignments = () =>
  useQuery({ queryKey: queryKeys.assignments.list(), queryFn: () => listAssignments() }, useAppQueryClient())
export const useDifferentiated = () =>
  useQuery({ queryKey: queryKeys.assignments.differentiated(), queryFn: () => listDifferentiated() }, useAppQueryClient())
/** Who handed in each of these homeworks, one request per homework, in the order given. */
export const useAssignmentStatuses = (ids: number[]) =>
  useQueries({
    queries: ids.map((id) => ({ queryKey: queryKeys.assignments.status(id), queryFn: () => getAssignmentStatus(id) })),
  }, useAppQueryClient())

// --- Corectură și conturi ---
export const useGradingQueue = (status: QuizAttemptStatus) =>
  useQuery({ queryKey: queryKeys.grading.queue(status), queryFn: () => listAttemptsForGrading(status) }, useAppQueryClient())
/** Accounts waiting for approval: only an admin may ask, so nothing is asked for otherwise. */
export const usePendingUsers = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.users.pending(), queryFn: () => listPendingUsers(), enabled }, useAppQueryClient())
export const useActiveUsers = (role: Role, enabled = true) =>
  useQuery({ queryKey: queryKeys.users.active(role), queryFn: () => listActiveUsers(role), enabled }, useAppQueryClient())
/** Classes and latest result per student, for the student list. */
export const useStudentRows = () =>
  useQuery({ queryKey: queryKeys.users.rows(), queryFn: () => listStudentRows() }, useAppQueryClient())

// --- Elevul ---
/** What the student's home page is built from, and when it arrived. */
export interface StudentHomeData {
  assignments: StudentAssignment[]
  attempts: MyAttemptDto[]
  progress: ProgressPointDto[]
  /** When the lists arrived: the clocks of open timed tests count down from there (see runningClock). */
  receivedAt: number
}
/** The student's homework, tests and grades in one answer, so the home page shows them together. */
export const useStudentHome = () =>
  useQuery({
    queryKey: queryKeys.student.home(),
    queryFn: async (): Promise<StudentHomeData> => {
      const [assignments, attempts, progress] = await Promise.all([getMyAssignments(), getMyAttempts(), getMyProgress()])
      return { assignments, attempts, progress, receivedAt: elapsedClock() }
    },
  }, useAppQueryClient())
export const useReviewToday = () =>
  useQuery({ queryKey: queryKeys.student.review(), queryFn: () => getReviewToday() }, useAppQueryClient())
export const useGamification = () =>
  useQuery({ queryKey: queryKeys.student.gamification(), queryFn: () => getGamification() }, useAppQueryClient())
export const useMyEnGoal = () =>
  useQuery({ queryKey: queryKeys.student.enGoal(), queryFn: () => getMyEnGoal() }, useAppQueryClient())
export const useMyStudyPlan = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.student.studyPlan(), queryFn: () => getMyStudyPlan(), enabled }, useAppQueryClient())
export const useOpenMistakes = () =>
  useQuery({ queryKey: queryKeys.student.openMistakes(), queryFn: () => getMistakeNotebook('open') }, useAppQueryClient())
export const useMyLatestDigest = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.student.digest(), queryFn: () => getMyLatestDigest(), enabled }, useAppQueryClient())

/** The student's tests page: what is offered, their attempts and homework, and when they arrived (for the clocks). */
export interface StudentQuizListData {
  quizzes: OfferedQuiz[]
  attempts: MyAttemptDto[]
  assignments: StudentAssignment[]
  receivedAt: number
}
export const useStudentQuizList = () =>
  useQuery({
    queryKey: queryKeys.student.quizList(),
    queryFn: async (): Promise<StudentQuizListData> => {
      const [quizzes, attempts, assignments] = await Promise.all([getStudentQuizzes(), getMyAttempts(), getMyAssignments()])
      return { quizzes, attempts, assignments, receivedAt: elapsedClock() }
    },
  }, useAppQueryClient())

// --- After a save ---

/**
 * After a save: asks the server again for what these keys show (a group's `all` covers the whole domain) and
 * resolves once the pages on screen have their fresh answer. A failed refresh keeps the old data and its error.
 */
export function useRefresh() {
  const client = useAppQueryClient()
  return useCallback(
    (...keys: QueryKey[]) => Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey }))).then(() => undefined),
    [client],
  )
}

/**
 * A save as a TanStack mutation: runs `save`, then refreshes `refreshes` before it resolves. `mutateAsync` throws the
 * server's refusal, so the caller keeps its own try/catch and message; `isPending` says it is on its way.
 */
export function useSave<A, R>(save: (args: A) => Promise<R>, refreshes: QueryKey[] = []) {
  const client = useAppQueryClient()
  return useMutation({
    mutationFn: save,
    onSuccess: () => Promise.all(refreshes.map((queryKey) => client.invalidateQueries({ queryKey }))),
  }, client)
}
