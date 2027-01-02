import { keepPreviousData, queryOptions, useInfiniteQuery, useMutation, useQueries, useQuery, type QueryKey } from '@tanstack/react-query'
import { useCallback, useEffect } from 'react'
import {
  getAccount,
  getMyConsent,
  getPrivacyInfo,
  listChildConsents,
  listStudentConsents,
  getAiImport,
  getAiGradingSettings,
  getAiImportSettings,
  getAssignmentStatus,
  getAttemptForGrading,
  getAttemptResult,
  getChildAttemptResult,
  getChildStudyPlan,
  getDifferentiatedLevels,
  getSentReport,
  getSimulationReport,
  getAuditLog,
  getUsage,
  listFeedback,
  listMyFeedback,
  type ConversationSummary,
  type FeedbackStatus,
  type ItemResultDto,
  getCalendarEvents,
  getCalendarSubscription,
  getChapterPractice,
  getAiUsage,
  getAutoProposals,
  getChildMistakeSummary,
  getClassAnnouncements,
  getClassGradebook,
  getCorrections,
  getCorrectionsSwitch,
  getClassTutorQuestions,
  getEarlierQuestions,
  getEnExamDate,
  getClassLeaderboard,
  getChildAssignments,
  getChildAttempts,
  getChildBadges,
  getChildTips,
  getChildEnMastery,
  getChildMastery,
  getChildProgress,
  getChildWeakSpots,
  getMyAnnouncements,
  listPrincipalClasses,
  listSentReports,
  getClassEnGoals,
  getClassEnMastery,
  getClassGroups,
  type GroupChoice,
  getClassMastery,
  getClassMisconceptions,
  getClassReview,
  getChildMisconceptions,
  getMyMisconceptions,
  getQuizStats,
  getStudentEnMastery,
  getStudentMastery,
  getStudentMisconceptions,
  getStudentReview,
  listMisconceptions,
  listUntaggedExplanations,
  getEnChapter,
  getEnChapterLesson,
  getEnChapterSlots,
  getFormulaDrill,
  getFormulaSheet,
  getQuizStudents,
  getStudentTutor,
  getTwoFactorStatus,
  getWrittenLesson,
  getLessonRun,
  getLessonChecks,
  getGlossary,
  getMentalMath,
  getGamification,
  getMyYear,
  getChildYear,
  getMistakeNotebook,
  getUnreadNotificationCount,
  getMessageUnreadCount,
  getStudentMistakes,
  getStudentStudyPlan,
  getStudentWeakSpots,
  listClassInvites,
  listExplanationRequests,
  listItemFlags,
  listLessonDrawings,
  listQuizTemplates,
  getShuffle,
  getMyAssignments,
  getMyAttempts,
  getMyEnGoal,
  getMyLatestDigest,
  getMyProgress,
  getChildEnGoal,
  getChildEnPrediction,
  getChildLatestDigest,
  getTeacherDigest,
  getLeaderboard,
  getMyEnMastery,
  getMyEnPrediction,
  getMyMastery,
  getStudentEnGoal,
  getStudentEnPrediction,
  getWeakSpots,
  getMyStudyPlan,
  getMessagingSettings,
  getNotificationPreferences,
  getPaperPrint,
  getPrincipalClass,
  getPushPublicKey,
  getQuiz,
  getDailyProblem,
  getReviewToday,
  getSelfGradeSheet,
  getSimulationHistory,
  getStudentQuizzes,
  getTutorSettings,
  listActiveUsers,
  listAdminInvites,
  listNotifications,
  listAiImports,
  listArchivedClasses,
  listAssignments,
  listAttemptsForGrading,
  listBooks,
  listChapterOptions,
  listChapters,
  listClassReports,
  listClassSummaries,
  listClasses,
  listDifferentiated,
  listEnChapters,
  listExercises,
  listMyClasses,
  listMyChildren,
  listPendingUsers,
  listPushDevices,
  listQuizSummaries,
  listQuizzes,
  listRecapExercises,
  listSchoolMembers,
  listSchools,
  listSessions,
  listQuizFolders,
  listSharedQuizIds,
  listRunningLive,
  listStudentRows,
  type AiImport,
  type AuditQuery,
  type MistakeStatus,
  type EarlierQuestionsTarget,
  type FollowUpProposal,
  type MyAttemptDto,
  type OfferedQuiz,
  type ProgressPointDto,
  type PushDevice,
  type PushPreferences,
  type QuizAttemptStatus,
  type Role,
  type StudentAssignment,
} from '@/lib/api'
import { elapsedClock } from '@/lib/countdown'
import { useAppQueryClient } from '@/lib/queryClient'
import { keptOffline } from '@/lib/offlineCopy'
import { queryKeys } from '@/lib/queryKeys'
import { NAV_COUNTS_CHANGED } from '@/lib/roles'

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

export const useQuizzes = (enabled = true) => useQuery({ ...quizListQuery(), enabled }, useAppQueryClient())
export const useQuizSummaries = () => useQuery(quizSummariesQuery(), useAppQueryClient())
/** One test with its questions; nothing is asked for while `id` is null. */
export const useQuiz = (id: number | null) =>
  useQuery({ ...quizQuery(id ?? 0), enabled: id !== null }, useAppQueryClient())
