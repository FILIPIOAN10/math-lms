import type { AuditQuery, EarlierQuestionsTarget, FeedbackStatus, MistakeStatus, QuizAttemptStatus, Role } from '@/lib/api'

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
    /** The teacher's folders, and the folder of each test. */
    folders: () => ['quizzes', 'folders'] as const,
    /** The teacher's tests where students asked „De ce am greșit?” and wait. */
    explanationRequests: () => ['quizzes', 'explanationRequests'] as const,
    /** The questions students flagged as wrong, waiting for the teacher. */
    itemFlags: () => ['quizzes', 'itemFlags'] as const,
    /** „Corecturi pentru puncte”: the test's switch. */
    corrections: (quizId: number) => ['quizzes', 'corrections', quizId] as const,
    /** „Ordine diferită la fiecare elev”: the test's two shuffle switches. */
    shuffle: (quizId: number) => ['quizzes', 'shuffle', quizId] as const,
    /** „Pe elevi” on a test's statistics. */
    students: (quizId: number) => ['quizzes', 'students', quizId] as const,
    /** A test's statistics: per question, per option, per student. */
    stats: (quizId: number) => ['quizzes', 'stats', quizId] as const,
    /** „Propuneri AI automate” on one test. */
    autoProposals: (quizId: number) => ['quizzes', 'autoProposals', quizId] as const,
    /** „Din șablon”: the built-in templates and the teacher's own. */
    templates: () => ['quizzes', 'templates'] as const,
  },
  classes: {
    all: ['classes'] as const,
    list: () => ['classes', 'list'] as const,
    summaries: () => ['classes', 'summaries'] as const,
    /** „Arhivă” on Clase, and the gradebook of a class in it. */
    archived: () => ['classes', 'archived'] as const,
    gradebook: (classId: number) => ['classes', 'gradebook', classId] as const,
    /** A student's own classes (a parent's and staff's come from `list`, filtered by the server). */
    mine: () => ['classes', 'mine'] as const,
    /** Whether the class's weekly leaderboard is on (the teacher's switch). */
    leaderboard: (classId: number) => ['classes', 'leaderboard', classId] as const,
    /** What the class asked the AI box and the lessons did not answer. */
    tutorQuestions: (classId: number) => ['classes', 'tutorQuestions', classId] as const,
    /** The teacher's announcements for the class (the readers' own lists are apart). */
    announcements: (classId: number) => ['classes', 'announcements', classId] as const,
    /** „Invită elevi”: the class's active invite links. */
    invites: (classId: number) => ['classes', 'invites', classId] as const,
    /** „Pe capitole”: the class's maps (chapters, EN chapters), the daily review and the EN targets. */
    mastery: (classId: number) => ['classes', 'mastery', classId] as const,
    enMastery: (classId: number) => ['classes', 'enMastery', classId] as const,
    groups: (classId: number, choice: object, draw: number) => ['classes', 'groups', classId, choice, draw] as const,
    review: (classId: number) => ['classes', 'review', classId] as const,
    enGoals: (classId: number) => ['classes', 'enGoals', classId] as const,
    /** „Greșeli tipice” on the class page. */
    misconceptions: (classId: number) => ['classes', 'misconceptions', classId] as const,
  },
  /** The agreements for the students' accounts (V127), and what the privacy page asks the server. */
  consent: {
    all: ['consent'] as const,
    privacy: () => ['consent', 'privacy'] as const,
    mine: () => ['consent', 'mine'] as const,
    children: () => ['consent', 'children'] as const,
    students: () => ['consent', 'students'] as const,
  },
  /** One student as the teacher sees them on the student's page. */
  studentProfile: {
    all: ['studentProfile'] as const,
    weakSpots: (studentId: number) => ['studentProfile', 'weakSpots', studentId] as const,
    studyPlan: (studentId: number) => ['studentProfile', 'studyPlan', studentId] as const,
    enPrediction: (studentId: number) => ['studentProfile', 'enPrediction', studentId] as const,
    enGoal: (studentId: number) => ['studentProfile', 'enGoal', studentId] as const,
    /** The top of the student's page: profile, papers, homework and grades over time, read together. */
    core: (studentId: number) => ['studentProfile', 'core', studentId] as const,
    mastery: (studentId: number) => ['studentProfile', 'mastery', studentId] as const,
    enMastery: (studentId: number) => ['studentProfile', 'enMastery', studentId] as const,
    review: (studentId: number) => ['studentProfile', 'review', studentId] as const,
    misconceptions: (studentId: number) => ['studentProfile', 'misconceptions', studentId] as const,
  },
  content: {
    all: ['content'] as const,
    books: (classId: number) => ['content', 'books', classId] as const,
    chapters: (bookId: number) => ['content', 'chapters', bookId] as const,
    exercises: (chapterId: number) => ['content', 'exercises', chapterId] as const,
  },
  chapters: {
    all: ['chapters'] as const,
    options: () => ['chapters', 'options'] as const,
    en: () => ['chapters', 'en'] as const,
    /** One EN chapter page (what the student reads and the teacher fills). */
    enPage: (id: number) => ['chapters', 'enPage', id] as const,
    enLesson: (id: number) => ['chapters', 'enLesson', id] as const,
    /** The written lesson of a chapter (the AI draft the teacher reviews, or the approved text). */
    /** „Ai înțeles?”: the questions under a chapter's lesson. */
    checks: (id: number) => ['chapters', 'checks', id] as const,
    writtenLesson: (id: number) => ['chapters', 'writtenLesson', id] as const,
    /** The AI writing that lesson: where it got to. */
    lessonRun: (id: number) => ['chapters', 'lessonRun', id] as const,
    enSlots: () => ['chapters', 'enSlots'] as const,
    /** Every lesson drawing by chapter (the teacher approves them); the pictures are plain image addresses. */
    drawings: () => ['chapters', 'drawings'] as const,
  },
  practice: {
    all: ['practice'] as const,
    round: (chapterId: number, round: number) => ['practice', chapterId, round] as const,
  },
  /** A print page's data: read once when it opens (see usePrintData). */
  print: {
    all: ['print'] as const,
    test: (printId: number, withQr: boolean) => ['print', 'test', printId, withQr] as const,
    reports: (classId: number, from: string, to: string) => ['print', 'reports', classId, from, to] as const,
    formulas: () => ['print', 'formulas'] as const,
    mistakes: () => ['print', 'mistakes'] as const,
    diploma: (childId: string | null) => ['print', 'diploma', childId] as const,
  },
  papers: {
    all: ['papers'] as const,
    print: (printId: number) => ['papers', 'print', printId] as const,
  },
  aiImports: {
    all: ['aiImports'] as const,
    recent: () => ['aiImports', 'recent'] as const,
    detail: (id: number) => ['aiImports', 'detail', id] as const,
  },
  formulas: {
    all: ['formulas'] as const,
    sheet: () => ['formulas', 'sheet'] as const,
    drill: () => ['formulas', 'drill'] as const,
  },
  glossary: {
    all: () => ['glossary'] as const,
  },
  /** „Greșeli tipice”: the shared catalogue, the explanations not tagged yet, and each person's own list. */
  misconceptions: {
    all: ['misconceptions'] as const,
    catalogue: () => ['misconceptions', 'catalogue'] as const,
    untagged: () => ['misconceptions', 'untagged'] as const,
    mine: () => ['misconceptions', 'mine'] as const,
    child: (childId: number) => ['misconceptions', 'child', childId] as const,
  },
  /** What the teachers announced, as a student or a parent reads it (the teacher's own list is under classes). */
  announcements: {
    all: ['announcements'] as const,
    mine: (role: 'STUDENT' | 'PARENT') => ['announcements', 'mine', role] as const,
  },
  principal: {
    all: ['principal'] as const,
    class: (classId: number) => ['principal', 'class', classId] as const,
    classes: () => ['principal', 'classes'] as const,
  },
  settings: {
    all: ['settings'] as const,
    aiImport: () => ['settings', 'aiImport'] as const,
    aiGrading: () => ['settings', 'aiGrading'] as const,
    tutor: () => ['settings', 'tutor'] as const,
    /** The school's EN exam date, which every student's plan counts down to. */
    enExamDate: () => ['settings', 'enExamDate'] as const,
    /** This month's AI calls and tokens (admin). */
    aiUsage: () => ['settings', 'aiUsage'] as const,
  },
  assignments: {
    all: ['assignments'] as const,
    list: () => ['assignments', 'list'] as const,
    differentiated: () => ['assignments', 'differentiated'] as const,
    status: (id: number) => ['assignments', 'status', id] as const,
    /** A differentiated homework's result per level. */
    levels: (id: number) => ['assignments', 'levels', id] as const,
    /** Questions of older tests a homework can ask again (read once per class and test, while its dialog is open). */
    earlier: (target: EarlierQuestionsTarget | null) => ['assignments', 'earlier', target] as const,
  },
  grading: {
    all: ['grading'] as const,
    queue: (status: QuizAttemptStatus) => ['grading', 'queue', status] as const,
    /** „Test asemănător”: the replacements proposed for one graded paper (read once per dialog). */
    followUp: (attemptId: number) => ['grading', 'followUp', attemptId] as const,
  },
  live: {
    all: ['live'] as const,
    /** The teacher's live tests nobody ended yet. */
    running: () => ['live', 'running'] as const,
  },
  /** The bell: the unread number (polled) and the latest notifications (read when the bell opens). */
  notifications: {
    all: ['notifications'] as const,
    unread: () => ['notifications', 'unread'] as const,
    list: () => ['notifications', 'list'] as const,
  },
  messages: {
    all: ['messages'] as const,
    unread: () => ['messages', 'unread'] as const,
    /** Mesaje: the conversation list per filter (the page keeps its own state and polls; lib/queryClient readStored). */
    conversations: (filter: string) => ['messages', 'conversations', filter] as const,
    /** The question a conversation is about, from the paper as its reader may see it. */
    question: (conversationId: number) => ['messages', 'question', conversationId] as const,
  },
  users: {
    all: ['users'] as const,
    pending: () => ['users', 'pending'] as const,
    active: (role: Role) => ['users', 'active', role] as const,
    rows: () => ['users', 'rows'] as const,
    /** The admin's single-use teacher links. */
    invites: () => ['users', 'invites'] as const,
  },
  /** One student's mistake notebook as others see it: the teacher (every entry) and the parent (counts only). */
  mistakes: {
    all: ['mistakes'] as const,
    student: (studentId: number) => ['mistakes', 'student', studentId] as const,
    child: (childId: number) => ['mistakes', 'child', childId] as const,
  },
  student: {
    all: ['student'] as const,
    home: () => ['student', 'home'] as const,
    /** „Nu înțeleg…”: whether the AI box is there and how many questions are left today. */
    tutor: () => ['student', 'tutor'] as const,
    quizList: () => ['student', 'quizList'] as const,
    /** The tests offered to the student, alone: Acasă adds them to what the home answer already holds. */
    offeredTests: () => ['student', 'offeredTests'] as const,
    /** The student's attempts alone: the menu's count of new grades. */
    attempts: () => ['student', 'attempts'] as const,
    review: () => ['student', 'review'] as const,
    /** The review page's queue: a session, apart from the home's count so it always starts from the server. */
    reviewSession: () => ['student', 'reviewSession'] as const,
    dailyProblem: () => ['student', 'dailyProblem'] as const,
    simulations: () => ['student', 'simulations'] as const,
    selfGrade: (attemptId: number) => ['student', 'selfGrade', attemptId] as const,
    gamification: () => ['student', 'gamification'] as const,
    mentalMath: () => ['student', 'mentalMath'] as const,
    enGoal: () => ['student', 'enGoal'] as const,
    studyPlan: () => ['student', 'studyPlan'] as const,
    /** The mistake notebook, one entry per tab; the home's count reads the „open” one. */
    mistakes: (status: MistakeStatus) => ['student', 'mistakes', status] as const,
    openMistakes: () => ['student', 'mistakes', 'open'] as const,
    digest: () => ['student', 'digest'] as const,
    year: () => ['student', 'year'] as const,
    /** „Progresul meu”: the graded tests over time, the leaderboard and the levels per chapter. */
    progress: () => ['student', 'progress'] as const,
    leaderboard: () => ['student', 'leaderboard'] as const,
    mastery: () => ['student', 'mastery'] as const,
    enMastery: () => ['student', 'enMastery'] as const,
    /** „Ce merită exersat”: the same list on the progress page and on the EN chapters. */
    weakSpots: () => ['student', 'weakSpots'] as const,
    enPrediction: () => ['student', 'enPrediction'] as const,
    /** The student's own result of one paper. */
    result: (attemptId: number) => ['student', 'result', attemptId] as const,
    corrections: (attemptId: number) => ['student', 'corrections', attemptId] as const,
    simulationReport: (attemptId: number) => ['student', 'simulationReport', attemptId] as const,
  },
  /** „Săptămâna trecută” on the teacher's home page. */
  teacherDigest: () => ['teacherDigest'] as const,
  parent: {
    all: ['parent'] as const,
    children: () => ['parent', 'children'] as const,
    /** A child's paper, a sent report and the EN plan, as the parent reads them. */
    attemptResult: (childId: number, attemptId: number) => ['parent', 'attemptResult', childId, attemptId] as const,
    report: (childId: number, reportId: number) => ['parent', 'report', childId, reportId] as const,
    studyPlan: (childId: number) => ['parent', 'studyPlan', childId] as const,
    digest: (childId: number) => ['parent', 'digest', childId] as const,
    year: (childId: number) => ['parent', 'year', childId] as const,
    enPrediction: (childId: number) => ['parent', 'enPrediction', childId] as const,
    enGoal: (childId: number) => ['parent', 'enGoal', childId] as const,
    /** The parent's home: one card per child, read together. */
    home: () => ['parent', 'home'] as const,
    /** The child's page: papers, grades and homework, then each extra on its own. */
    child: (childId: number) => ['parent', 'child', childId] as const,
    mastery: (childId: number) => ['parent', 'mastery', childId] as const,
    enMastery: (childId: number) => ['parent', 'enMastery', childId] as const,
    badges: (childId: number) => ['parent', 'badges', childId] as const,
    tips: (childId: number) => ['parent', 'tips', childId] as const,
    weakSpots: (childId: number) => ['parent', 'weakSpots', childId] as const,
    sentReports: (childId: number) => ['parent', 'sentReports', childId] as const,
  },
  account: {
    all: ['account'] as const,
    me: () => ['account', 'me'] as const,
    twoFactor: () => ['account', 'twoFactor'] as const,
    sessions: () => ['account', 'sessions'] as const,
    push: () => ['account', 'push'] as const,
    pushAvailable: () => ['account', 'pushAvailable'] as const,
    messaging: () => ['account', 'messaging'] as const,
  },
  audit: {
    all: ['audit'] as const,
    log: (query: AuditQuery) => ['audit', 'log', query] as const,
  },
  /** „Spune-ne ce nu merge”, as the admin reads it. */
  feedback: {
    all: ['feedback'] as const,
    mine: () => ['feedback', 'mine'] as const,
    list: (status: FeedbackStatus | undefined) => ['feedback', 'list', status ?? null] as const,
  },
  /** How often each page is opened (admin). */
  usage: {
    all: ['usage'] as const,
    days: (days: number) => ['usage', 'days', days] as const,
  },
  reports: {
    all: ['reports'] as const,
    class: (classId: number, from: string, to: string) => ['reports', 'class', classId, from, to] as const,
  },
  schools: {
    all: ['schools'] as const,
    list: () => ['schools', 'list'] as const,
    members: (schoolId: number) => ['schools', 'members', schoolId] as const,
  },
  recap: {
    all: ['recap'] as const,
    exercises: () => ['recap', 'exercises'] as const,
  },
  calendar: {
    all: ['calendar'] as const,
    events: (from: string, to: string, studentId: number | undefined) =>
      ['calendar', 'events', from, to, studentId ?? null] as const,
    subscription: () => ['calendar', 'subscription'] as const,
  },
}
