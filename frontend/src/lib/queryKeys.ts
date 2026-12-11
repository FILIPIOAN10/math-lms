import type { QuizAttemptStatus, Role } from '@/lib/api'

/**
 * The keys of the query cache (lib/queryClient), one group per domain. A key holds everything its answer depends on;
 * invalidating a group's `all` refreshes every list and detail of that domain at once.
 */
export const queryKeys = {
  quizzes: {
    all: ['quizzes'] as const,
    list: () => ['quizzes', 'list'] as const,
    summaries: () => ['quizzes', 'summaries'] as const,
    detail: (id: number) => ['quizzes', 'detail', id] as const,
    shared: () => ['quizzes', 'shared'] as const,
  },
  classes: {
    all: ['classes'] as const,
    list: () => ['classes', 'list'] as const,
    summaries: () => ['classes', 'summaries'] as const,
  },
  chapters: {
    all: ['chapters'] as const,
    options: () => ['chapters', 'options'] as const,
    en: () => ['chapters', 'en'] as const,
  },
  settings: {
    all: ['settings'] as const,
    aiImport: () => ['settings', 'aiImport'] as const,
    aiGrading: () => ['settings', 'aiGrading'] as const,
    tutor: () => ['settings', 'tutor'] as const,
  },
  assignments: {
    all: ['assignments'] as const,
    list: () => ['assignments', 'list'] as const,
    differentiated: () => ['assignments', 'differentiated'] as const,
    status: (id: number) => ['assignments', 'status', id] as const,
  },
  grading: {
    all: ['grading'] as const,
    queue: (status: QuizAttemptStatus) => ['grading', 'queue', status] as const,
  },
  users: {
    all: ['users'] as const,
    pending: () => ['users', 'pending'] as const,
    active: (role: Role) => ['users', 'active', role] as const,
    rows: () => ['users', 'rows'] as const,
  },
  student: {
    all: ['student'] as const,
    home: () => ['student', 'home'] as const,
    quizList: () => ['student', 'quizList'] as const,
    review: () => ['student', 'review'] as const,
    gamification: () => ['student', 'gamification'] as const,
    enGoal: () => ['student', 'enGoal'] as const,
    studyPlan: () => ['student', 'studyPlan'] as const,
    openMistakes: () => ['student', 'mistakes', 'open'] as const,
    digest: () => ['student', 'digest'] as const,
  },
}