export const useSharedQuizIds = () => useQuery(sharedQuizIdsQuery(), useAppQueryClient())
/** The teacher's folders of tests. */
export const useQuizFolderList = () =>
  useQuery({ queryKey: queryKeys.quizzes.folders(), queryFn: listQuizFolders }, useAppQueryClient())
export const useCorrectionsSwitch = (quizId: number, load = getCorrectionsSwitch, enabled = true) =>
  useQuery({ queryKey: queryKeys.quizzes.corrections(quizId), queryFn: () => load(quizId), enabled }, useAppQueryClient())

/** The test's shuffle switches; `load` lets a test hand in its own answer. */
export const useShuffle = (quizId: number, load = getShuffle, enabled = true) =>
  useQuery({ queryKey: queryKeys.quizzes.shuffle(quizId), queryFn: () => load(quizId), enabled }, useAppQueryClient())
/** „Propuneri AI automate” on one test; `load` lets a test hand in its own answer. */
export const useAutoProposals = (quizId: number, load = getAutoProposals) =>
  useQuery({ queryKey: queryKeys.quizzes.autoProposals(quizId), queryFn: () => load(quizId) }, useAppQueryClient())
export const useQuizStudents = (quizId: number) =>
  useQuery({ queryKey: queryKeys.quizzes.students(quizId), queryFn: () => getQuizStudents(quizId) }, useAppQueryClient())
export const useQuizTemplates = (load = listQuizTemplates) =>
  useQuery({ queryKey: queryKeys.quizzes.templates(), queryFn: () => load() }, useAppQueryClient())
/** A test's statistics; after a change the page refetches it. */
export const useQuizStats = (quizId: number) =>
  useQuery({ queryKey: queryKeys.quizzes.stats(quizId), queryFn: () => getQuizStats(quizId) }, useAppQueryClient())
export const useExplanationRequests = () =>
  useQuery({ queryKey: queryKeys.quizzes.explanationRequests(), queryFn: () => listExplanationRequests() }, useAppQueryClient())

export const useItemFlags = () =>
  useQuery({ queryKey: queryKeys.quizzes.itemFlags(), queryFn: () => listItemFlags() }, useAppQueryClient())

// --- Clase și capitole ---
export const useClasses = (enabled = true) =>
  useQuery({ queryKey: queryKeys.classes.list(), queryFn: () => listClasses(), enabled }, useAppQueryClient())
export const useClassSummaries = () =>
  useQuery({ queryKey: queryKeys.classes.summaries(), queryFn: () => listClassSummaries() }, useAppQueryClient())
/** The classes in the archive: apart from the list above, so nothing is given to one of them by mistake. */
export const useArchivedClasses = (enabled = true) =>
  useQuery({ queryKey: queryKeys.classes.archived(), queryFn: () => listArchivedClasses(), enabled }, useAppQueryClient())
export const useClassGradebook = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.gradebook(classId), queryFn: () => getClassGradebook(classId) }, useAppQueryClient())
export const useChapterOptions = () =>
  useQuery({ queryKey: queryKeys.chapters.options(), queryFn: () => listChapterOptions() }, useAppQueryClient())
/** The EN chapters (like the chapter, its lesson and the formula sheet, readable offline: lib/offlineCopy); `load` lets a test hand in its own answer. */
export const useEnChapters = (enabled = true, load = listEnChapters) =>
  useQuery({ ...keptOffline(queryKeys.chapters.en(), () => load()), enabled }, useAppQueryClient())
export const useWrittenLesson = (chapterId: number) =>
  useQuery(keptOffline(queryKeys.chapters.writtenLesson(chapterId), () => getWrittenLesson(chapterId)), useAppQueryClient())
/** Asked again every `pollMs` while the AI is at work. */
export const useLessonRun = (chapterId: number, pollMs: number) =>
  useQuery({
    queryKey: queryKeys.chapters.lessonRun(chapterId),
    queryFn: () => getLessonRun(chapterId),
    refetchInterval: (query) => (['QUEUED', 'RUNNING'].includes(query.state.data?.status ?? '') ? pollMs : false),
  }, useAppQueryClient())
export const useLessonChecks = (chapterId: number) =>
  useQuery(keptOffline(queryKeys.chapters.checks(chapterId), () => getLessonChecks(chapterId)), useAppQueryClient())
/** The dictionary: its page, the terms inside a lesson, and the search. */
export const useGlossary = (enabled = true) =>
  useQuery({ ...keptOffline(queryKeys.glossary.all(), () => getGlossary()), enabled }, useAppQueryClient())
export const useClassLeaderboard = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.leaderboard(classId), queryFn: () => getClassLeaderboard(classId) }, useAppQueryClient())
export const useClassTutorQuestions = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.tutorQuestions(classId), queryFn: () => getClassTutorQuestions(classId) }, useAppQueryClient())
export const useClassAnnouncements = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.announcements(classId), queryFn: () => getClassAnnouncements(classId) }, useAppQueryClient())
export const useClassInvites = (classId: number, load = listClassInvites) =>
  useQuery({ queryKey: queryKeys.classes.invites(classId), queryFn: () => load(classId) }, useAppQueryClient())
// „Pe capitole”: each part on its own, so a failure says so in its place and is retried alone.
export const useClassMastery = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.mastery(classId), queryFn: () => getClassMastery(classId) }, useAppQueryClient())
/** Never read again by itself: a second draw would change the groups while the class is moving into them. */
export const useClassGroups = (classId: number, choice: GroupChoice, draw: number) =>
  useQuery({
    queryKey: queryKeys.classes.groups(classId, choice, draw),
    queryFn: () => getClassGroups(classId, choice, draw > 0),
    staleTime: Infinity, gcTime: 0, placeholderData: keepPreviousData,
  }, useAppQueryClient())
export const useClassEnMastery = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.enMastery(classId), queryFn: () => getClassEnMastery(classId) }, useAppQueryClient())
export const useClassReview = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.review(classId), queryFn: () => getClassReview(classId) }, useAppQueryClient())
export const useClassEnGoals = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.enGoals(classId), queryFn: () => getClassEnGoals(classId) }, useAppQueryClient())
export const useClassMisconceptions = (classId: number) =>
  useQuery({ queryKey: queryKeys.classes.misconceptions(classId), queryFn: () => getClassMisconceptions(classId) },
    useAppQueryClient())
export const useMyClasses = (enabled = true) =>
  useQuery({ queryKey: queryKeys.classes.mine(), queryFn: () => listMyClasses(), enabled }, useAppQueryClient())
/** One EN chapter page with its sections, photos and examples. */
export const useEnChapterPage = (id: number) =>
  useQuery(keptOffline(queryKeys.chapters.enPage(id), () => getEnChapter(id)), useAppQueryClient())
/** The written-out lesson of a chapter: only for „Lecția completă”, so a refusal is not asked again. */
export const useEnLesson = (id: number) =>
  useQuery({ queryKey: queryKeys.chapters.enLesson(id), queryFn: () => getEnChapterLesson(id), retry: false }, useAppQueryClient())
export const useLessonDrawings = () =>
  useQuery({ queryKey: queryKeys.chapters.drawings(), queryFn: () => listLessonDrawings() }, useAppQueryClient())
export const useEnChapterSlots = () =>
  useQuery({ queryKey: queryKeys.chapters.enSlots(), queryFn: () => getEnChapterSlots() }, useAppQueryClient())

// --- Conținut: clasă → carte → capitol → exerciții (nothing is asked for while the level above is not open) ---
export const useBooks = (classId: number | null) =>
  useQuery({
    queryKey: queryKeys.content.books(classId ?? 0), queryFn: () => listBooks(classId!), enabled: classId !== null,
  }, useAppQueryClient())
export const useContentChapters = (bookId: number | null) =>
  useQuery({
    queryKey: queryKeys.content.chapters(bookId ?? 0), queryFn: () => listChapters(bookId!), enabled: bookId !== null,
  }, useAppQueryClient())
export const useExercises = (chapterId: number | null) =>
  useQuery({
    queryKey: queryKeys.content.exercises(chapterId ?? 0), queryFn: () => listExercises(chapterId!), enabled: chapterId !== null,
  }, useAppQueryClient())

/** The principal's board; `load` lets a test hand in its own reader. */
export const usePrincipalClasses = (load = listPrincipalClasses) =>
  useQuery({ queryKey: queryKeys.principal.classes(), queryFn: () => load() }, useAppQueryClient())
/** One class for the principal; `load` lets a test hand in its own reader. */
export const usePrincipalClass = (classId: number, load = getPrincipalClass) =>
  useQuery({ queryKey: queryKeys.principal.class(classId), queryFn: () => load(classId) }, useAppQueryClient())

/**
 * One round of a chapter's practice: a session in progress, so it is read once per visit and never refreshed under the
 * student (no refresh on focus, after a save or on reconnect), and dropped when the page closes - the next visit
 * starts a new round, as before.
 */
/**
 * A session in progress (a practice round, the daily review, the formula drill): read once when the page opens and
 * never again under the student, who answers it one question at a time. Dropped when the page closes, so the next
 * visit starts from the server; a new round is a new key, not a refetch.
 */
const SESSION = {
  staleTime: Infinity,
  gcTime: 0,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  retry: false,
} as const

export const useChapterPracticeRound = (chapterId: number, round: number) =>
  useQuery({
    queryKey: queryKeys.practice.round(chapterId, round),
    queryFn: () => getChapterPractice(chapterId, round),
    ...SESSION,
  }, useAppQueryClient())
export const useReviewSession = () =>
  useQuery({ queryKey: queryKeys.student.reviewSession(), queryFn: () => getReviewToday(), ...SESSION }, useAppQueryClient())
/** „Problema zilei”, read once today's grile are done; then it stays as it is while the student works on it. */
export const useDailyProblem = (grileDone: boolean) =>
  useQuery({ queryKey: queryKeys.student.dailyProblem(), queryFn: () => getDailyProblem(), enabled: grileDone, ...SESSION },
    useAppQueryClient())
export const useFormulaDrill = () =>
  useQuery({ queryKey: queryKeys.formulas.drill(), queryFn: () => getFormulaDrill(), ...SESSION }, useAppQueryClient())
/**
 * A print page's data, read once like a session: the page opens the print dialog when it arrives, so a refetch after
 * the dialog closes (the window gets its focus back) would print a second time. `load` comes from the page (a print
 * may need more than one call, or QR codes that only that page loads).
 */
export const usePrintData = <T,>(queryKey: QueryKey, load: () => Promise<T>) =>
  useQuery({ queryKey, queryFn: load, ...SESSION }, useAppQueryClient())

// --- „Din poze (AI)” and the paper sheets ---
export const useAiImports = () =>
  useQuery({ queryKey: queryKeys.aiImports.recent(), queryFn: () => listAiImports() }, useAppQueryClient())
const stillReading = (ai: AiImport | undefined) => ai?.status === 'QUEUED' || ai?.status === 'RUNNING'
/**
 * One reading: asked again every `pollMs` while the pages are still being read (on in a background tab too, as the
 * teacher may wait elsewhere), then left alone - the review below it is the teacher's draft, a session.
 */
export const useAiImport = (id: number, pollMs: number) =>
  useQuery({
    queryKey: queryKeys.aiImports.detail(id),
    queryFn: () => getAiImport(id),
    ...SESSION,
    refetchInterval: (query) => (stillReading(query.state.data) ? pollMs : false),
    refetchIntervalInBackground: true,
  }, useAppQueryClient())
export const usePaperPrint = (printId: number) =>
  useQuery({ queryKey: queryKeys.papers.print(printId), queryFn: () => getPaperPrint(printId) }, useAppQueryClient())

// --- Formula sheet and simulations ---
export const useFormulaSheet = () =>
  useQuery(keptOffline(queryKeys.formulas.sheet(), () => getFormulaSheet()), useAppQueryClient())
export const useSimulationHistory = () =>
  useQuery({ queryKey: queryKeys.student.simulations(), queryFn: () => getSimulationHistory() }, useAppQueryClient())
export const useSelfGradeSheet = (attemptId: number) =>
  useQuery({ queryKey: queryKeys.student.selfGrade(attemptId), queryFn: () => getSelfGradeSheet(attemptId) },
    useAppQueryClient())

// --- What the server has switched on (a button just stays hidden while unknown or on an error) ---
/** The school's EN exam date: `null` when none is set yet (undefined only until the first answer). */
export const useEnExamDate = () =>
  useQuery({ queryKey: queryKeys.settings.enExamDate(), queryFn: () => getEnExamDate() }, useAppQueryClient())
/** This month's AI usage; `load` lets a test hand in its own answer. */
export const useAiUsage = (load = getAiUsage) =>
  useQuery({ queryKey: queryKeys.settings.aiUsage(), queryFn: () => load() }, useAppQueryClient())
export const useAiImportSettings = () =>
  useQuery({ queryKey: queryKeys.settings.aiImport(), queryFn: () => getAiImportSettings() }, useAppQueryClient())
export const useAiImportOn = () => useAiImportSettings().data?.enabled ?? false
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
export const useDifferentiatedLevels = (id: number) =>
  useQuery({ queryKey: queryKeys.assignments.levels(id), queryFn: () => getDifferentiatedLevels(id) }, useAppQueryClient())

// --- Corectură și conturi ---
export const useGradingQueue = (status: QuizAttemptStatus, enabled = true) =>
  useQuery({ queryKey: queryKeys.grading.queue(status), queryFn: () => listAttemptsForGrading(status), enabled }, useAppQueryClient())
/**
 * „Test asemănător”: read once while the dialog is open (doc rule 7). The teacher's picks are indexes into the
 * candidates, so a refresh under them could swap the questions they chose.
 */
export const useFollowUpProposal = (attemptId: number, load: (attemptId: number) => Promise<FollowUpProposal>) =>
  useQuery({ queryKey: queryKeys.grading.followUp(attemptId), queryFn: () => load(attemptId), ...SESSION }, useAppQueryClient())
/**
 * Questions of older tests a homework can ask again: read once per class and test while the dialog is open, since the
 * teacher picks from this list. No target (no class chosen yet) = nothing asked for.
 */
export const useEarlierQuestions = (target: EarlierQuestionsTarget | null, load = getEarlierQuestions) =>
  useQuery({ queryKey: queryKeys.assignments.earlier(target), queryFn: () => load(target!), enabled: target !== null, ...SESSION },
    useAppQueryClient())
/** Accounts waiting for approval: only an admin may ask, so nothing is asked for otherwise. */
export const usePendingUsers = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.users.pending(), queryFn: () => listPendingUsers(), enabled }, useAppQueryClient())
export const useActiveUsers = (role: Role, enabled = true) =>
  useQuery({ queryKey: queryKeys.users.active(role), queryFn: () => listActiveUsers(role), enabled }, useAppQueryClient())
/** The admin's single-use teacher links, newest first. */
export const useAdminInvites = () =>
  useQuery({ queryKey: queryKeys.users.invites(), queryFn: () => listAdminInvites() }, useAppQueryClient())
/** Classes and latest result per student, for the student list. */
export const useStudentRows = () =>
  useQuery({ queryKey: queryKeys.users.rows(), queryFn: () => listStudentRows() }, useAppQueryClient())

/** The teacher's live tests still running; never from the cache, one may have started or ended since the last look. */
export const useRunningLive = () =>
  useQuery({ queryKey: queryKeys.live.running(), queryFn: () => listRunningLive(), staleTime: 0, gcTime: 0 }, useAppQueryClient())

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
/** The tests the student may take, for Acasă (the list page reads them together with the rest: useStudentQuizList). */
export const useOfferedTests = () =>
  useQuery({ queryKey: queryKeys.student.offeredTests(), queryFn: () => getStudentQuizzes() }, useAppQueryClient())
export const useReviewToday = () =>
  useQuery({ queryKey: queryKeys.student.review(), queryFn: () => getReviewToday() }, useAppQueryClient())
export const useGamification = () =>
  useQuery({ queryKey: queryKeys.student.gamification(), queryFn: () => getGamification() }, useAppQueryClient())
export const useMentalMath = () =>
  useQuery({ queryKey: queryKeys.student.mentalMath(), queryFn: () => getMentalMath() }, useAppQueryClient())
export const useMyEnGoal = () =>
  useQuery({ queryKey: queryKeys.student.enGoal(), queryFn: () => getMyEnGoal() }, useAppQueryClient())
export const useMyStudyPlan = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.student.studyPlan(), queryFn: () => getMyStudyPlan(), enabled }, useAppQueryClient())
export const useOpenMistakes = () => useMistakeNotebook('open')
/** One tab of the mistake notebook: switching tabs never shows the other tab's mistakes. */
export const useMistakeNotebook = (status: MistakeStatus) =>
  useQuery({ queryKey: queryKeys.student.mistakes(status), queryFn: () => getMistakeNotebook(status) }, useAppQueryClient())
export const useMyProgress = () =>
  useQuery({ queryKey: queryKeys.student.progress(), queryFn: () => getMyProgress() }, useAppQueryClient())
export const useLeaderboard = () =>
  useQuery({ queryKey: queryKeys.student.leaderboard(), queryFn: () => getLeaderboard() }, useAppQueryClient())
export const useMyMastery = () =>
  useQuery({ queryKey: queryKeys.student.mastery(), queryFn: () => getMyMastery() }, useAppQueryClient())
export const useMyEnMastery = (enabled = true) =>
  useQuery({ queryKey: queryKeys.student.enMastery(), queryFn: () => getMyEnMastery(), enabled }, useAppQueryClient())
export const useWeakSpots = (enabled = true) =>
  useQuery({ queryKey: queryKeys.student.weakSpots(), queryFn: () => getWeakSpots(), enabled }, useAppQueryClient())
/** The weekly summary: the student's own (no childId) or a parent's child; null before the first Monday. */
export const useLatestDigest = (childId?: number) =>
  useQuery({
    queryKey: childId === undefined ? queryKeys.student.digest() : queryKeys.parent.digest(childId),
    queryFn: () => (childId === undefined ? getMyLatestDigest() : getChildLatestDigest(childId)),
  }, useAppQueryClient())

/** „Anul tău în cifre": the student's own (no childId) or a parent's child. */
export const useYearSummary = (childId?: number) =>
  useQuery({
    queryKey: childId === undefined ? queryKeys.student.year() : queryKeys.parent.year(childId),
    queryFn: () => (childId === undefined ? getMyYear() : getChildYear(childId)),
  }, useAppQueryClient())

export const useTeacherDigest = () =>
  useQuery({ queryKey: queryKeys.teacherDigest(), queryFn: () => getTeacherDigest() }, useAppQueryClient())

/** Whose EN estimate and target: the student's own (neither id), a parent's child or, for the teacher, any student. */
export interface Whose { childId?: number; studentId?: number }
export const useEnPrediction = ({ childId, studentId }: Whose) =>
  useQuery({
    queryKey: childId !== undefined ? queryKeys.parent.enPrediction(childId)
      : studentId !== undefined ? queryKeys.studentProfile.enPrediction(studentId) : queryKeys.student.enPrediction(),
    queryFn: () => (childId !== undefined ? getChildEnPrediction(childId)
      : studentId !== undefined ? getStudentEnPrediction(studentId) : getMyEnPrediction()),
  }, useAppQueryClient())
/** The student's own target is the same entry as the home's (useMyEnGoal). */
export const useEnGoal = ({ childId, studentId }: Whose) =>
  useQuery({
    queryKey: childId !== undefined ? queryKeys.parent.enGoal(childId)
      : studentId !== undefined ? queryKeys.studentProfile.enGoal(studentId) : queryKeys.student.enGoal(),
    queryFn: () => (childId !== undefined ? getChildEnGoal(childId)
      : studentId !== undefined ? getStudentEnGoal(studentId) : getMyEnGoal()),
  }, useAppQueryClient())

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

/** The student's own result; `load` lets the page add what follows from opening it (see AttemptResultPage). */
export const useAttemptResult = (attemptId: number, load = getAttemptResult) =>
  useQuery({ queryKey: queryKeys.student.result(attemptId), queryFn: () => load(attemptId) }, useAppQueryClient())
export type ConversationReader = 'staff' | 'parent' | 'student'
export type ConversationItem = Pick<ItemResultDto, 'itemId' | 'image' | 'barem' | 'parts'>
/** The question a conversation is about, read from the paper as `reader` may see it: the server leaves out a hidden key. */
export const useConversationItem = (conversation: ConversationSummary, reader: ConversationReader) =>
  useQuery({
    queryKey: queryKeys.messages.question(conversation.id),
    queryFn: async (): Promise<ConversationItem | null> => {
      const attemptId = conversation.attemptId!
      const paper = await (reader === 'staff' ? getAttemptForGrading(attemptId)
        : reader === 'parent' ? getChildAttemptResult(conversation.studentId, attemptId) : getAttemptResult(attemptId))
      const items: ConversationItem[] = paper.items
      return items.find((i) => i.itemId === conversation.itemId) ?? null
    },
    enabled: conversation.attemptId !== null,
  }, useAppQueryClient())
/** The questions still to correct, read once: one answered since stays in the list, with its verdict on the page. */
export const useCorrections = (attemptId: number, load = getCorrections) =>
  useQuery({
    queryKey: queryKeys.student.corrections(attemptId), queryFn: () => load(attemptId), staleTime: Infinity, gcTime: 0,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  }, useAppQueryClient())
export const useSimulationReport = (attemptId: number) =>
  useQuery({ queryKey: queryKeys.student.simulationReport(attemptId), queryFn: () => getSimulationReport(attemptId) },
    useAppQueryClient())

export const useMyAttempts = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.student.attempts(), queryFn: () => getMyAttempts(), enabled }, useAppQueryClient())

// --- Meniul: mesaje și notificări ---
export const useMessageUnreadCount = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.messages.unread(), queryFn: () => getMessageUnreadCount(), enabled }, useAppQueryClient())
/** The bell's number, asked for again every `pollMs` while the tab is in view (never in a hidden tab). */
export const useUnreadNotificationCount = (pollMs: number) =>
  useQuery({
    queryKey: queryKeys.notifications.unread(),
    queryFn: () => getUnreadNotificationCount(),
    refetchInterval: pollMs,
  }, useAppQueryClient())
/** The latest notifications, asked for each time the bell opens (the last list shows meanwhile). */
export const useNotifications = (open: boolean) =>
  useQuery({
    queryKey: queryKeys.notifications.list(),
    queryFn: () => listNotifications(),
    enabled: open,
    staleTime: 0,
    retry: false,
  }, useAppQueryClient())

/**
 * The menu's numbers on a page change: each of these keys is asked for again only when it is old (older than 30 s, or
 * marked old by a save) and shown somewhere, and never twice at once. A page that says a number changed
 * (NAV_COUNTS_CHANGED) has them asked for again at once.
 */
export function useCountsFollowPages(pathname: string, keys: readonly QueryKey[]) {
  const client = useAppQueryClient()
  useEffect(() => {
    for (const queryKey of keys) void client.refetchQueries({ queryKey, type: 'active', stale: true }, { cancelRefetch: false })
  }, [client, keys, pathname])
  useEffect(() => {
    const changed = () => {
      for (const queryKey of keys) void client.invalidateQueries({ queryKey })
    }
    window.addEventListener(NAV_COUNTS_CHANGED, changed)
    return () => window.removeEventListener(NAV_COUNTS_CHANGED, changed)
  }, [client, keys])
}

// --- Elevul văzut de profesor ---
export const useStudentWeakSpots = (studentId: number) =>
  useQuery({ queryKey: queryKeys.studentProfile.weakSpots(studentId), queryFn: () => getStudentWeakSpots(studentId) }, useAppQueryClient())
export const useStudentStudyPlan = (studentId: number) =>
  useQuery({ queryKey: queryKeys.studentProfile.studyPlan(studentId), queryFn: () => getStudentStudyPlan(studentId) }, useAppQueryClient())

// --- Caietul de greșeli văzut de alții ---
export const useStudentMistakes = (studentId: number) =>
  useQuery({ queryKey: queryKeys.mistakes.student(studentId), queryFn: () => getStudentMistakes(studentId) }, useAppQueryClient())
export const useChildMistakeSummary = (childId: number) =>
  useQuery({ queryKey: queryKeys.mistakes.child(childId), queryFn: () => getChildMistakeSummary(childId) }, useAppQueryClient())

// --- Greșeli tipice ---
export const useMisconceptionCatalogue = (enabled = true) =>
  useQuery({ queryKey: queryKeys.misconceptions.catalogue(), queryFn: () => listMisconceptions(), enabled },
    useAppQueryClient())
export const useUntaggedExplanations = () =>
  useQuery({ queryKey: queryKeys.misconceptions.untagged(), queryFn: () => listUntaggedExplanations() }, useAppQueryClient())
/** A student's typical mistakes: their own (no ids), a parent's child or, for the teacher, any student. */
export const useStudentMisconceptions = ({ childId, studentId }: Whose) =>
  useQuery({
    queryKey: childId !== undefined ? queryKeys.misconceptions.child(childId)
      : studentId !== undefined ? queryKeys.studentProfile.misconceptions(studentId) : queryKeys.misconceptions.mine(),
    queryFn: () => (childId !== undefined ? getChildMisconceptions(childId)
      : studentId !== undefined ? getStudentMisconceptions(studentId) : getMyMisconceptions()),
  }, useAppQueryClient())

// --- Fișa elevului (profesorul) ---
/** The top of the student's page, read together; `load` is the page's (it knows what goes in it). */
export const useStudentCore = <T,>(studentId: number, load: () => Promise<T>) =>
  useQuery({ queryKey: queryKeys.studentProfile.core(studentId), queryFn: () => load() }, useAppQueryClient())
export const useStudentMastery = (studentId: number) =>
  useQuery({ queryKey: queryKeys.studentProfile.mastery(studentId), queryFn: () => getStudentMastery(studentId) },
    useAppQueryClient())
export const useStudentEnMastery = (studentId: number) =>
  useQuery({ queryKey: queryKeys.studentProfile.enMastery(studentId), queryFn: () => getStudentEnMastery(studentId) },
    useAppQueryClient())
export const useStudentReview = (studentId: number) =>
  useQuery({ queryKey: queryKeys.studentProfile.review(studentId), queryFn: () => getStudentReview(studentId) },
    useAppQueryClient())

// --- Părintele ---
export const useMyChildren = (enabled = true) =>
  useQuery({ queryKey: queryKeys.parent.children(), queryFn: () => listMyChildren(), enabled }, useAppQueryClient())
export const useChildAttemptResult = (childId: number, attemptId: number) =>
  useQuery({
    queryKey: queryKeys.parent.attemptResult(childId, attemptId), queryFn: () => getChildAttemptResult(childId, attemptId),
  }, useAppQueryClient())
export const useSentReport = (childId: number, reportId: number) =>
  useQuery({ queryKey: queryKeys.parent.report(childId, reportId), queryFn: () => getSentReport(childId, reportId) },
    useAppQueryClient())
export const useChildStudyPlan = (childId: number) =>
  useQuery({ queryKey: queryKeys.parent.studyPlan(childId), queryFn: () => getChildStudyPlan(childId) }, useAppQueryClient())

/** The parent's home, every child's card read together; `load` is the page's (it knows what goes in a card). */
export const useParentHome = <T,>(load: () => Promise<T>) =>
  useQuery({ queryKey: queryKeys.parent.home(), queryFn: () => load() }, useAppQueryClient())
/** The child's papers, grades over time and homework, read together (the name comes from useMyChildren). */
export const useChildCore = (childId: number) =>
  useQuery({
    queryKey: queryKeys.parent.child(childId),
    queryFn: async () => {
      const [attempts, progress, assignments] =
        await Promise.all([getChildAttempts(childId), getChildProgress(childId), getChildAssignments(childId)])
      return { attempts, progress, assignments }
    },
  }, useAppQueryClient())
export const useChildMastery = (childId: number) =>
  useQuery({ queryKey: queryKeys.parent.mastery(childId), queryFn: () => getChildMastery(childId) }, useAppQueryClient())
export const useChildEnMastery = (childId: number) =>
  useQuery({ queryKey: queryKeys.parent.enMastery(childId), queryFn: () => getChildEnMastery(childId) }, useAppQueryClient())
/** „Ce poți face acasă": the card is an extra, so one that did not load is simply not shown. */
export const useChildTips = (childId: number) =>
  useQuery({ queryKey: queryKeys.parent.tips(childId), queryFn: () => getChildTips(childId) }, useAppQueryClient())
export const useChildBadges = (childId: number) =>
  useQuery({ queryKey: queryKeys.parent.badges(childId), queryFn: () => getChildBadges(childId) }, useAppQueryClient())
/** „De lucrat acum”: the child's weak EN chapters; one that cannot be read counts as none. */
export const useChildWeakSpots = (childId: number) =>
  useQuery({
    queryKey: queryKeys.parent.weakSpots(childId), queryFn: () => getChildWeakSpots(childId).catch(() => []),
  }, useAppQueryClient())
export const useSentReports = (childId: number) =>
  useQuery({ queryKey: queryKeys.parent.sentReports(childId), queryFn: () => listSentReports(childId) }, useAppQueryClient())
/** The announcements a student or a parent reads. */
export const useMyAnnouncements = (role: 'STUDENT' | 'PARENT') =>
  useQuery({ queryKey: queryKeys.announcements.mine(role), queryFn: () => getMyAnnouncements(role) }, useAppQueryClient())

// --- acordul pentru cont (V127) ---
/** Who answers for the data and which AI functions are on: the same for everyone, so kept until the tab closes. */
export const usePrivacyInfo = () =>
  useQuery({ queryKey: queryKeys.consent.privacy(), queryFn: () => getPrivacyInfo(), staleTime: Infinity }, useAppQueryClient())
/** The student's own agreement; while a parent or the teacher is awaited it is asked again every `pollMs`. */
export const useMyConsent = (enabled: boolean, pollMs?: number) =>
  useQuery({
    queryKey: queryKeys.consent.mine(),
    queryFn: () => getMyConsent(),
    enabled,
    refetchInterval: (query) => (['WAITING', 'TO_CONFIRM'].includes(query.state.data?.state ?? '') ? pollMs ?? false : false),
  }, useAppQueryClient())
export const useChildConsents = (enabled = true) =>
  useQuery({ queryKey: queryKeys.consent.children(), queryFn: () => listChildConsents(), enabled }, useAppQueryClient())
export const useStudentConsents = () =>
  useQuery({ queryKey: queryKeys.consent.students(), queryFn: () => listStudentConsents() }, useAppQueryClient())

// --- Contul meu ---
export const useTwoFactorStatus = () =>
  useQuery({ queryKey: queryKeys.account.twoFactor(), queryFn: () => getTwoFactorStatus() }, useAppQueryClient())
/** „Nu înțeleg…”: shown on every page of a student, so asked once and kept 30 s like the rest. */
export const useStudentTutor = () =>
  useQuery({ queryKey: queryKeys.student.tutor(), queryFn: () => getStudentTutor() }, useAppQueryClient())
export const useAccount = () =>
  useQuery({ queryKey: queryKeys.account.me(), queryFn: () => getAccount() }, useAppQueryClient())
export const useSessions = () =>
  useQuery({ queryKey: queryKeys.account.sessions(), queryFn: () => listSessions() }, useAppQueryClient())
/** The push settings and the devices subscribed, read together like the section shows them. */
export interface PushSettingsData {
  preferences: PushPreferences
  devices: PushDevice[]
}
export const usePushSettings = () =>
  useQuery({
    queryKey: queryKeys.account.push(),
    queryFn: async (): Promise<PushSettingsData> => {
      const [preferences, devices] = await Promise.all([getNotificationPreferences(), listPushDevices()])
      return { preferences, devices }
    },
  }, useAppQueryClient())
/** Whether this installation sends push at all: it has a public key only then (no retry, a refusal is the answer). */
export const usePushAvailable = () =>
  useQuery({
    queryKey: queryKeys.account.pushAvailable(),
    queryFn: () => getPushPublicKey().then(() => true, () => false),
  }, useAppQueryClient()).data ?? false
export const useMessagingSettings = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.account.messaging(), queryFn: () => getMessagingSettings(), enabled }, useAppQueryClient())

// --- Jurnal ---
/**
 * The journal for these filters, a page of `limit` rows at a time, newest first: `fetchNextPage` asks for the rows
 * before the last one shown. A refresh reads again every page already open.
 */
export const useAuditLog = (query: AuditQuery, limit: number) =>
  useInfiniteQuery({
    queryKey: queryKeys.audit.log(query),
    queryFn: ({ pageParam }) => getAuditLog({ ...query, before: pageParam, limit }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  }, useAppQueryClient())

/** The messages this person sent with „Spune-ne ce nu merge”, and the answers. */
export const useMyFeedback = () =>
  useQuery({ queryKey: queryKeys.feedback.mine(), queryFn: listMyFeedback }, useAppQueryClient())

/** Only an admin may ask, so nothing is asked for otherwise. */
export const useFeedback = (status: FeedbackStatus | undefined, enabled = true) =>
  useQuery({ queryKey: queryKeys.feedback.list(status), queryFn: () => listFeedback(status), enabled }, useAppQueryClient())
export const useUsage = (days: number) =>
  useQuery({ queryKey: queryKeys.usage.days(days), queryFn: () => getUsage(days) }, useAppQueryClient())

// --- Rapoarte, școli, culegere, calendar ---
export const useClassReports = (classId: number, from: string, to: string) =>
  useQuery({
    queryKey: queryKeys.reports.class(classId, from, to),
    queryFn: () => listClassReports(classId, from, to),
  }, useAppQueryClient())
export const useSchools = () =>
  useQuery({ queryKey: queryKeys.schools.list(), queryFn: () => listSchools() }, useAppQueryClient())
export const useSchoolMembers = (schoolId: number) =>
  useQuery({ queryKey: queryKeys.schools.members(schoolId), queryFn: () => listSchoolMembers(schoolId) }, useAppQueryClient())
export const useRecapExercises = () =>
  useQuery({ queryKey: queryKeys.recap.exercises(), queryFn: () => listRecapExercises() }, useAppQueryClient())
/** The events from `from` to `to` (a parent's: of one child); nothing is asked for while `enabled` is false. */
export const useCalendarEvents = (from: string, to: string, studentId: number | undefined, enabled = true) =>
  useQuery({
    queryKey: queryKeys.calendar.events(from, to, studentId),
    queryFn: () => getCalendarEvents(from, to, studentId),
    enabled,
  }, useAppQueryClient())
export const useCalendarSubscription = () =>
  useQuery({ queryKey: queryKeys.calendar.subscription(), queryFn: () => getCalendarSubscription() }, useAppQueryClient())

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
