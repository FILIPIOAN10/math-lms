export type Role = 'ADMIN' | 'TEACHER' | 'STUDENT' | 'PARENT' | 'PRINCIPAL'

export type AccountStatus =
  | 'PENDING_VERIFICATION'
  | 'PENDING_APPROVAL'
  | 'ACTIVE'
  | 'REJECTED'

export interface User {
  email: string
  fullName: string
  role: Role | null
  status: AccountStatus
  /** F8: two-step sign-in (authenticator app) is on for this account. */
  twoFactorEnabled?: boolean
  /** F8: an admin who must set it up before the staff pages open. */
  twoFactorSetupRequired?: boolean
  /** V88: the guided tour was finished or skipped (it starts once while false). */
  tourCompleted?: boolean
  /** V88: "Primii pași" was put away on Acasă. */
  checklistHidden?: boolean
}

export class ApiError extends Error {
  status: number
  body: string
  headers: Headers | null

  constructor(status: number, body: string, headers: Headers | null = null) {
    super(`API error: ${status}`)
    this.status = status
    this.body = body
    this.headers = headers
  }
}

/** On a refused delete of a test students handed in: how many attempts „Șterge și notele” would take; else null. */
export function handedInAttempts(error: unknown): number | null {
  const value = error instanceof ApiError ? error.headers?.get('X-Handed-In-Attempts') : null
  return value ? Number(value) : null
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'))
  return match ? decodeURIComponent(match[1]) : null
}

function send(path: string, options: RequestInit): Promise<Response> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = new Headers(options.headers)
  // Double-submit CSRF: echo the XSRF-TOKEN cookie on state-changing requests. Read per attempt,
  // so a replay after a refresh echoes whatever token the cookie holds by then.
  if (method !== 'GET' && method !== 'HEAD') {
    const csrfToken = readCookie('XSRF-TOKEN')
    if (csrfToken) {
      headers.set('X-XSRF-TOKEN', csrfToken)
    }
  }
  return fetch(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers,
  })
}

/** Endpoints where a 401 is the real answer, not a stale access token. */
const NO_REFRESH_ON_401 = ['/auth/refresh', '/auth/login', '/auth/logout', '/auth/activity']

let refreshInFlight: Promise<boolean> | null = null

/**
 * Trades the refresh cookie for a fresh access cookie. Concurrent callers share one in-flight
 * request: the backend rotates (and so invalidates) the refresh token on use, so parallel
 * rotations would race and log the user out.
 */
function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null
      })
  }
  return refreshInFlight
}

async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  let response = await send(path, options)

  // The access cookie lasts an hour, the refresh session days. Without this a tab left open past
  // that hour keeps rendering the data it already fetched while every new call 401s — the request
  // is rejected by the authorization filter before reaching a controller, so replaying is safe.
  if (response.status === 401 && !NO_REFRESH_ON_401.includes(path)) {
    if (await refreshSession()) {
      response = await send(path, options)
    }
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new ApiError(response.status, body, response.headers)
  }
  return response
}

async function postJson(path: string, payload: unknown): Promise<Response> {
  return apiFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

async function putJson(path: string, payload: unknown): Promise<Response> {
  return apiFetch(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

async function del(path: string): Promise<void> {
  await apiFetch(path, { method: 'DELETE' })
}

export async function getCurrentUser(): Promise<User> {
  const response = await apiFetch('/auth/me')
  return response.json()
}

/** The signed-in user, or null when the password was right but the authenticator code is still needed (202). */
export async function login(email: string, password: string): Promise<User | null> {
  const response = await postJson('/auth/login', { email, password })
  return response.status === 202 ? null : response.json()
}

/** F8: the second step of a sign-in — a 6-digit code from the app, or a recovery code. */
export async function verifyTwoFactor(code: string): Promise<User> {
  const response = await postJson('/auth/2fa/verify', { code })
  return response.json()
}

export interface TwoFactorStatus {
  enabled: boolean
  required: boolean
  recoveryCodesLeft: number
}

export async function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  const response = await apiFetch('/me/2fa')
  return response.json()
}

/** A new secret for the authenticator app; nothing changes until `enableTwoFactor` proves the app has it. */
export async function startTwoFactorSetup(): Promise<{ secret: string; otpauthUri: string }> {
  const response = await postJson('/me/2fa/setup', {})
  return response.json()
}

/** Turns it on with the app's first code; the recovery codes, shown this once. */
export async function enableTwoFactor(code: string): Promise<string[]> {
  const response = await postJson('/me/2fa/enable', { code })
  return ((await response.json()) as { recoveryCodes: string[] }).recoveryCodes
}

export async function regenerateRecoveryCodes(code: string): Promise<string[]> {
  const response = await postJson('/me/2fa/recovery-codes', { code })
  return ((await response.json()) as { recoveryCodes: string[] }).recoveryCodes
}

export async function disableTwoFactor(code: string): Promise<void> {
  await postJson('/me/2fa/disable', { code })
}

export interface RegisterPayload {
  email: string
  fullName: string
  password: string
  inviteToken: string
}

export async function register(payload: RegisterPayload): Promise<void> {
  await postJson('/auth/register', payload)
}

export async function forgotPassword(email: string): Promise<void> {
  await postJson('/auth/forgot-password', { email })
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await postJson('/auth/reset-password', { token, newPassword })
}

/** What the account became: ACTIVE (it joined through a class/parent link — sign in now) or PENDING_APPROVAL. */
export interface VerifyEmailResult {
  status: AccountStatus
}

export async function verifyEmail(token: string): Promise<VerifyEmailResult> {
  const response = await apiFetch(`/auth/verify-email?token=${encodeURIComponent(token)}`)
  return response.json()
}

/** What a /register?token=… link is for, before the form is filled in. A dead link answers 410 with the reason. */
export interface InvitePreview {
  role: Role
  /** The class a class link enrols into; null for other links. */
  className: string | null
  /** true = a class/parent link: active as soon as the email is confirmed; false = the teacher approves it. */
  direct: boolean
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  const response = await apiFetch(`/public/invites/preview?token=${encodeURIComponent(token)}`)
  return response.json()
}

export async function logout(): Promise<void> {
  await apiFetch('/auth/logout', { method: 'POST' })
}

/**
 * Tells the server the person is still working, so the session does not close after an idle hour. Runs on the
 * refresh cookie alone; 401 = the session is gone. The answer names the idle limit to warn and sign out by.
 */
export async function keepSessionAlive(): Promise<{ idleTimeoutMinutes: number }> {
  const response = await apiFetch('/auth/activity', { method: 'POST' })
  return response.json()
}

// ---------- "Contul meu": own account, sessions, GDPR ----------

export interface Account {
  email: string
  fullName: string
  role: Role | null
  /** Has a password of its own (Google-only accounts do not). */
  hasPassword: boolean
  googleLinked: boolean
  tourCompleted?: boolean
  checklistHidden?: boolean
  /** The Monday summary email (the in-app summary is always there). */
  weeklyDigestEnabled?: boolean
}

/** The guided tour was finished or skipped: it does not start again by itself. */
export async function completeTour(): Promise<void> {
  await postJson('/me/tour/complete', {})
}

/** "Arată din nou turul": it starts again at the next page. */
export async function resetTour(): Promise<void> {
  await postJson('/me/tour/reset', {})
}

/** "Ascunde" on "Primii pași", remembered on every device. */
export async function hideChecklist(): Promise<void> {
  await postJson('/me/checklist/hide', {})
}

export async function setWeeklyDigest(weeklyDigestEnabled: boolean): Promise<void> {
  await putJson('/me/preferences', { weeklyDigestEnabled })
}

export async function getAccount(): Promise<Account> {
  const response = await apiFetch('/me/account')
  return response.json()
}

/** Signs every OTHER device out on success; a wrong current password is a 400 with the reason. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await postJson('/me/password', { currentPassword, newPassword })
}

export interface DeviceSession {
  sessionId: string
  deviceInfo: string
  ipAddress: string
  /** Epoch milliseconds. */
  createdAt: number
  lastUsedAt: number
  /** The browser making this call. */
  current: boolean
}

export async function listSessions(): Promise<DeviceSession[]> {
  const response = await apiFetch('/auth/sessions')
  return response.json()
}

export async function revokeSession(sessionId: string): Promise<void> {
  await del(`/auth/sessions/${encodeURIComponent(sessionId)}`)
}

/** Every device, this one included. */
export async function logoutAll(): Promise<void> {
  await postJson('/auth/logout-all', {})
}

/** What asking for the archive did: queued, still being built, or a fresh link emailed for the one already built. */
export type ExportOutcome = 'QUEUED' | 'ALREADY_BUILDING' | 'LINK_RESENT'

/**
 * GDPR Art. 15: asks for the whole account as a ZIP (profile, classes, attempts, answers, photos). It is built in the
 * background and the download link goes by email (single use, 7 days) — never in this response.
 */
export async function requestMyData(): Promise<ExportOutcome> {
  const response = await postJson('/users/gdpr/export', {})
  return ((await response.json()) as { outcome: ExportOutcome }).outcome
}

/**
 * GDPR Art. 17, step 1: emails a confirmation link; nothing is deleted yet. `password` is required for an account that
 * has one (a wrong one answers 401), null for a Google-only account.
 */
export async function requestAccountErasure(password: string | null): Promise<void> {
  await postJson('/users/gdpr/erase', password === null ? {} : { password })
}

/** Step 2, from the emailed link (no session needed): erases the account. A spent or expired token answers 400. */
export async function confirmAccountErasure(token: string): Promise<void> {
  await apiFetch(`/public/gdpr/erase/confirm?token=${encodeURIComponent(token)}`, { method: 'POST' })
}

export interface PendingUser {
  id: number
  email: string
  fullName: string
  requestedRole: Role | null
  emailVerified: boolean
}

export async function listPendingUsers(): Promise<PendingUser[]> {
  const response = await apiFetch('/admin/users/pending')
  return response.json()
}

export async function approveUser(id: number, role: Role): Promise<User> {
  const response = await postJson(`/admin/users/${id}/approve`, { role })
  return response.json()
}

export async function rejectUser(id: number): Promise<User> {
  const response = await postJson(`/admin/users/${id}/reject`, {})
  return response.json()
}

export interface AdminUserSummary {
  id: number
  email: string
  fullName: string
  role: Role
  parentId: number | null
  parentName: string | null
}

/** What the list of students adds to an account; the scores are null until a test is graded. */
export interface StudentListRow {
  studentId: number
  classes: string[]
  lastScore: number | null
  lastMaxScore: number | null
}

export async function listStudentRows(): Promise<StudentListRow[]> {
  const response = await apiFetch('/admin/students/summary')
  return response.json()
}

export async function listActiveUsers(role: Role): Promise<AdminUserSummary[]> {
  const response = await apiFetch(`/admin/users?role=${role}`)
  return response.json()
}

/**
 * "Șterge elevul" (admins only): the account is anonymised like a GDPR erasure - classes, photos and parent link go,
 * the grades stay without a name. 404 when it is not a student (or is already gone).
 */
export async function removeStudent(studentId: number): Promise<void> {
  await del(`/admin/users/${studentId}`)
}

export async function linkParent(studentId: number, parentId: number): Promise<User> {
  const response = await postJson(`/admin/users/${studentId}/link-parent`, { parentId })
  return response.json()
}

/** A signed registration link (valid 7 days) that grants the invitee the given role. */
export interface Invite {
  role: Role
  url: string
}

export async function createInvite(role: Role): Promise<Invite> {
  const response = await postJson('/admin/invites', { role })
  return response.json()
}

/**
 * A stored invite link (T1): a CLASS link enrols whoever joins in that class, a PARENT link links its one user to the
 * student. Either way the account is active once the email is confirmed — nothing left to approve.
 */
export interface InviteLink {
  id: number
  kind: 'CLASS' | 'PARENT' | 'ADMIN'
  url: string
  uses: number
  maxUses: number
  expiresAt: string
  createdAt: string
  className: string | null
  studentName: string | null
}

/** The class's links that are neither revoked nor expired (full ones included), newest first. */
export async function listClassInvites(classId: number): Promise<InviteLink[]> {
  const response = await apiFetch(`/admin/classes/${classId}/invites`)
  return response.json()
}

export async function listAdminInvites(): Promise<InviteLink[]> {
  const response = await apiFetch(`/admin/invites/admin`)
  return response.json()
}

/** Always single-use, valid for 24 hours; the account it creates waits for an admin's approval. */
export async function createAdminInvite(): Promise<InviteLink> {
  const response = await postJson(`/admin/invites/admin`, {})
  return response.json()
}

/** `maxUses` omitted = the server's default (30). */
export async function createClassInvite(classId: number, maxUses?: number): Promise<InviteLink> {
  const response = await postJson(`/admin/classes/${classId}/invites`, maxUses === undefined ? {} : { maxUses })
  return response.json()
}

/** Single use; replaces the student's earlier unused parent link. 409 if the student already has a parent. */
export async function createParentInvite(studentId: number): Promise<InviteLink> {
  const response = await postJson(`/admin/users/${studentId}/parent-invite`, {})
  return response.json()
}

export async function revokeInviteLink(id: number): Promise<void> {
  await del(`/admin/invite-links/${id}`)
}

// --- Content hierarchy (Faza 2) ---

export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'

export interface SchoolClass {
  id: number
  name: string
  description: string | null
  /** Who owns the class (a TEACHER sees only theirs); null = only admins see it. */
  teacherId: number | null
}

export interface Book {
  id: number
  schoolClassId: number
  title: string
  description: string | null
}

export interface Chapter {
  id: number
  bookId: number
  title: string
  description: string | null
}

export interface Exercise {
  id: number
  chapterId: number
  statement: string
  solution: string | null
  difficulty: Difficulty | null
  version: number
}

export async function listClasses(): Promise<SchoolClass[]> {
  const response = await apiFetch('/classes')
  return response.json()
}

/** The classes the logged-in STUDENT is enrolled in (everyone else uses listClasses). */
export async function listMyClasses(): Promise<SchoolClass[]> {
  const response = await apiFetch('/me/classes')
  return response.json()
}

export async function listBooks(classId: number): Promise<Book[]> {
  const response = await apiFetch(`/classes/${classId}/books`)
  return response.json()
}

export async function listChapters(bookId: number): Promise<Chapter[]> {
  const response = await apiFetch(`/books/${bookId}/chapters`)
  return response.json()
}

export async function listExercises(chapterId: number): Promise<Exercise[]> {
  const response = await apiFetch(`/chapters/${chapterId}/exercises`)
  return response.json()
}

// --- Content admin writes (Faza 2.5) ---

export async function createClass(name: string, description: string | null): Promise<SchoolClass> {
  const response = await postJson('/admin/classes', { name, description })
  return response.json()
}

export async function updateClass(id: number, name: string, description: string | null): Promise<SchoolClass> {
  const response = await putJson(`/admin/classes/${id}`, { name, description })
  return response.json()
}

/** The numbers on a class card; `average` is the mean 1–10 grade of its graded tests, null until one is graded. */
export interface ClassSummary {
  classId: number
  students: number
  quizzes: number
  average: number | null
}

/** Staff: students, tests and mean grade of every class they see. */
export async function listClassSummaries(): Promise<ClassSummary[]> {
  const response = await apiFetch('/admin/classes/summary')
  return response.json()
}

/** ADMIN only: gives the class (with its students, homework and links) to another teacher. */
export async function assignClassTeacher(id: number, teacherId: number): Promise<SchoolClass> {
  const response = await putJson(`/admin/classes/${id}/teacher`, { teacherId })
  return response.json()
}

/** {@code withContents}: also its books (chapters, exercises) and its own tests with their grades (asked twice first). */
export async function deleteClass(id: number, withContents = false): Promise<void> {
  await del(`/admin/classes/${id}${withContents ? '?withContents=true' : ''}`)
}

/** On a refused delete of a class that has books or tests of its own: how many of each would go; else null. */
export function classContents(error: unknown): { books: number; quizzes: number } | null {
  if (!(error instanceof ApiError) || !error.headers?.has('X-Class-Books')) return null
  return { books: Number(error.headers.get('X-Class-Books')), quizzes: Number(error.headers.get('X-Class-Quizzes') ?? 0) }
}

export async function createBook(classId: number, title: string, description: string | null): Promise<Book> {
  const response = await postJson(`/admin/classes/${classId}/books`, { title, description })
  return response.json()
}

export async function updateBook(id: number, title: string, description: string | null): Promise<Book> {
  const response = await putJson(`/admin/books/${id}`, { title, description })
  return response.json()
}

export async function deleteBook(id: number): Promise<void> {
  await del(`/admin/books/${id}`)
}

export async function createChapter(bookId: number, title: string, description: string | null): Promise<Chapter> {
  const response = await postJson(`/admin/books/${bookId}/chapters`, { title, description })
  return response.json()
}

export async function updateChapter(id: number, title: string, description: string | null): Promise<Chapter> {
  const response = await putJson(`/admin/chapters/${id}`, { title, description })
  return response.json()
}

export async function deleteChapter(id: number): Promise<void> {
  await del(`/admin/chapters/${id}`)
}

/** One place up or down in its book: the lists follow the textbook, not the alphabet (V51). */
export async function moveChapter(id: number, up: boolean): Promise<void> {
  await postJson(`/admin/chapters/${id}/move?up=${up}`, {})
}

export interface ExerciseInput {
  statement: string
  solution: string | null
  difficulty: Difficulty | null
}

export async function createExercise(chapterId: number, input: ExerciseInput): Promise<Exercise> {
  const response = await postJson(`/admin/chapters/${chapterId}/exercises`, input)
  return response.json()
}

export async function updateExercise(
  id: number,
  input: ExerciseInput & { version: number },
): Promise<Exercise> {
  const response = await putJson(`/admin/exercises/${id}`, input)
  return response.json()
}

export async function deleteExercise(id: number): Promise<void> {
  await del(`/admin/exercises/${id}`)
}

// --- Enrollment admin (Faza 2.5) ---

export interface Enrollment {
  id: number
  studentId: number
  studentName: string
  studentEmail: string
}

export async function listRoster(classId: number): Promise<Enrollment[]> {
  const response = await apiFetch(`/admin/classes/${classId}/enrollments`)
  return response.json()
}

export async function enrollStudent(classId: number, studentId: number): Promise<Enrollment> {
  const response = await postJson(`/admin/classes/${classId}/enrollments`, { studentId })
  return response.json()
}

export async function unenroll(enrollmentId: number): Promise<void> {
  await del(`/admin/enrollments/${enrollmentId}`)
}

// --- Quiz builder (Faza Q, admin) ---

export type QuizStatus = 'DRAFT' | 'PUBLISHED'
/** TEST = timed + graded; PRACTICE = immediate feedback, no timer, never graded (the teacher opts a quiz in). */
export type AttemptMode = 'TEST' | 'PRACTICE'
export type QuizItemType = 'SINGLE_CHOICE' | 'OPEN' | 'NUMERIC'

export interface QuizSummary {
  id: number
  title: string
  description: string | null
  status: QuizStatus
  /** The one class this quiz is for; null = every student may take it. */
  schoolClassId: number | null
  schoolClassName: string | null
  /** Minutes a student has once an attempt starts; null = untimed. */
  timeLimitMinutes: number | null
  /** Whether students may also practise this quiz (immediate feedback, no grade). */
  practiceAllowed: boolean
  /** The chapter its questions practise (E6 mastery map); null = untagged. */
  chapterId: number | null
  /** How many times a student may hand it in; null = no limit. */
  maxAttempts: number | null
}

/** Why a student may not start another graded attempt. */
export type RetakeBlock = 'NO_ATTEMPTS_LEFT' | 'WAITING_FOR_GRADE'

/** A quiz on the student's list, with what they may still do with it. */
export interface OfferedQuiz extends QuizSummary {
  attemptsUsed: number
  /** null = the student may start it. */
  blockedBy: RetakeBlock | null
}

export interface QuizOptionDto {
  id: number
  position: number
  text: string
  correct: boolean
  /** What a wrong option gives away, in the teacher's words; null = not written. */
  mistake?: string | null
}

export interface QuizItemDto {
  /** NUMERIC only: the right answer as the teacher wrote it. */
  numericAnswer?: string | null
  id: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  solution: string | null
  options: QuizOptionDto[]
  /** Progressive hints in order (practice mode shows them to students one at a time). */
  hints: string[]
  /** Its own chapter; null = the quiz's. */
  chapterId: number | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** Imported with "[imagine]" and still waiting for its picture. */
  imageRequired?: boolean
  /** An open problem's requirements a), b)... (EN Subiectul III); empty/absent = none. */
  parts?: ItemPart[]
  /** The EN chapter page the teacher chose; null/absent = automatic (by its place on the paper). */
  enChapterId?: number | null
  /** What "automatic" points at here; null/absent = its place has no default. */
  enChapterAuto?: number | null
}

/** One requirement of an open problem: "(2p) a) Arată că x = 25.", with its barem. */
export interface ItemPart {
  id: number
  position: number
  /** "a", "b"... */
  label: string
  statement: string
  points: number
  solution: string | null
  /** The EN chapter page chosen for this requirement; null/absent = automatic. */
  enChapterId?: number | null
  /** What "automatic" points at for this requirement. */
  enChapterAuto?: number | null
  /** The final result the student is asked to type for it (a number); null/absent = none. */
  finalAnswer?: string | null
}

/** A requirement when authoring; its letter follows from the order. */
export interface PartInput {
  statement: string
  points: number
  solution: string | null
  /** The EN chapter page for this requirement; null/absent = automatic. */
  enChapterId?: number | null
  /** The final result the student is asked to type (a number); null/blank = none. */
  finalAnswer?: string | null
}

/** What the result typed for a requirement says against the barem's: only a hint for whoever grades the photo. */
export type ResultCheck = 'RIGHT' | 'WRONG' | 'MISSING'

/** A requirement on a paper being graded or graded: its barem and the points given (null = not yet). */
export interface GradedPart {
  id: number
  label: string
  statement: string
  points: number
  barem: string | null
  awardedPoints: number | null
  /** The EN chapter page to open when points were lost here; null/absent = none. */
  enChapter?: EnChapterLink | null
  /** The final result the student typed; null/absent = none (or the requirement asks for none). */
  typedResult?: string | null
  /** The barem's result; null/absent = none asked, or hidden while the test can be handed in again. */
  expectedResult?: string | null
  /** The two compared by value; null/absent = nothing to compare (not asked, or hidden). */
  resultCheck?: ResultCheck | null
}

export interface QuizDetail {
  id: number
  title: string
  description: string | null
  status: QuizStatus
  items: QuizItemDto[]
  /** The chapter its items inherit. */
  chapterId: number | null
  /** Students have attempts: its questions and points are frozen, only the texts can change. */
  taken: boolean
}

export interface OptionInput {
  position: number
  text: string
  correct: boolean
  mistake?: string | null
}

export interface ItemInput {
  type: QuizItemType
  position: number
  statement: string
  points: number
  solution: string | null
  options: OptionInput[] | null
  /** NUMERIC only: the right answer, "1/2", "0,5"... */
  numericAnswer?: string | null
  /** Up to 5 hints, in order; empty = none. */
  hints: string[]
  /** Overrides the quiz's chapter; null/absent = inherit. */
  chapterId?: number | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** Imported with "[imagine]": the question still needs its picture (only read when it is created). */
  imageRequired?: boolean
  /** OPEN only: requirements a), b)... with their own points; the item's points become their sum. */
  parts?: PartInput[] | null
  /** The EN chapter page for this question; null/absent = automatic (by its place on the paper). */
  enChapterId?: number | null
}

// ---------- Chapters + mastery map (E6) ----------

/** A chapter as the teacher picks it when tagging a quiz or a question. Ordered class → book → chapter. */
export interface ChapterOption {
  id: number
  title: string
  bookId: number
  bookTitle: string
  schoolClassId: number
  schoolClassName: string
}

export async function listChapterOptions(): Promise<ChapterOption[]> {
  const response = await apiFetch('/admin/chapters')
  return response.json()
}

/** One chapter for one student. `percent` is null while nothing in it has been scored. */
export interface ChapterMastery {
  chapterId: number
  chapterTitle: string
  bookTitle: string
  schoolClassName: string
  earned: number
  possible: number
  percent: number | null
  questions: number
}

export interface ClassMastery {
  chapters: { id: number; title: string; bookTitle: string }[]
  /** Each student's cells are in the order of `chapters`. */
  students: { studentId: number; fullName: string; cells: { chapterId: number; percent: number | null; questions: number }[] }[]
}

export async function getMyMastery(): Promise<ChapterMastery[]> {
  const response = await apiFetch('/quiz/mastery')
  return response.json()
}

export async function getChildMastery(childId: number): Promise<ChapterMastery[]> {
  const response = await apiFetch(`/parent/children/${childId}/mastery`)
  return response.json()
}

export async function getClassMastery(classId: number): Promise<ClassMastery> {
  const response = await apiFetch(`/admin/classes/${classId}/mastery`)
  return response.json()
}

// ---------- Daily review / spaced repetition (E4) ----------

export interface ReviewQuestion {
  itemId: number
  quizTitle: string
  statement: string
  /** Without which one is right: that comes back with the result. */
  options: { id: number; position: number; text: string }[]
  /** Leitner box 1–5. */
  box: number
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** The teacher's hints, in order (revealed one at a time before the answer). */
  hints?: string[]
}

export interface ReviewToday {
  limit: number
  doneToday: number
  remainingToday: number
  streak: number
  totalCards: number
  /** Questions in the last box. */
  mastered: number
  questions: ReviewQuestion[]
  /** Of the answers tapped "Știu sigur", how many were right; absent from an older server. */
  calibration?: { sure: number; sureCorrect: number } | null
}

/** How sure the student says they are of a review answer; never graded. */
export type Confidence = 'GUESS' | 'THINK' | 'SURE'

/** A class chapter, with what a link to its exercises needs. */
export interface ChapterLink {
  id: number
  title: string
  bookId: number
  classId: number
}

export interface ReviewResult {
  correct: boolean
  correctOptionId: number | null
  solution: string | null
  /** The teacher's words about the wrong option chosen; null/absent = none. */
  mistake?: string | null
  /** The lesson to revise; only after a wrong answer. */
  enChapter?: EnChapterLink | null
  boxBefore: number
  boxAfter: number
  /** A calendar day, "2026-10-14". */
  nextDueOn: string
}

export interface ReviewStatus {
  doneToday: number
  remainingToday: number
  streak: number
  totalCards: number
  mastered: number
  lastReviewOn: string | null
}

export interface StudentReviewStatus extends ReviewStatus {
  studentId: number
  fullName: string
}

export async function getReviewToday(): Promise<ReviewToday> {
  const response = await apiFetch('/quiz/review/today')
  return response.json()
}

/** A question not due today (another tab, a new day) answers 409 with the reason. */
export async function answerReview(
  itemId: number,
  optionId: number,
  confidence: Confidence | null = null,
): Promise<ReviewResult> {
  const response = await postJson(`/quiz/review/items/${itemId}/answer`, { optionId, confidence })
  return response.json()
}

/**
 * "Încă 5" once today's review is done: up to five more of the student's questions, the weakest first, skipping
 * {@code seen}. Empty = none left (or today's queue is not done yet).
 */
export async function getReviewExtra(seen: number[]): Promise<ReviewQuestion[]> {
  const query = seen.length > 0 ? `?${seen.map((id) => `seen=${id}`).join('&')}` : ''
  const response = await apiFetch(`/quiz/review/extra${query}`)
  return response.json()
}

/** Checks an "Încă 5" answer: nothing is stored, the box and the next date stay as they were. */
export async function answerReviewExtra(itemId: number, optionId: number): Promise<ReviewResult> {
  const response = await postJson(`/quiz/review/extra/items/${itemId}/answer`, { optionId })
  return response.json()
}

/** Practising one EN chapter: up to five grile linked to it, the ones answered wrong last time first. */
export interface ChapterPractice {
  chapterId: number
  code: string
  title: string
  /** How many grile the chapter has for this student in all; 0 = nothing to practise yet. */
  available: number
  questions: ReviewQuestion[]
}

/** One checked answer; nothing is stored, so no box moves. */
export interface ChapterPracticeResult {
  correct: boolean
  correctOptionId: number | null
  solution: string | null
  mistake?: string | null
}

export async function getChapterPractice(chapterId: number): Promise<ChapterPractice> {
  const response = await apiFetch(`/quiz/en-chapters/${chapterId}/practice`)
  return response.json()
}

export async function answerChapterPractice(chapterId: number, itemId: number, optionId: number): Promise<ChapterPracticeResult> {
  const response = await postJson(`/quiz/en-chapters/${chapterId}/practice/items/${itemId}/answer`, { optionId })
  return response.json()
}

export async function getChildReview(childId: number): Promise<ReviewStatus> {
  const response = await apiFetch(`/parent/children/${childId}/review`)
  return response.json()
}

export async function getClassReview(classId: number): Promise<StudentReviewStatus[]> {
  const response = await apiFetch(`/admin/classes/${classId}/review`)
  return response.json()
}

export type GradebookFormat = 'xlsx' | 'pdf' | 'csv'

/**
 * The class gradebook as a file (students down, graded tests across; Excel and PDF add each test's date and the
 * averages), as bytes: fetched through apiFetch so an expired session is renewed first, then handed to the browser's
 * download by saveBlob(). `from`/`to` (YYYY-MM-DD, both included) keep only the papers handed in on those days.
 */
export async function downloadClassGrades(
  classId: number,
  format: GradebookFormat = 'csv',
  period: { from?: string; to?: string } = {},
): Promise<Blob> {
  const query = new URLSearchParams()
  if (period.from) query.set('from', period.from)
  if (period.to) query.set('to', period.to)
  const qs = query.toString()
  const response = await apiFetch(`/admin/classes/${classId}/grades.${format}${qs ? `?${qs}` : ''}`)
  return response.blob()
}

/** The numbers on a row of the teacher's test list; `average` and `dueAt` are null until there is one. */
export interface QuizListSummary {
  quizId: number
  questions: number
  papers: number
  average: number | null
  dueAt: string | null
  /** Questions whose marked answer the strongest students disagree with (0 = nothing to check). */
  toCheck: number
}

export async function listQuizSummaries(): Promise<QuizListSummary[]> {
  const response = await apiFetch('/admin/quizzes/summary')
  return response.json()
}

export async function listQuizzes(): Promise<QuizSummary[]> {
  const response = await apiFetch('/admin/quizzes')
  return response.json()
}

/** One place up or down, inside the question's section. */
export async function moveQuizItem(itemId: number, up: boolean): Promise<void> {
  await postJson(`/admin/quiz-items/${itemId}/move?up=${up}`, {})
}

/** A copy of the question, right under it. */
export async function duplicateQuizItem(itemId: number): Promise<void> {
  await postJson(`/admin/quiz-items/${itemId}/copy`, {})
}

/** What unpublishing a quiz would interrupt, counted now. */
export interface QuizActivity {
  studentsWriting: number
  homeworkClasses: number
}

export async function getQuizActivity(quizId: number): Promise<QuizActivity> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/activity`)
  return response.json()
}

// ----- Teacher analytics (Phase 5.4) -----

export interface QuizStatsBucket {
  label: string
  count: number
}

/** How many students chose one option of a grilă. */
export interface OptionStat {
  id: number
  letter: string
  text: string
  correct: boolean
  chosen: number
  /** The mistake behind a wrong option, in the teacher's words; null = not written. */
  mistake: string | null
  /** The EN lesson that explanation comes from; null/absent = none. */
  mistakeLesson?: TutorLessonLink | null
  /** Students waiting for „De ce am greșit?" on this option; absent = 0. */
  requests?: number
}

/** The marked answer looks wrong: `chosen` of the `strong` strongest students agree on `letter`. */
export interface SuspectAnswer {
  letter: string
  chosen: number
  strong: number
}

export interface QuizItemStat {
  itemId: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  /** 0..1, only for single-choice items; null until something is graded. */
  correctRate: number | null
  averagePoints: number | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** The options of a grilă with how many chose each; empty for an open question. */
  options: OptionStat[]
  suspect: SuspectAnswer | null
  /** A numeric question: the right answer, and the numbers typed, the same value counted once. */
  numericAnswer: string | null
  numbers: NumberStat[]
}

/** One number students typed, however they wrote it. */
export interface NumberStat {
  value: string
  chosen: number
  correct: boolean
}

export interface QuizStatsDto {
  quizId: number
  title: string
  gradedAttempts: number
  maxScore: number
  averageScore: number | null
  averagePercent: number | null
  distribution: QuizStatsBucket[]
  items: QuizItemStat[]
}

export async function getQuizStats(quizId: number): Promise<QuizStatsDto> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/stats`)
  return response.json()
}

/** What a wrong option gives away; blank takes it away. Allowed on a test already taken. */
/** `lesson`: the EN lesson page the explanation comes from and the page in the book („De ce am greșit?”). */
export async function saveOptionMistake(
  optionId: number,
  mistake: string,
  lesson?: { lessonId: number; lessonPage: number | null },
): Promise<void> {
  await putJson(`/admin/quiz-options/${optionId}/mistake`, { mistake, ...lesson })
}

/** The AI's proposal for the teacher's box; nothing is saved. */
export async function suggestOptionMistake(optionId: number): Promise<string> {
  const response = await postJson(`/admin/quiz-options/${optionId}/mistake-suggestion`, {})
  return ((await response.json()) as { text: string }).text
}

/** The right answer of a numeric question was wrong: changes it and marks every paper again. */
export async function correctAnswerNumber(itemId: number, value: string): Promise<{ changedGrades: number }> {
  const response = await putJson(`/admin/quiz-items/${itemId}/correct-number`, { value })
  return response.json()
}

/** The marked answer of a grilă was wrong: changes it and marks every paper again. */
export async function correctAnswerKey(itemId: number, optionId: number): Promise<{ changedGrades: number }> {
  const response = await putJson(`/admin/quiz-items/${itemId}/correct-option`, { optionId })
  return response.json()
}

export async function getQuiz(id: number): Promise<QuizDetail> {
  const response = await apiFetch(`/admin/quizzes/${id}`)
  return response.json()
}

/** The editable fields of a quiz (items are managed separately). */
export interface QuizInput {
  title: string
  description: string | null
  schoolClassId: number | null
  timeLimitMinutes: number | null
  practiceAllowed: boolean
  /** The chapter its questions practise; null = untagged. */
  chapterId?: number | null
  /** How many times a student may hand it in; null = no limit. */
  maxAttempts: number | null
}

/** T2: a draft quiz of OPEN questions made from the chapter's ticked exercises, for the chapter's class. */
export interface ChapterQuizInput {
  title: string
  exerciseIds: number[]
  /** Points per question (1–100); single questions can be changed in the editor. */
  points: number
}

export async function createQuizFromChapter(chapterId: number, input: ChapterQuizInput): Promise<QuizSummary> {
  const response = await postJson(`/admin/chapters/${chapterId}/quiz`, input)
  return response.json()
}

// ---------- Quiz from textbook photos (Faza 3, AI) ----------

/** Whether the "Din poze (AI)" button shows, and how many pages are left today. */
export interface AiImportSettings {
  enabled: boolean
  maxPages: number
  dailyPageLimit: number
  pagesUsedToday: number
}

export type AiImportStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED'

/** One question as the AI read it from a page. Never an answer: the teacher marks the correct option. */
export interface ExtractedItem {
  /** The photo it is on, 1-based. */
  page: number
  section: string | null
  type: QuizItemType
  statement: string
  /** A grilă's choices, without letters; empty for an open question. */
  options: string[]
  /** The points printed next to it; null = none printed. */
  points: number | null
  /** It refers to a drawing the teacher adds as the question's picture. */
  hasFigure: boolean
  warnings: string[]
  /** An open problem's requirements a), b)... with their printed points (and proposed chapter); absent on older readings. */
  parts?: { statement: string; points: number | null; enChapter?: string | null; enChapterReason?: string | null }[] | null
  /** The EN chapter the AI proposes ("A1"), or null/absent; the teacher confirms it in the review. */
  enChapter?: string | null
  /** Why, in one sentence. */
  enChapterReason?: string | null
  /** The photo the drawing is on (with figureBox); null/absent = no usable box, the teacher adds the picture. */
  figurePage?: number | null
  /** The drawing's box on that photo: [ymin, xmin, ymax, xmax] on a 0-1000 scale; empty/absent = none. */
  figureBox?: number[] | null
}

export interface AiImport {
  id: number
  status: AiImportStatus
  pageCount: number
  /** False once the photos are deleted (quiz made, or a week passed): no page previews, no retry. */
  pagesAvailable: boolean
  itemCount: number | null
  error: string | null
  schoolClassId: number | null
  chapterId: number | null
  quizId: number | null
  createdAt: string
  finishedAt: string | null
  /** Only on getAiImport (null in the list). */
  items: ExtractedItem[] | null
  /** The same pages were read before: that reading was copied (no AI call, no cost); null = read by the AI. */
  reusedFrom?: number | null
}

export async function getAiImportSettings(): Promise<AiImportSettings> {
  const response = await apiFetch('/admin/ai-imports/settings')
  return response.json()
}

/** Uploads the pages to be read (at most settings.maxPages); answers at once (QUEUED), poll getAiImport until DONE or FAILED. */
export async function createAiImport(pages: File[], schoolClassId: number | null, chapterId: number | null): Promise<AiImport> {
  const formData = new FormData()
  pages.forEach((page) => formData.append('files', page))
  if (schoolClassId !== null) formData.append('schoolClassId', String(schoolClassId))
  if (chapterId !== null) formData.append('chapterId', String(chapterId))
  const response = await apiFetch('/admin/ai-imports', { method: 'POST', body: formData })
  return response.json()
}

export async function listAiImports(): Promise<AiImport[]> {
  const response = await apiFetch('/admin/ai-imports')
  return response.json()
}

export async function getAiImport(id: number): Promise<AiImport> {
  const response = await apiFetch(`/admin/ai-imports/${id}`)
  return response.json()
}

/** Page `page` (1-based) of an import, for the review screen. */
export function aiImportPageUrl(id: number, page: number): string {
  return `/api/admin/ai-imports/${id}/pages/${page}`
}

export async function retryAiImport(id: number): Promise<AiImport> {
  const response = await postJson(`/admin/ai-imports/${id}/retry`, {})
  return response.json()
}

export async function discardAiImport(id: number): Promise<void> {
  await del(`/admin/ai-imports/${id}`)
}

// --- Barem din poze + AI grade proposals (V44) ---

export interface AiGradingSettings {
  /** "Barem din poze" in the builder and the AI's proposals in grading are both on. */
  enabled: boolean
  baremMaxPages: number
  baremDailyPageLimit: number
  baremPagesUsedToday: number
}

/** One feature and model in this month's AI bill (output tokens include the thinking). */
export interface AiUsageRow {
  feature: 'IMPORT' | 'BAREM' | 'GRADING' | 'CHAPTERS' | 'MISTAKES' | string
  model: string
  calls: number
  inputTokens: number
  outputTokens: number
}

/** Every billed AI call since the 1st of this month (Romanian time), admin only. */
export async function getAiUsage(): Promise<{ from: string; rows: AiUsageRow[] }> {
  const response = await apiFetch('/admin/ai-usage')
  return response.json()
}

/** Whether hand-ins of this test ask the AI for grade proposals by themselves; `queued` only after turning it on. */
export interface AutoProposals {
  auto: boolean
  queued: number
}

export async function getAutoProposals(quizId: number): Promise<AutoProposals> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/ai-proposals`)
  return response.json()
}

/** Turning them on also asks for the papers of this test already waiting for a grade. */
export async function setAutoProposals(quizId: number, auto: boolean): Promise<AutoProposals> {
  const response = await putJson(`/admin/quizzes/${quizId}/ai-proposals`, { auto })
  return response.json()
}

/** A test's shuffle switches: questions (within each section) and the options of each grilă, per student. */
export interface ShuffleSettings {
  items: boolean
  options: boolean
}

export async function getShuffle(quizId: number): Promise<ShuffleSettings> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/shuffle`)
  return response.json()
}

/** Decides the attempts started from now on; one already open keeps its order. */
export async function setShuffle(quizId: number, settings: ShuffleSettings): Promise<ShuffleSettings> {
  const response = await putJson(`/admin/quizzes/${quizId}/shuffle`, settings)
  return response.json()
}

/** 3.4: whether a test counts how often a student leaves it while it runs (meant for the EN mocks). */
export async function getFocusTracking(quizId: number): Promise<boolean> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/focus-tracking`)
  return ((await response.json()) as { enabled: boolean }).enabled
}

export async function setFocusTracking(quizId: number, enabled: boolean): Promise<boolean> {
  const response = await putJson(`/admin/quizzes/${quizId}/focus-tracking`, { enabled })
  return ((await response.json()) as { enabled: boolean }).enabled
}

export async function getAiGradingSettings(): Promise<AiGradingSettings> {
  const response = await apiFetch('/admin/ai-grading/settings')
  return response.json()
}

export interface BaremPartProposal {
  partId: number
  label: string
  points: number
  statement: string
  currentBarem: string | null
  proposedBarem: string | null
}

/** One question: what is saved now next to what the AI read from the barem. */
export interface BaremItemProposal {
  itemId: number
  /** "I.1", "III.2" - as on screen. */
  label: string
  type: QuizItemType
  statement: string
  points: number
  currentLetter: string | null
  proposedLetter: string | null
  proposedOptionId: number | null
  currentBarem: string | null
  proposedBarem: string | null
  parts: BaremPartProposal[]
  warnings: string[]
}

export interface BaremProposal {
  items: BaremItemProposal[]
  /** Numbers the barem has and the test does not. */
  unmatched: string[]
  /** Students took the test: a grilă's right answer can no longer change. */
  taken: boolean
}

export interface BaremRead {
  id: number
  status: AiImportStatus
  error: string | null
  proposal: BaremProposal | null
}

/** Sends 1–5 photos of the test's official barem; answers at once (QUEUED), poll getBaremRead until DONE or FAILED. */
export async function createBaremRead(quizId: number, photos: File[]): Promise<BaremRead> {
  const formData = new FormData()
  photos.forEach((photo) => formData.append('files', photo))
  const response = await apiFetch(`/admin/quizzes/${quizId}/barem-reads`, { method: 'POST', body: formData })
  return response.json()
}

export async function getBaremRead(quizId: number, id: number): Promise<BaremRead> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/barem-reads/${id}`)
  return response.json()
}

/** One open question of an AI import still in review, as the barem reader is told about it (requirements in order). */
export interface QuestionBaremRequest {
  statement: string
  points: number
  parts: { statement: string; points: number }[]
}

/** What the AI read for that question: `barem` without requirements (or general remarks), else one per requirement. */
export interface QuestionBarem {
  barem: string | null
  /** In the question's order, lettered a), b)...; `barem` null where the photo had none. */
  parts: { label: string; barem: string | null }[]
  warnings: string[]
}

export interface QuestionBaremRead {
  id: number
  status: AiImportStatus
  error: string | null
  barem: QuestionBarem | null
}

/**
 * The barem of ONE open question while the test does not exist yet (the review of "Test din poze"): the photo framed
 * on that problem, and the question. Answers at once (QUEUED); poll getQuestionBaremRead until DONE or FAILED.
 */
export async function createQuestionBaremRead(photo: File, question: QuestionBaremRequest): Promise<QuestionBaremRead> {
  const formData = new FormData()
  formData.append('files', photo)
  formData.append('question', new Blob([JSON.stringify(question)], { type: 'application/json' }))
  const response = await apiFetch('/admin/barem-reads', { method: 'POST', body: formData })
  return response.json()
}

export async function getQuestionBaremRead(id: number): Promise<QuestionBaremRead> {
  const response = await apiFetch(`/admin/barem-reads/${id}`)
  return response.json()
}

/** What the teacher kept of one question: the right option, the barem, a requirement's barem. Absent = unchanged. */
export interface BaremEntry {
  itemId: number
  correctOptionId?: number
  barem?: string
  parts?: { partId: number; barem: string }[]
}

export async function applyBarem(quizId: number, items: BaremEntry[]): Promise<void> {
  await putJson(`/admin/quizzes/${quizId}/barem`, { items })
}

export interface QuizFromImportInput {
  title: string
  schoolClassId: number | null
  chapterId: number | null
  /** The kept questions in order (positions are assigned by the server). */
  items: ItemInput[]
  /** Drawings to cut out of the page photos, each for items[index]. */
  figures?: FigureInput[]
}

/** The picture of a question: `box` ([ymin, xmin, ymax, xmax], 0-1000) of page `page` (1-based). */
export interface FigureInput {
  index: number
  page: number
  box: number[]
}

/** The reviewed questions become a DRAFT quiz; returns its id. */
export async function createQuizFromAiImport(id: number, input: QuizFromImportInput): Promise<number> {
  const response = await postJson(`/admin/ai-imports/${id}/quiz`, input)
  return (await response.json()).quizId
}

export async function createQuiz(input: QuizInput): Promise<QuizSummary> {
  const response = await postJson('/admin/quizzes', input)
  return response.json()
}

export async function updateQuiz(id: number, input: QuizInput): Promise<QuizSummary> {
  const response = await putJson(`/admin/quizzes/${id}`, input)
  return response.json()
}

/** {@code withResults}: also the attempts students handed in, with their grades (asked a second time first). */
export async function deleteQuiz(id: number, withResults = false): Promise<void> {
  await del(`/admin/quizzes/${id}${withResults ? '?withResults=true' : ''}`)
}

/** A DRAFT copy with the same settings and items (attempts and homework are not copied). */
export async function copyQuiz(id: number): Promise<QuizSummary> {
  const response = await postJson(`/admin/quizzes/${id}/copy`, {})
  return response.json()
}

/** 4.1: a template in "Din șablon" - the teacher's own (`id`) or a built-in one (`key`, settings only). */
export interface QuizTemplate {
  id: number | null
  key: string | null
  title: string
  description: string | null
  questions: number
  timeLimitMinutes: number | null
  builtIn: boolean
}

export async function listQuizTemplates(): Promise<QuizTemplate[]> {
  const response = await apiFetch('/admin/quizzes/templates')
  return response.json()
}

/** "Salvează ca șablon": a copy kept as a template; the test itself is untouched. */
export async function saveQuizAsTemplate(id: number): Promise<QuizSummary> {
  const response = await postJson(`/admin/quizzes/${id}/template`, {})
  return response.json()
}

/** A draft test from a template: the teacher's own keeps its questions and class; a built-in one needs the class. */
export async function createQuizFromTemplate(
  template: QuizTemplate,
  input: { title?: string; schoolClassId?: number | null },
): Promise<QuizSummary> {
  const path = template.builtIn ? `/admin/quizzes/from-preset/${template.key}` : `/admin/quizzes/from-template/${template.id}`
  const response = await postJson(path, input)
  return response.json()
}

export async function deleteQuizTemplate(id: number): Promise<void> {
  await del(`/admin/quizzes/templates/${id}`)
}

export async function setQuizPublished(id: number, published: boolean): Promise<QuizSummary> {
  const response = await postJson(`/admin/quizzes/${id}/${published ? 'publish' : 'unpublish'}`, {})
  return response.json()
}

/** Where a question's picture is served from; the version token changes with every new picture (no stale cache). */
export function questionImageUrl(itemId: number, version: string): string {
  return `/api/quiz/items/${itemId}/image?v=${encodeURIComponent(version)}`
}

/** Puts a picture under the question's statement (PNG/JPG/WEBP; stored as a clean PNG or JPEG), replacing any earlier one. */
export async function uploadQuestionImage(itemId: number, file: File): Promise<void> {
  const formData = new FormData()
  formData.append('file', file)
  // No Content-Type header: the browser sets multipart/form-data with the boundary itself.
  await apiFetch(`/admin/quiz-items/${itemId}/image`, { method: 'PUT', body: formData })
}

export async function removeQuestionImage(itemId: number): Promise<void> {
  await del(`/admin/quiz-items/${itemId}/image`)
}

export async function addQuizItem(quizId: number, input: ItemInput): Promise<QuizItemDto> {
  const response = await postJson(`/admin/quizzes/${quizId}/items`, input)
  return response.json()
}

export async function updateQuizItem(itemId: number, input: ItemInput): Promise<QuizItemDto> {
  const response = await putJson(`/admin/quiz-items/${itemId}`, input)
  return response.json()
}

export async function deleteQuizItem(itemId: number): Promise<void> {
  await del(`/admin/quiz-items/${itemId}`)
}

/** "Anulează" after deleting a question: back with its options, within 10 minutes (409 later or once the test is taken). */
export async function restoreQuizItem(itemId: number): Promise<void> {
  await postJson(`/admin/quiz-items/${itemId}/restore`, {})
}

// ---------- Student quiz (Q5–Q9) ----------

export type QuizAttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED'

/** An answer choice as the student sees it — no `correct` flag (anti-cheat, see StudentQuizDtos). */
export interface StudentOptionDto {
  id: number
  position: number
  text: string
}

export interface StudentItemDto {
  id: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  options: StudentOptionDto[]
  /** Hints this item has - only ever above 0 in a practice; a graded test hides even their existence. */
  hintCount: number
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** An open problem's requirements a), b)... (no barem); empty/absent = none. `asksResult`: type its final result. */
  parts?: { id: number; label: string; statement: string; points: number; asksResult?: boolean }[]
}

export interface StudentQuizDetailDto {
  id: number
  title: string
  description: string | null
  /** null = untimed */
  timeLimitMinutes: number | null
  items: StudentItemDto[]
}

/**
 * What a PRACTICE answer reveals at once. `correct` is null for an open item (a teacher would mark it); the barem is
 * `solution`. The server sends this only in practice - a graded test reveals nothing until it is submitted.
 */
export interface AnswerFeedback {
  correct: boolean | null
  correctOptionId: number | null
  solution: string | null
  /** The teacher's words about the wrong option chosen; null/absent = none. */
  mistake?: string | null
  /** A numeric question: the right answer as the teacher wrote it. */
  correctNumber?: string | null
  /** The lesson to revise: after a wrong answer, or beside the barem of an open problem. */
  enChapter?: EnChapterLink | null
  /** An open problem with requirements: the lesson of each a), b)... */
  partLessons?: { label: string; enChapter: EnChapterLink | null }[]
}

/** What the student already saved on a resumed attempt. */
export interface SavedAnswerDto {
  itemId: number
  selectedOptionId: number | null
  photoUploaded: boolean
  /** Practice only; null in a graded test. */
  feedback: AnswerFeedback | null
  /** S2: the pages sent for an open question, oldest first. */
  photoIds: number[]
  /** The number typed for a numeric question; null/absent = none. */
  numericAnswer?: string | null
  /** The final results typed for an open problem's requirements, by part id; empty/absent = none. */
  partAnswers?: Record<number, string>
}

/** One revealed hint: its 1-based number, its text and how many hints the item has in all. */
export interface HintDto {
  number: number
  text: string
  total: number
}

/** The hints a resumed practice has already revealed for one item, in order. */
export interface RevealedHintsDto {
  itemId: number
  hints: string[]
}

export interface StartedAttemptDto {
  attemptId: number
  status: QuizAttemptStatus
  quiz: StudentQuizDetailDto
  answers: SavedAnswerDto[]
  /** When time runs out (server's decision); null = untimed. */
  deadlineAt: string | null
  /** The server's clock at the moment it answered — the countdown is measured from this, not from the browser's clock. */
  serverNow: string
  mode: AttemptMode
  /** Practice only; empty in a graded test. */
  revealedHints: RevealedHintsDto[]
  /** 3.4: the teacher sees how often this test was left (an EN mock). */
  focusTracked?: boolean
}

export interface SubmitResultDto {
  attemptId: number
  status: QuizAttemptStatus
  autoScore: number
  autoMaxScore: number
  finalScore: number | null
}

export interface MyAttemptDto {
  attemptId: number
  quizId: number
  quizTitle: string
  status: QuizAttemptStatus
  startedAt: string
  submittedAt: string | null
  score: number | null
  mode: AttemptMode
  /** The quiz's total points, so a score reads "8 / 11". */
  maxScore: number
  /** S3: a graded test (or a new teacher comment on it) the student has not opened yet. */
  newResult: boolean
  /**
   * When this open timed test closes: its clock runs while the student is away, and the server hands the paper in
   * then. null = untimed or already handed in.
   */
  deadlineAt?: string | null
  /** The server's clock when the list was made, so the countdown ignores a wrong device clock (see runningClock). */
  serverNow?: string
}

/** One point of the progress chart: a graded attempt as points and as a percent of the quiz's max. */
export interface ProgressPointDto {
  attemptId: number
  quizId: number
  quizTitle: string
  submittedAt: string
  score: number
  maxScore: number
  percent: number
}

export interface ItemResultDto {
  /** Lets the student's own page fetch their photo of an OPEN item. */
  itemId: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  awardedPoints: number | null
  correct: boolean | null
  selectedOptionText: string | null
  correctOptionText: string | null
  /** "a", "b"... as on the paper test; null = no answer / not a grilă (absent in older fixtures). */
  selectedOptionLetter?: string | null
  correctOptionLetter?: string | null
  barem: string | null
  photoUploaded: boolean
  /** S2: the pages of the open answer, oldest first. */
  photoIds: number[]
  /** Practice only (0 in a graded test). */
  hintsUsed: number
  hintsAvailable: number
  /** The teacher's comment on this answer (graded open items), or null. */
  teacherComment: string | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** Requirements a), b)... with their barem and points; empty/absent = none. */
  parts?: GradedPart[]
  /** The teacher's words about the wrong option chosen; null/absent = right, or none written. */
  mistake?: string | null
  /** The EN lesson that explanation comes from (V70); null/absent = none. */
  mistakeLesson?: TutorLessonLink | null
  /** „De ce am greșit?" asked about this question and waiting for the teacher. */
  explanationRequested?: boolean
  /** The class chapter with exercises to practise; null/absent = none. */
  chapter?: ChapterLink | null
  /** The EN chapter page to open when points were lost; null/absent = none. */
  enChapter?: EnChapterLink | null
}

export interface AttemptResultViewDto {
  attemptId: number
  quizTitle: string
  status: QuizAttemptStatus
  finalScore: number | null
  maxScore: number
  items: ItemResultDto[]
  mode: AttemptMode
  /** The teacher's comment on the whole paper, or null. */
  teacherComment: string | null
  quizId: number
  /** S4: the quiz is published and open for practice, so "Exersează doar ce ai greșit" can start one. */
  practiceAllowed: boolean
  /**
   * A retake is still left: the items say only right or wrong - no right option, numeric answer, barem nor note on a
   * wrong option - until the last attempt. Absent = false.
   */
  answerKeyHidden?: boolean
}

// ----- Parent (Phase 5): read-only view of one's own children -----

export interface ChildDto {
  id: number
  fullName: string
  email: string
}

export async function listMyChildren(): Promise<ChildDto[]> {
  const response = await apiFetch('/parent/children')
  return response.json()
}

export async function getChildProgress(childId: number): Promise<ProgressPointDto[]> {
  const response = await apiFetch(`/parent/children/${childId}/progress`)
  return response.json()
}

export async function getChildAttempts(childId: number): Promise<MyAttemptDto[]> {
  const response = await apiFetch(`/parent/children/${childId}/attempts`)
  return response.json()
}

/** The child's homework, exactly as the child sees it (a child that is not yours answers 403). */
export async function getChildAssignments(childId: number): Promise<StudentAssignment[]> {
  const response = await apiFetch(`/parent/children/${childId}/assignments`)
  return response.json()
}

// ---------- T5: the teacher's page for one student ----------

export interface StudentProfile {
  id: number
  fullName: string
  email: string
  status: AccountStatus
  classes: { id: number; name: string }[]
  parentId: number | null
  parentName: string | null
  parentEmail: string | null
  /** Extra time on timed tests, a share of each test's limit: 0 (none), 25, 50 or 100. */
  extraTimePercent: number
}

/** The steps a teacher may give; the server refuses any other. */
export const EXTRA_TIME_STEPS = [0, 25, 50, 100] as const

/** Sets a student's extra time; it applies to the timed tests they start from now on. */
export async function setStudentExtraTime(studentId: number, percent: number): Promise<void> {
  await putJson(`/admin/users/${studentId}/extra-time`, { percent })
}

export async function getStudentProfile(studentId: number): Promise<StudentProfile> {
  const response = await apiFetch(`/admin/students/${studentId}`)
  return response.json()
}

export async function getStudentAttempts(studentId: number): Promise<MyAttemptDto[]> {
  const response = await apiFetch(`/admin/students/${studentId}/attempts`)
  return response.json()
}

export async function getStudentAssignments(studentId: number): Promise<StudentAssignment[]> {
  const response = await apiFetch(`/admin/students/${studentId}/assignments`)
  return response.json()
}

export async function getStudentProgress(studentId: number): Promise<ProgressPointDto[]> {
  const response = await apiFetch(`/admin/students/${studentId}/progress`)
  return response.json()
}

export async function getStudentMastery(studentId: number): Promise<ChapterMastery[]> {
  const response = await apiFetch(`/admin/students/${studentId}/mastery`)
  return response.json()
}

export async function getStudentReview(studentId: number): Promise<ReviewStatus> {
  const response = await apiFetch(`/admin/students/${studentId}/review`)
  return response.json()
}

export async function getChildAttemptResult(childId: number, attemptId: number): Promise<AttemptResultViewDto> {
  const response = await apiFetch(`/parent/children/${childId}/attempts/${attemptId}/result`)
  return response.json()
}

/** What a student sees before starting a quiz - starts nothing and reveals no statement. */
export interface QuizPreview {
  id: number
  title: string
  description: string | null
  /** null = untimed */
  timeLimitMinutes: number | null
  practiceAllowed: boolean
  itemCount: number
  maxScore: number
  /** null = no limit */
  maxAttempts: number | null
  attemptsUsed: number
  /** null = the student may start it. */
  blockedBy: RetakeBlock | null
  /** The test the student started and did not hand in; null = nothing to resume. */
  openTest: OpenAttempt | null
  /** The same for a practice, resumed apart from the test. */
  openPractice: OpenAttempt | null
  /** Questions solved on paper and photographed: the student needs paper and a phone ready. */
  photoItemCount?: number
  /** The student's extra time, already counted in `timeLimitMinutes` (0 = none), so the screen can say so. */
  extraTimePercent?: number
}

/** How far the student got in an attempt they left, and when a timed one closes. */
export interface OpenAttempt {
  answered: number
  /** null = untimed */
  deadlineAt: string | null
  serverNow: string
}

export async function getQuizPreview(quizId: number): Promise<QuizPreview> {
  const response = await apiFetch(`/quiz/quizzes/${quizId}`)
  return response.json()
}

/** One page of the student's own answer to an OPEN item (served only to them, never cached). */
export function ownPhotoUrl(attemptId: number, itemId: number, photoId: number): string {
  return `/api/quiz/attempts/${attemptId}/responses/${itemId}/photos/${photoId}`
}

export async function getStudentQuizzes(): Promise<OfferedQuiz[]> {
  const response = await apiFetch('/quiz/quizzes')
  return response.json()
}

export async function getMyProgress(): Promise<ProgressPointDto[]> {
  const response = await apiFetch('/quiz/progress')
  return response.json()
}

export async function getMyAttempts(): Promise<MyAttemptDto[]> {
  const response = await apiFetch('/quiz/attempts')
  return response.json()
}

/** Starts a new attempt, or resumes the one already in progress for this quiz in the given mode. */
export async function startQuizAttempt(quizId: number, mode: AttemptMode = 'TEST'): Promise<StartedAttemptDto> {
  const response = await postJson(`/quiz/quizzes/${quizId}/attempts?mode=${mode}`, {})
  return response.json()
}

/** 200 + feedback in a practice, 204 (null) in a graded test. */
async function feedbackOrNull(response: Response): Promise<AnswerFeedback | null> {
  return response.status === 204 ? null : response.json()
}

/**
 * Saves a grilă choice. `client` (this browser's id + its counter) lets the server ignore an older retry that arrives
 * after a newer answer (Feature 2); answered 204/200 either way, so the browser stops retrying.
 */
export async function saveQuizAnswer(
  attemptId: number,
  itemId: number,
  // The option picked, the number typed, or an open problem's typed results by part id (always the whole set).
  answer: number | string | Record<number, string>,
  client?: { clientId: string; clientSeq: number },
): Promise<AnswerFeedback | null> {
  const body = typeof answer === 'string' ? { value: answer }
    : typeof answer === 'number' ? { optionId: answer } : { partValues: answer }
  return feedbackOrNull(await putJson(`/quiz/attempts/${attemptId}/responses/${itemId}`, { ...body, ...client }))
}

/** S2: an open answer's pages after one was added or taken off, with the barem in a practice (null in a test). */
export interface AnswerPhotos {
  photoIds: number[]
  feedback: AnswerFeedback | null
}

/** S2: the most pages one open answer may have (the server enforces it too). */
export const MAX_PHOTOS = 5

/** Adds one page (up to MAX_PHOTOS) to an open answer. */
export async function uploadQuizPhoto(attemptId: number, itemId: number, file: File): Promise<AnswerPhotos> {
  const formData = new FormData()
  formData.append('file', file)
  // No Content-Type header: the browser sets multipart/form-data with the boundary itself.
  const response = await apiFetch(`/quiz/attempts/${attemptId}/responses/${itemId}/photo`, {
    method: 'POST',
    body: formData,
  })
  return response.json()
}

/** Takes one page off an open answer while the attempt is still open. */
export async function deleteQuizPhoto(attemptId: number, itemId: number, photoId: number): Promise<AnswerPhotos> {
  const response = await apiFetch(`/quiz/attempts/${attemptId}/responses/${itemId}/photos/${photoId}`, { method: 'DELETE' })
  return response.json()
}

/** Reveals hint `number` (1-based) of an item - practice only, in order; asking again for one already shown is harmless. */
export async function revealQuizHint(attemptId: number, itemId: number, number: number): Promise<HintDto> {
  const response = await putJson(`/quiz/attempts/${attemptId}/items/${itemId}/hints/${number}`, {})
  return response.json()
}

/**
 * One Idempotency-Key per hand-in of an attempt, kept for the tab's life: a retry (after a lost answer, even after a
 * reload) sends the same key, and the server replays the first result instead of "already handed in".
 */
export function submitKey(attemptId: number): string {
  const name = `mathlms:submit-key:${attemptId}`
  try {
    const stored = sessionStorage.getItem(name)
    if (stored) return stored
    const fresh = crypto.randomUUID()
    sessionStorage.setItem(name, fresh)
    return fresh
  } catch {
    return crypto.randomUUID() // no storage: still safe within this one call
  }
}

/** 3.4: the student left the running test (another tab or app); counted only where the teacher asked for it. */
export async function reportFocusLost(attemptId: number): Promise<void> {
  await postJson(`/quiz/attempts/${attemptId}/focus-lost`, {})
}

export async function submitQuizAttempt(attemptId: number): Promise<SubmitResultDto> {
  const response = await apiFetch(`/quiz/attempts/${attemptId}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submitKey(attemptId) },
    body: '{}',
  })
  return response.json()
}

export async function getAttemptResult(attemptId: number): Promise<AttemptResultViewDto> {
  const response = await apiFetch(`/quiz/attempts/${attemptId}/result`)
  return response.json()
}

/** S3: the student opened this result, so it is no longer "Nou" (idempotent; a result still waiting stays new). */
export async function markResultSeen(attemptId: number): Promise<void> {
  await apiFetch(`/quiz/attempts/${attemptId}/result-seen`, { method: 'PUT' })
}

// ---------- Teacher grading (Q10) ----------

export interface AdminAttemptSummary {
  attemptId: number
  quizId: number
  quizTitle: string
  studentId: number
  studentName: string
  status: QuizAttemptStatus
  submittedAt: string | null
  score: number | null
  maxScore: number
  /** The class the test is for; null = a test for every student. */
  schoolClassName: string | null
}

export interface AdminItemReview {
  itemId: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  barem: string | null
  selectedOptionText: string | null
  correctOptionText: string | null
  /** "a", "b"... as on the paper test; null = no answer / not a grilă (absent in older fixtures). */
  selectedOptionLetter?: string | null
  correctOptionLetter?: string | null
  correct: boolean | null
  awardedPoints: number | null
  photoUploaded: boolean
  /** S2: the pages of the open answer, oldest first. */
  photoIds: number[]
  teacherComment: string | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** Requirements a), b)... graded one by one; empty/absent = one grade for the whole answer. */
  parts?: GradedPart[]
  /** The wrong option chosen, to explain from the paper; null/absent = right, no answer or not a grilă. */
  selectedOptionId?: number | null
  /** The teacher's explanation of that option (what the student sees); null/absent = not written yet. */
  mistake?: string | null
  mistakeLesson?: TutorLessonLink | null
  /** Students of this test waiting for „De ce am greșit?" on that option; absent = 0. */
  explanationRequests?: number
}

export interface AdminAttemptDetail {
  attemptId: number
  quizTitle: string
  studentName: string
  status: QuizAttemptStatus
  submittedAt: string | null
  score: number | null
  maxScore: number
  items: AdminItemReview[]
  /** On the whole paper. */
  teacherComment: string | null
  /** This student's limit at the test, their extra attempts included; null = no limit. */
  attemptsAllowed: number | null
  /** The handed-in tests that count against it. */
  attemptsUsed: number
  /** 3.4: how often the student left the running test; null = the test does not count it. */
  focusLostCount?: number | null
  /** 7.3: "A".."D" for a paper sheet (its barem letters follow it); null = taken in the app. */
  paperVariant?: string | null
}

/** "+1 încercare": one more graded attempt for the student of this paper; answers with their new limit. */
export async function grantExtraAttempt(attemptId: number): Promise<{ attemptsAllowed: number }> {
  const response = await postJson(`/admin/quiz/attempts/${attemptId}/extra-attempt`, {})
  return response.json()
}

/** Papers graded per page: GRADED only grows, so it comes newest first, a page at a time (F7). */
export const GRADED_PAGE = 50

/**
 * The grading list. SUBMITTED is the whole queue (oldest first); GRADED is one page, newest first — pass the last
 * attemptId shown as `before` for the next one.
 */
export async function listAttemptsForGrading(status: QuizAttemptStatus, before?: number): Promise<AdminAttemptSummary[]> {
  const query = new URLSearchParams({ status })
  if (before !== undefined) query.set('before', String(before))
  const response = await apiFetch(`/admin/quiz/attempts?${query}`)
  return response.json()
}

export async function getAttemptForGrading(attemptId: number): Promise<AdminAttemptDetail> {
  const response = await apiFetch(`/admin/quiz/attempts/${attemptId}`)
  return response.json()
}

/** Points for one open answer, with an optional comment for the student (blank = none). */
export async function gradeOpenItem(attemptId: number, itemId: number, points: number, comment: string | null = null): Promise<void> {
  await putJson(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/grade`, { points, comment })
}

/** A problem with requirements a), b)...: points per requirement (null = not yet), one comment for the whole answer. */
export type AiProposalStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED'
export type AiConfidence = 'HIGH' | 'MEDIUM' | 'LOW'

/**
 * The AI's proposed points for one open answer (Subiectul III) - only a proposal: nothing is graded until the teacher
 * saves points. While QUEUED/RUNNING only the status; DONE has the points, in total and per requirement; FAILED says why.
 */
export interface AiProposal {
  itemId: number
  status: AiProposalStatus
  points: number | null
  parts: { partId: number; label: string; points: number; reason: string | null }[]
  reason: string | null
  confidence: AiConfidence | null
  error: string | null
}

export async function getAiProposals(attemptId: number): Promise<AiProposal[]> {
  const response = await apiFetch(`/admin/quiz/attempts/${attemptId}/ai-proposals`)
  return response.json()
}

/** Asks the AI (again) for one answer: a paper from before the feature, a barem added later, a failed proposal. */
export async function requestAiProposal(attemptId: number, itemId: number): Promise<AiProposal> {
  const response = await postJson(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/ai-proposal`, {})
  return response.json()
}

export async function gradeOpenItemParts(
  attemptId: number,
  itemId: number,
  parts: { partId: number; points: number | null }[],
  comment: string | null = null,
): Promise<void> {
  await putJson(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/grade`, { comment, parts })
}

// ---------- Saved grading comments ("comentarii frecvente") ----------

/** One of the teacher's reusable grading comments; the list comes most used first. */
export interface CommentSnippet {
  id: number
  text: string
  useCount: number
}

export async function listCommentSnippets(): Promise<CommentSnippet[]> {
  const response = await apiFetch('/admin/comment-snippets')
  return response.json()
}

/** Saves a comment for reuse; one the teacher already has (whatever the case) comes back as it is. */
export async function createCommentSnippet(text: string): Promise<CommentSnippet> {
  const response = await postJson('/admin/comment-snippets', { text })
  return response.json()
}

export async function deleteCommentSnippet(id: number): Promise<void> {
  await del(`/admin/comment-snippets/${id}`)
}

/** Counts one more use (moves it up the list). */
export async function markCommentSnippetUsed(id: number): Promise<void> {
  await postJson(`/admin/comment-snippets/${id}/use`, {})
}

/** The teacher's comment on the whole paper, while grading or after; blank removes it. */
export async function commentOnAttempt(attemptId: number, comment: string): Promise<void> {
  await putJson(`/admin/quiz/attempts/${attemptId}/comment`, { comment })
}

export async function finalizeGrading(attemptId: number): Promise<void> {
  await postJson(`/admin/quiz/attempts/${attemptId}/mark-graded`, {})
}

/** Takes a final grade back so it can be corrected; the journal keeps it. */
export async function reopenGrading(attemptId: number): Promise<void> {
  await postJson(`/admin/quiz/attempts/${attemptId}/reopen`, {})
}

/**
 * „Test asemănător”: a replacement for a lost question - a question of another of the teacher's tests (`origin` = its
 * title) or an approved exercise of the collection (`origin` = its key, "T8-19"); `image` = its picture's key or null.
 */
export interface FollowUpCandidate {
  kind: 'QUESTION' | 'RECAP'
  id: number
  type: QuizItemType
  statement: string
  points: number
  origin: string
  image: string | null
  options: string[]
  parts: string[]
}

/** A question the student lost points on, its replacements best first, the one picked by default (null = none left). */
export interface FollowUpQuestion {
  itemId: number
  number: string
  type: QuizItemType
  statement: string
  points: number
  awardedPoints: number
  enChapter: { id: number; code: string; title: string } | null
  candidates: FollowUpCandidate[]
  suggestedIndex: number | null
}

export interface FollowUpProposal {
  attemptId: number
  quizTitle: string
  studentName: string
  suggestedTitle: string
  questions: FollowUpQuestion[]
}

/** What could replace each question the student lost points on (graded papers only). No AI: a search of the bank. */
export async function getFollowUpProposal(attemptId: number): Promise<FollowUpProposal> {
  const response = await apiFetch(`/admin/quiz/attempts/${attemptId}/follow-up`)
  return response.json()
}

/** The picked replacements as a published test, given as homework to this paper's student only. */
export async function createFollowUpTest(attemptId: number, input: {
  title: string
  /** ISO instant. */
  dueAt: string
  picks: { itemId: number; kind: FollowUpCandidate['kind']; id: number }[]
}): Promise<{ quizId: number; assignmentId: number; questionCount: number }> {
  const response = await postJson(`/admin/quiz/attempts/${attemptId}/follow-up`, input)
  return response.json()
}

/** A question of the old paper and the one that stood in for it; `newAwarded` null = not graded yet. */
export interface FollowUpPair {
  oldNumber: string
  oldStatement: string
  oldAwarded: number
  oldPoints: number
  newNumber: string
  newAwarded: number | null
  newPoints: number
}

/**
 * Did it stick: for a paper of a „Test asemănător”, the paper it was made from question by question (`followsUp`,
 * null otherwise); for any paper, the tests made from it (`attemptId` null = not written yet).
 */
export interface FollowUpComparison {
  followsUp: { attemptId: number; quizTitle: string; pairs: FollowUpPair[]; understood: number; total: number } | null
  followUps: {
    quizId: number; quizTitle: string; attemptId: number | null; status: QuizAttemptStatus | null
    understood: number; total: number
  }[]
}

export async function getFollowUpComparison(attemptId: number): Promise<FollowUpComparison> {
  const response = await apiFetch(`/admin/quiz/attempts/${attemptId}/follow-up/comparison`)
  return response.json()
}

/** A plain GET the browser makes itself for an <img>; the auth cookie rides along via the /api proxy. */
export function attemptPhotoUrl(attemptId: number, itemId: number, photoId: number): string {
  return `/api/admin/quiz/attempts/${attemptId}/responses/${itemId}/photos/${photoId}`
}

// ---------- Homework (E7) ----------

export type AssignmentState = 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED'

/** One assignment as the teacher's list shows it, with how the class is doing. */
export interface AssignmentSummary {
  id: number
  quizId: number
  quizTitle: string
  schoolClassId: number
  schoolClassName: string
  dueAt: string
  overdue: boolean
  enrolled: number
  /** Handed in, on time or late. */
  done: number
  /** Of those, handed in after the deadline. */
  late: number
  inProgress: number
  notStarted: number
  /** Students excused from it: left out of every count above. */
  excused: number
  /** Catch-up homework: how many students it was given to; 0 = the whole class. */
  forStudents: number
  /** Scheduled: hidden from its students until then. Null = they can see it. */
  availableFrom: string | null
  /** The teacher's last "Trimite reminder"; null = never. Absent from an older server. */
  manualReminderAt?: string | null
}

/** One student's row in the teacher's per-assignment status. */
export interface AssignmentStudentStatus {
  studentId: number
  fullName: string
  state: AssignmentState
  submittedAt: string | null
  late: boolean
  score: number | null
  attemptId: number | null
  /** The student's own deadline; null = the class one. */
  ownDueAt: string | null
  /** The homework does not count for this student. */
  excused: boolean
}

/** One assignment as a student sees it. */
export interface StudentAssignment {
  assignmentId: number
  quizId: number
  quizTitle: string
  schoolClassName: string
  dueAt: string
  state: AssignmentState
  /** Handed in after the deadline. */
  late: boolean
  /** Deadline passed and not handed in yet. */
  overdue: boolean
  /** The open attempt to continue, or the handed-in one whose result to read. */
  attemptId: number | null
  timeLimitMinutes: number | null
  /** Excused: only the teacher's page for one student lists it unless handed in. `dueAt` is already the student's own. */
  excused: boolean
  /** Not released yet: only the teacher's page for one student lists it. Null = the student can see it. */
  availableFrom?: string | null
}

export interface AssignmentInput {
  quizId: number
  /** One homework per class, all with the same deadline. */
  schoolClassIds: number[]
  /** ISO instant. */
  dueAt: string
  /** Scheduled release (ISO instant): hidden from the students until then. Absent/null = now. */
  availableFrom?: string | null
}

export async function listAssignments(): Promise<AssignmentSummary[]> {
  const response = await apiFetch('/admin/assignments')
  return response.json()
}

/**
 * T3: publishes a draft quiz and gives it as homework in one step. All or nothing: if the homework is refused (past
 * deadline, another class's quiz) the quiz stays a draft.
 */
export async function publishAndAssign(
  quizId: number,
  input: { schoolClassId: number; dueAt: string; availableFrom?: string | null },
): Promise<AssignmentSummary> {
  const response = await postJson(`/admin/quizzes/${quizId}/publish-and-assign`, input)
  return response.json()
}

/** The same homework for each chosen class, all or nothing; one summary per class, in the order sent. */
export async function createAssignments(input: AssignmentInput): Promise<AssignmentSummary[]> {
  const response = await postJson('/admin/assignments/batch', input)
  return response.json()
}

/** Catch-up homework: one quiz for some students of one class only (e.g. the ones weak on a chapter). */
export async function createCatchUpAssignment(input: {
  quizId: number
  schoolClassId: number
  studentIds: number[]
  /** ISO instant. */
  dueAt: string
}): Promise<AssignmentSummary> {
  const response = await postJson('/admin/assignments/for-students', input)
  return response.json()
}

/** Moves the deadline; the quiz and class of an assignment never change. */
export async function rescheduleAssignment(id: number, dueAt: string): Promise<AssignmentSummary> {
  const response = await putJson(`/admin/assignments/${id}`, { dueAt })
  return response.json()
}

/** Moves a scheduled homework's release, or (null) gives it to the students now. Refused once they can see it. */
export async function setAssignmentRelease(id: number, availableFrom: string | null): Promise<AssignmentSummary> {
  const response = await putJson(`/admin/assignments/${id}/release`, { availableFrom })
  return response.json()
}

export async function deleteAssignment(id: number): Promise<void> {
  await del(`/admin/assignments/${id}`)
}

/** One student's exception: their own deadline and/or excused; neither puts them back on the class deadline. */
export async function setAssignmentOverride(
  id: number,
  studentId: number,
  override: { dueAt: string | null; excused: boolean },
): Promise<AssignmentStudentStatus[]> {
  const response = await putJson(`/admin/assignments/${id}/students/${studentId}/override`, override)
  return response.json()
}

/** What "Trimite reminder" sent: students emailed, linked parents who got their copy, and when. */
export interface ManualReminder {
  students: number
  parents: number
  sentAt: string
}

/** Emails now the students who have not handed in (409 with the reason when it cannot, e.g. one sent < 12 h ago). */
export async function sendAssignmentReminder(id: number): Promise<ManualReminder> {
  const response = await postJson(`/admin/assignments/${id}/remind`, {})
  return response.json()
}

export async function getAssignmentStatus(id: number): Promise<AssignmentStudentStatus[]> {
  const response = await apiFetch(`/admin/assignments/${id}/status`)
  return response.json()
}

export async function getMyAssignments(): Promise<StudentAssignment[]> {
  const response = await apiFetch('/quiz/assignments')
  return response.json()
}

// --- F1: the teachers' journal ---

export type AuditCategory = 'CONTENT' | 'QUIZ' | 'GRADING' | 'HOMEWORK' | 'PEOPLE' | 'SECURITY'

export type AuditAction =
  | 'CLASS_CREATED' | 'CLASS_UPDATED' | 'CLASS_DELETED'
  | 'BOOK_CREATED' | 'BOOK_UPDATED' | 'BOOK_DELETED'
  | 'CHAPTER_CREATED' | 'CHAPTER_UPDATED' | 'CHAPTER_DELETED'
  | 'EXERCISE_CREATED' | 'EXERCISE_UPDATED' | 'EXERCISE_DELETED'
  | 'EN_CHAPTER_CREATED' | 'EN_CHAPTER_UPDATED' | 'EN_CHAPTER_DELETED' | 'EN_CHAPTER_PHOTO_ADDED' | 'EN_CHAPTER_PHOTO_REMOVED'
  | 'EN_CHAPTER_LESSON_SHOWN' | 'EN_CHAPTER_LESSON_HIDDEN' | 'EN_CHAPTER_LESSON_PAGE_REVIEWED' | 'EN_LESSON_EDITED' | 'EN_LESSON_APPROVED'
  | 'EN_EXAMPLE_ADDED' | 'EN_EXAMPLE_UPDATED' | 'EN_EXAMPLE_DELETED' | 'EN_CHAPTER_SLOTS_UPDATED' | 'EN_EXAM_DATE_SET'
  | 'QUIZ_CREATED' | 'QUIZ_UPDATED' | 'QUIZ_COPIED' | 'QUIZ_SHARED' | 'QUIZ_PUBLISHED' | 'QUIZ_UNPUBLISHED' | 'QUIZ_DELETED'
  | 'QUESTION_ADDED' | 'QUESTION_UPDATED' | 'QUESTION_DELETED' | 'QUESTION_RESTORED' | 'QUESTION_IMAGE_SET' | 'QUESTION_IMAGE_REMOVED' | 'QUIZ_FROM_PHOTOS' | 'QUIZ_FROM_RECAP' | 'QUIZ_FOLLOW_UP' | 'QUIZ_TEMPLATE_SAVED' | 'PAPER_PRINTED' | 'PAPER_SCANNED' | 'RECAP_REVIEWED' | 'RECAP_EDITED'
  | 'ANSWER_GRADED' | 'PAPER_COMMENTED' | 'PAPER_GRADED' | 'PAPER_REOPENED' | 'ATTEMPT_GRANTED' | 'GRADEBOOK_EXPORTED' | 'REPORTS_SHARED' | 'ANSWER_KEY_CORRECTED'
  | 'HOMEWORK_ASSIGNED' | 'HOMEWORK_DIFFERENTIATED' | 'HOMEWORK_RESCHEDULED' | 'HOMEWORK_DELETED' | 'HOMEWORK_OVERRIDE_SET' | 'HOMEWORK_OVERRIDE_REMOVED'
  | 'HOMEWORK_REMINDER_SENT' | 'STUDY_PLAN_PINNED' | 'STUDY_PLAN_UNPINNED'
  | 'ANNOUNCEMENT_POSTED' | 'ANNOUNCEMENT_UPDATED' | 'ANNOUNCEMENT_DELETED'
  | 'ACCOUNT_APPROVED' | 'ACCOUNT_REJECTED' | 'PARENT_LINKED' | 'EXTRA_TIME_CHANGED' | 'CLASS_TEACHER_ADDED' | 'CLASS_TEACHER_REMOVED' | 'SCHOOL_CREATED' | 'SCHOOL_MEMBER_SET' | 'STUDENT_ENROLLED' | 'STUDENT_UNENROLLED'
  | 'INVITE_LINK_CREATED' | 'INVITE_LINK_REVOKED' | 'JOINED_BY_INVITE' | 'STUDENT_REMOVED'
  | 'LOGIN_FAILED' | 'LOGIN_CHALLENGE_STARTED' | 'LOGIN_SUCCEEDED'
  | 'TWO_FACTOR_FAILED' | 'TWO_FACTOR_SUCCEEDED' | 'TWO_FACTOR_ENABLED' | 'TWO_FACTOR_DISABLED'
  | 'TWO_FACTOR_RECOVERY_CODES_REGENERATED' | 'PASSWORD_RESET' | 'GDPR_EXPORT_REQUESTED' | 'TEACHER_SCOPE_DENIED'

/**
 * One row of the journal. Names are today's (an erased account shows its pseudonym); `actorName` is null when the
 * account no longer exists. `entityId` is the attempt for GRADING rows, the quiz for question rows.
 */
export interface AuditEntry {
  id: number
  occurredAt: string
  action: AuditAction
  category: AuditCategory
  actorName: string | null
  entityId: number | null
  label: string
  details: string | null
  studentId: number | null
  studentName: string | null
  relatedName: string | null
}

/** `nextBefore`: pass it as `before` for the next (older) page; null when this page was the last. */
export interface AuditPage {
  entries: AuditEntry[]
  nextBefore: number | null
}

export interface AuditQuery {
  category?: AuditCategory
  studentId?: number
  /** Days, "2026-10-11", both inclusive (school days in Romania's time). */
  from?: string
  to?: string
  before?: number
  limit?: number
}

export async function getAuditLog(query: AuditQuery = {}): Promise<AuditPage> {
  const params = new URLSearchParams()
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value))
  })
  const qs = params.toString()
  const response = await apiFetch(`/admin/audit-log${qs ? `?${qs}` : ''}`)
  return response.json()
}

// --- EN chapter pages: the theory photos and worked examples a student opens after an EN question goes wrong ---

export type EnArea = 'ALGEBRA' | 'GEOMETRY'

/** Where a question sends a student who lost points on it; `ready` = its page has photos or worked examples. */
export interface EnChapterLink {
  id: number
  code: string
  title: string
  ready: boolean
  /** What a wrong answer sends the student to revise: "noțiunile despre …"; null = not written. */
  revisionTopic: string | null
}

/** A chapter in the list ("A1 Ordinea efectuării operațiilor"), with how much the teacher has put on its page. */
export interface EnChapterSummary {
  id: number
  code: string
  title: string
  area: EnArea
  position: number
  /** The chapter (or section) this is a section (or point) of; null = a chapter of its own. */
  parentId: number | null
  /** The page printed in the book where it starts; null = not known. */
  bookPage: number | null
  photoCount: number
  exampleCount: number
}

/** A section or a point under a chapter, with the page of the book it starts on. */
export interface EnSection {
  id: number
  code: string
  title: string
  parentId: number | null
  bookPage: number | null
  /** The written theory of this section (LaTeX between $...$); null = none yet. */
  notes: string | null
}

/** A worked example; `image` is a version token for enExampleImageUrl(), or null when it has no figure. */
export interface EnExample {
  id: number
  statement: string
  solution: string
  image: string | null
}

export interface EnChapterPage {
  id: number
  code: string
  title: string
  area: EnArea
  /** Optional text above the photos (LaTeX allowed). */
  notes: string | null
  parentId: number | null
  /** The chapter whose photos hold this page: itself for a chapter, the chapter above for a section or a point. */
  rootId: number
  bookPage: number | null
  /** Everything under this page (sections, then their points), in book order. */
  sections: EnSection[]
  photos: { id: number }[]
  examples: EnExample[]
  revisionTopic: string | null
}

export interface EnChapterInput {
  code: string
  title: string
  area: EnArea
  notes: string | null
  /** Omitted = keep it a chapter of its own. */
  parentId?: number | null
  bookPage?: number | null
  revisionTopic?: string | null
}

export interface EnExampleInput {
  statement: string
  solution: string
}

export async function listEnChapters(): Promise<EnChapterSummary[]> {
  const response = await apiFetch('/en-chapters')
  return response.json()
}

export async function getEnChapter(id: number): Promise<EnChapterPage> {
  const response = await apiFetch(`/en-chapters/${id}`)
  return response.json()
}

/** A photo never changes (a replaced page is a new photo), so its id is enough for the browser cache. */
export function enChapterPhotoUrl(chapterId: number, photoId: number): string {
  return `/api/en-chapters/${chapterId}/photos/${photoId}`
}

/** One book page written out (V73): the photo it comes from and its text, with "![…](desen:<id>)" for each drawing. */
export interface EnLessonPage {
  photoId: number
  position: number
  /** The page printed in the book (null when the transcript saw none): a "pagina N" link finds the page by it. */
  bookPage: number | null
  markdown: string
  /** V77: the transcription could not read part of it or warned about it; the teacher reads it before any student. */
  needsReview: boolean
  /** Why it needs review ("text necitit: [?]; avertisment: ..."); null when it does not. */
  reviewNote: string | null
}

/**
 * A chapter's book pages written out; a student gets them only once the teacher has shown them (published).
 * photoCount and needsReview are for the teacher (0 for a student): it can be shown only with every photo written out
 * and no page left to review.
 */
export interface EnLesson {
  published: boolean
  photoCount: number
  needsReview: number
  pages: EnLessonPage[]
}

export async function getEnChapterLesson(id: number): Promise<EnLesson> {
  const response = await apiFetch(`/en-chapters/${id}/lesson`)
  return response.json()
}

/** A drawing the app made of a figure; a redrawn figure gets a new id. */
export function enChapterDrawingUrl(chapterId: number, drawingId: number): string {
  return `/api/en-chapters/${chapterId}/drawings/${drawingId}`
}

export async function showEnChapterLesson(id: number, published: boolean): Promise<void> {
  await putJson(`/admin/en-chapters/${id}/lesson`, { published })
}

/** One claim of a chapter's new lesson, with the colour its checks gave it (V78, tutor.verify_lesson). */
export interface WrittenLessonClaim {
  id: string
  where: string
  text: string
  colour: 'green' | 'yellow' | 'red'
  reasons: string[]
  sourceIds: string[]
}

export interface WrittenLessonSource {
  id: string
  kind: string
  label: string
  text: string
}

/**
 * A chapter's NEW lesson (V78), written from all its sources and checked claim by claim. A student gets only
 * `exists` and `markdown`, once it is approved and the chapter shown; the rest is the teacher's review.
 */
export interface WrittenLesson {
  exists: boolean
  markdown?: string | null
  status?: 'draft' | 'flagged' | 'approved' | null
  editedByTeacher?: boolean | null
  redCount?: number | null
  yellowCount?: number | null
  model?: string | null
  approvedAt?: string | null
  updatedAt?: string | null
  claims?: WrittenLessonClaim[] | null
  sources?: WrittenLessonSource[] | null
}

export async function getWrittenLesson(chapterId: number): Promise<WrittenLesson> {
  const response = await apiFetch(`/en-chapters/${chapterId}/written-lesson`)
  return response.json()
}

export async function editWrittenLesson(chapterId: number, markdown: string): Promise<void> {
  await putJson(`/admin/en-chapters/${chapterId}/written-lesson`, { markdown })
}

/** `updatedAt`: the version the teacher read; a lesson generated again or corrected since is refused (409). */
export async function approveWrittenLesson(chapterId: number, readYellow: boolean, updatedAt: string | null | undefined): Promise<void> {
  await postJson(`/admin/en-chapters/${chapterId}/written-lesson/approve`, { readYellow, updatedAt })
}

/** The teacher has read a flagged page against the book (V77). */
export async function markEnLessonPageReviewed(chapterId: number, photoId: number): Promise<void> {
  await postJson(`/admin/en-chapters/${chapterId}/lesson/pages/${photoId}/reviewed`, {})
}

export function enExampleImageUrl(chapterId: number, exampleId: number, version: string): string {
  return `/api/en-chapters/${chapterId}/examples/${exampleId}/image?v=${encodeURIComponent(version)}`
}

export async function createEnChapter(input: EnChapterInput): Promise<EnChapterSummary> {
  const response = await postJson('/admin/en-chapters', input)
  return response.json()
}

export async function updateEnChapter(id: number, input: EnChapterInput): Promise<EnChapterSummary> {
  const response = await putJson(`/admin/en-chapters/${id}`, input)
  return response.json()
}

export async function deleteEnChapter(id: number): Promise<void> {
  await del(`/admin/en-chapters/${id}`)
}

export async function moveEnChapter(id: number, direction: 'UP' | 'DOWN'): Promise<void> {
  await apiFetch(`/admin/en-chapters/${id}/move?direction=${direction}`, { method: 'POST' })
}

export async function uploadEnChapterPhoto(chapterId: number, file: File): Promise<{ id: number }> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiFetch(`/admin/en-chapters/${chapterId}/photos`, { method: 'POST', body: formData })
  return response.json()
}

export async function removeEnChapterPhoto(chapterId: number, photoId: number): Promise<void> {
  await del(`/admin/en-chapters/${chapterId}/photos/${photoId}`)
}

export async function addEnExample(chapterId: number, input: EnExampleInput): Promise<EnExample> {
  const response = await postJson(`/admin/en-chapters/${chapterId}/examples`, input)
  return response.json()
}

export async function updateEnExample(chapterId: number, exampleId: number, input: EnExampleInput): Promise<EnExample> {
  const response = await putJson(`/admin/en-chapters/${chapterId}/examples/${exampleId}`, input)
  return response.json()
}

export async function deleteEnExample(chapterId: number, exampleId: number): Promise<void> {
  await del(`/admin/en-chapters/${chapterId}/examples/${exampleId}`)
}

export async function uploadEnExampleImage(chapterId: number, exampleId: number, file: File): Promise<void> {
  const formData = new FormData()
  formData.append('file', file)
  await apiFetch(`/admin/en-chapters/${chapterId}/examples/${exampleId}/image`, { method: 'PUT', body: formData })
}

export async function removeEnExampleImage(chapterId: number, exampleId: number): Promise<void> {
  await del(`/admin/en-chapters/${chapterId}/examples/${exampleId}/image`)
}

// --- EN chapter proposals for an existing test (stage 3) ---

export interface PartChapterSuggestion {
  partId: number
  chapterId: number | null
  code: string | null
  reason: string | null
}

/** The AI's proposal for one question (null code = none); nothing is changed until the teacher applies it. */
export interface ItemChapterSuggestion {
  itemId: number
  chapterId: number | null
  code: string | null
  reason: string | null
  parts: PartChapterSuggestion[]
}

export async function suggestEnChapters(quizId: number): Promise<ItemChapterSuggestion[]> {
  const response = await postJson(`/admin/quizzes/${quizId}/en-chapter-suggestions`, {})
  return ((await response.json()) as { items: ItemChapterSuggestion[] }).items
}

// ---------- Tutor: hints written from the EN chapter pages ----------

export interface TutorSettings {
  enabled: boolean
}

export async function getTutorSettings(): Promise<TutorSettings> {
  const response = await apiFetch('/admin/tutor/settings')
  return response.json()
}

/** A textbook page a level relied on. */
export interface TutorSource {
  code: string
  title: string
  bookPage: number
}

/** Level 1 = a hint, 2 = a bigger hint, 3 = the full solution. */
export interface TutorLevel {
  level: number
  text: string
  sources: TutorSource[]
}

/** `refusal` ("Nu am asta în manual.") when the levels stopped before 3; `answered` = at least one level. */
export interface TutorHints {
  answered: boolean
  levels: TutorLevel[]
  refusal: string | null
  refusalReason: string | null
  inputTokens: number
  outputTokens: number
  costUsd: number
}

/** "Sugerează indicii (AI)": proposals only; nothing changes in the question until the teacher saves it. */
export async function suggestTutorHints(itemId: number): Promise<TutorHints> {
  const response = await postJson(`/admin/quiz-items/${itemId}/tutor-hints`, {})
  return response.json()
}

/** For each question listed: its EN chapter afterwards (null = automatic); of its requirements, only those listed change. */
export interface EnChapterAssignment {
  itemId: number
  enChapterId: number | null
  parts?: { partId: number; enChapterId: number | null }[]
}

export async function assignEnChapters(quizId: number, items: EnChapterAssignment[]): Promise<void> {
  await putJson(`/admin/quizzes/${quizId}/en-chapters`, { items })
}

// --- The map of EN chapters (stage 4) ---

/** One EN chapter for one student; `percent` null = nothing scored there yet, `ready` = its page has content. */
export interface EnChapterMastery {
  chapterId: number
  code: string
  title: string
  area: EnArea
  earned: number
  possible: number
  percent: number | null
  questions: number
  ready: boolean
}

/** The class grid: students × the EN chapters the class has met (cells in the order of `chapters`). */
export interface EnClassMastery {
  chapters: { id: number; code: string; title: string; area: EnArea }[]
  students: { studentId: number; fullName: string; cells: { chapterId: number; percent: number | null; questions: number }[] }[]
}

export async function getMyEnMastery(): Promise<EnChapterMastery[]> {
  const response = await apiFetch('/quiz/en-mastery')
  return response.json()
}

export async function getChildEnMastery(childId: number): Promise<EnChapterMastery[]> {
  const response = await apiFetch(`/parent/children/${childId}/en-mastery`)
  return response.json()
}

export async function getStudentEnMastery(studentId: number): Promise<EnChapterMastery[]> {
  const response = await apiFetch(`/admin/students/${studentId}/en-mastery`)
  return response.json()
}

export async function getClassEnMastery(classId: number): Promise<EnClassMastery> {
  const response = await apiFetch(`/admin/classes/${classId}/en-mastery`)
  return response.json()
}

// --- „Ce notă iei la EN?" ---

/** The estimated EN grade; available false = too few answers yet (then the grades are null). */
export interface EnPrediction {
  available: boolean
  answers: number
  answersNeeded: number
  grade: number | null
  low: number | null
  high: number | null
  topGains: { chapterId: number; code: string; title: string; gradeGain: number }[]
}

export async function getMyEnPrediction(): Promise<EnPrediction> {
  const response = await apiFetch('/quiz/en-prediction')
  return response.json()
}

export async function getChildEnPrediction(childId: number): Promise<EnPrediction> {
  const response = await apiFetch('/parent/children/' + childId + '/en-prediction')
  return response.json()
}

export async function getStudentEnPrediction(studentId: number): Promise<EnPrediction> {
  const response = await apiFetch('/admin/students/' + studentId + '/en-prediction')
  return response.json()
}

// --- The automatic links: which EN chapter each place on the paper points at by default ---

/** "I.1" (SUBIECTUL I, question 1) or "III.5.b" (problem 5, requirement b) → a chapter. */
export interface EnChapterSlot {
  slot: string
  chapterId: number
  code?: string
}

export async function getEnChapterSlots(): Promise<EnChapterSlot[]> {
  const response = await apiFetch('/admin/en-chapter-slots')
  return response.json()
}

/** Replaces the whole list; a place left out has no automatic link any more. */
export async function saveEnChapterSlots(slots: EnChapterSlot[]): Promise<void> {
  await putJson('/admin/en-chapter-slots', { slots })
}

// ---------- The student's "Nu înțeleg…" box: an AI that explains from the EN lessons and links to them ----------

/** `openTest` = the title of the graded test that closes the box until it is handed in (null = none open). */
export interface StudentTutorStatus {
  enabled: boolean
  dailyLimit: number
  remainingToday: number
  openTest: string | null
}

export async function getStudentTutor(): Promise<StudentTutorStatus> {
  const response = await apiFetch('/quiz/tutor')
  return response.json()
}

/** Where an explanation comes from: open chapter `chapterId` at section `sectionId` (null = the chapter itself). */
export interface TutorLessonLink {
  chapterId: number
  chapterCode: string
  chapterTitle: string
  sectionId: number | null
  title: string
  bookPage: number
}

/** `text` is null when the lessons had nothing; `sentToTeacher` = the question went to the teacher's list. */
export interface TutorExplanation {
  answered: boolean
  text: string | null
  lessons: TutorLessonLink[]
  sentToTeacher: boolean
  remainingToday: number
}

/** One earlier message of the box, oldest first: only so a short follow-up ("și dacă x < 0?") can be understood. */
export interface TutorTurn {
  role: 'user' | 'bot'
  text: string
}

export async function askStudentTutor(question: string, history: TutorTurn[]): Promise<TutorExplanation> {
  const response = await postJson('/quiz/tutor/explain', { question, history })
  return response.json()
}

/** A question the box could not answer from the lessons: the text and when, never who asked. */
export interface TutorUnansweredQuestion {
  id: number
  question: string
  askedAt: string
}

export async function getClassTutorQuestions(classId: number): Promise<TutorUnansweredQuestion[]> {
  const response = await apiFetch(`/admin/classes/${classId}/tutor-questions`)
  return response.json()
}

// ---------- „De ce am greșit?": a student asks, the teacher explains (drafted from the lessons, then approved) ----------

/** The student asks why the option they chose is wrong; the request waits for the teacher. */
export async function askWhyWrong(attemptId: number, itemId: number): Promise<void> {
  await postJson(`/quiz/attempts/${attemptId}/items/${itemId}/why-wrong`, {})
}

/** A draft from the EN lessons: `lesson` is the page it cites; `refusal` ("Nu am asta în manual.") when there is none. */
export interface MistakeDraft {
  answered: boolean
  text: string | null
  lesson: TutorLessonLink | null
  refusal: string | null
}

export async function draftMistakeFromLessons(optionId: number): Promise<MistakeDraft> {
  const response = await postJson(`/admin/quiz-options/${optionId}/mistake-from-lessons`, {})
  return response.json()
}

/** A test with students waiting for an explanation: how many options, how many students, since when. */
export interface ExplanationRequestsRow {
  quizId: number
  quizTitle: string
  options: number
  students: number
  oldest: string
}

export async function listExplanationRequests(): Promise<ExplanationRequestsRow[]> {
  const response = await apiFetch('/admin/explanation-requests')
  return response.json()
}

// ---------- „Dă-mi una asemănătoare": the nearest grile and worked examples by meaning (search only) ----------

/** A worked example of an EN chapter page: `chapterId` owns its picture, `lesson` is where to read it. */
export interface SimilarExample {
  id: number
  chapterId: number
  statement: string
  solution: string
  image: string | null
  lesson: TutorLessonLink | null
}

/** QUESTION: a grilă to answer (`question`); EXAMPLE: a worked example (`example`). */
export interface SimilarEntry {
  kind: 'QUESTION' | 'EXAMPLE'
  question: ReviewQuestion | null
  example: SimilarExample | null
}

/** `indexed` false = the question has no embedding yet (the nightly indexing has not seen it). */
export interface SimilarPractice {
  indexed: boolean
  entries: SimilarEntry[]
}

export async function getSimilar(itemId: number): Promise<SimilarPractice> {
  const response = await apiFetch(`/quiz/items/${itemId}/similar`)
  return response.json()
}

/** Checks one answer to a similar grilă at once; nothing is stored. */
export async function answerSimilar(itemId: number, optionId: number): Promise<ChapterPracticeResult> {
  const response = await postJson(`/quiz/practice/items/${itemId}/answer`, { optionId })
  return response.json()
}

// ---------- „La ce stau prost?": the student's weakest EN chapters, from their own answers (no AI) ----------

/** `lessonChapterId` is the page to open (a section opens its chapter at `lessonSectionId`); `ready` = it has content. */
export interface WeakSpot {
  chapterId: number
  code: string
  title: string
  percent: number
  questions: number
  recentWrong: number
  recentAnswered: number
  sureWrong: number
  lastAnsweredAt: string | null
  lessonChapterId: number
  lessonSectionId: number | null
  ready: boolean
}

export async function getWeakSpots(): Promise<WeakSpot[]> {
  const response = await apiFetch('/quiz/weak-spots')
  return response.json()
}

/** The same list for one student, on the teacher's page of that student. */
export async function getStudentWeakSpots(studentId: number): Promise<WeakSpot[]> {
  const response = await apiFetch(`/admin/students/${studentId}/weak-spots`)
  return response.json()
}

// ---------- „Pe elevi” on a test's statistics: what each student should work on (no AI) ----------

/** A chapter one student is weak at in this test; `enChapterId` null = a textbook chapter (no EN page). */
export interface FocusTopic {
  enChapterId: number | null
  code: string | null
  title: string
  earned: number
  possible: number
}

/** A chapter where `students` of the class are under 70%; `percent` of all its points were earned. */
export interface ClassTopic {
  enChapterId: number | null
  code: string | null
  title: string
  students: number
  percent: number
}

/** One student's paper that counts (highest grade): the question numbers where points were lost, what to work on. */
export interface StudentFocusRow {
  studentId: number
  fullName: string
  attemptId: number
  score: number
  missed: string[]
  focus: FocusTopic[]
}

/** Students weakest first. */
export interface QuizStudentsDto {
  quizId: number
  maxScore: number
  students: StudentFocusRow[]
  classFocus: ClassTopic[]
}

export async function getQuizStudents(quizId: number): Promise<QuizStudentsDto> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/students`)
  return response.json()
}

// --- „Culegere”: the „Teme recapitulative” collection (V82) ---

export type RecapReview = 'DRAFT' | 'APPROVED' | 'REJECTED'

export interface RecapPart {
  label: string
  statement: string
  solution: string | null
  answer: string | null
  /** The number a student types, only when both AI runs reached it; null = none asked. */
  result: string | null
  verified: boolean
}

export interface RecapExercise {
  id: number
  key: string
  tema: number
  number: number
  statement: string
  solution: string | null
  answer: string | null
  result: string | null
  /** AGREE / PARTIAL / PROOF / NEEDS_FIGURE / UNPARSED: what comparing the two AI runs said. */
  aiStatus: string
  verified: boolean
  hasImage: boolean
  figureMissing: boolean
  enChapterId: number | null
  enChapterCode: string | null
  enChapterTitle: string | null
  review: RecapReview
  usedIn: number
  parts: RecapPart[]
}

export interface RecapFilters {
  review?: RecapReview | null
  enChapterId?: number | null
  tema?: number | null
  verified?: boolean | null
  q?: string | null
}

export async function listRecapExercises(filters: RecapFilters = {}): Promise<RecapExercise[]> {
  const params = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== '') params.set(key, String(value))
  })
  const query = params.toString()
  const response = await apiFetch(`/admin/recap/exercises${query ? `?${query}` : ''}`)
  return response.json()
}

export function recapImageUrl(id: number, version = 0): string {
  return `/api/admin/recap/exercises/${id}/image${version ? `?v=${version}` : ''}`
}

export interface RecapEdit {
  statement: string
  solution: string | null
  answer: string | null
  result: string | null
  parts: { statement: string; solution: string | null; answer: string | null; result: string | null }[]
  /** null = recognised again from the text. */
  enChapterId: number | null
}

export async function updateRecapExercise(id: number, edit: RecapEdit): Promise<RecapExercise> {
  const response = await putJson(`/admin/recap/exercises/${id}`, edit)
  return response.json()
}

export async function reviewRecapExercise(id: number, review: RecapReview): Promise<RecapExercise> {
  const response = await postJson(`/admin/recap/exercises/${id}/review`, { review })
  return response.json()
}

export async function waiveRecapFigure(id: number): Promise<RecapExercise> {
  const response = await postJson(`/admin/recap/exercises/${id}/no-figure`, {})
  return response.json()
}

export async function attachRecapImage(id: number, file: File): Promise<RecapExercise> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiFetch(`/admin/recap/exercises/${id}/image`, { method: 'POST', body: formData })
  return response.json()
}

/** Admin only: the zip made by tutor/scripts/teme_bundle.py; only new exercises are added, and drawings only where none. */
export async function importRecap(file: File): Promise<{ added: number; skipped: number; total: number; figuresAdded: number }> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiFetch('/admin/recap/import', { method: 'POST', body: formData })
  return response.json()
}

/** A DRAFT test of the chosen approved exercises, in that order. */
export async function createRecapQuiz(input: { title: string; exerciseIds: number[]; schoolClassId: number | null }): Promise<number> {
  const response = await postJson('/admin/recap/quizzes', input)
  return (await response.json()).quizId
}

/** Approved exercises per EN chapter. */
export async function getRecapChapters(): Promise<{ enChapterId: number; code: string; approved: number }[]> {
  const response = await apiFetch('/admin/recap/chapters')
  return response.json()
}

/** Catch-up homework from the collection: a published test of `count` approved exercises, for the chosen students. */
export async function createRecapCatchUp(input: {
  schoolClassId: number
  enChapterId: number
  studentIds: number[]
  count: number
  /** ISO instant. */
  dueAt: string
  title?: string | null
}): Promise<{ quizId: number; assignmentId: number; exerciseCount: number }> {
  const response = await postJson('/admin/recap/catch-up', input)
  return response.json()
}

// --- „Ținta la EN" + „Planul până la EN" ---

/**
 * What kind of plan the student has: no exam date yet, the exam already over, no target picked, too few answers for an
 * estimate (only this week is planned), the last 21 days (mock papers + review), at the target (one chapter a week),
 * below it (the chapters whose gains cover the gap).
 */
export type StudyPlanMode = 'NO_EXAM_DATE' | 'EXAM_OVER' | 'NO_TARGET' | 'NEEDS_ANSWERS' | 'FINAL' | 'MAINTENANCE' | 'CATCH_UP'

export type StudyPlanItemType = 'LESSON' | 'PRACTICE' | 'MINI_TEST' | 'MOCK' | 'REVIEW'

/** One step; the chapter fields are null for a mock paper and the review. */
export interface StudyPlanItem {
  type: StudyPlanItemType
  chapterId: number | null
  code: string | null
  title: string | null
}

/** Seven days of the plan (the last ends on the exam day); `finalWeek` = mock papers and review. */
export interface StudyPlanWeek {
  number: number
  start: string
  end: string
  finalWeek: boolean
  items: StudyPlanItem[]
}

/** The estimated grade on one day ("2026-11-28"). */
export interface EnSnapshot {
  day: string
  grade: number
  low: number
  high: number
}

/** A chapter the teacher put into the plan. */
export interface StudyPlanPin {
  chapterId: number
  code: string
  title: string
}

/**
 * The plan page: `grade`/`low`/`high` null = no estimate yet (`answers` of `answersNeeded`); `behind` = more than 0,3
 * under the straight line to the target (`expectedToday` = where that line is today); `history` oldest first.
 */
export interface StudyPlan {
  examDate: string | null
  daysLeft: number | null
  target: number | null
  grade: number | null
  low: number | null
  high: number | null
  answers: number
  answersNeeded: number
  mode: StudyPlanMode
  behind: boolean
  expectedToday: number | null
  weeks: StudyPlanWeek[]
  history: EnSnapshot[]
  pins: StudyPlanPin[]
  practiceQuestions: number
}

/** Next to the estimate card's grade: the target (null = none picked) and the days left (null = no exam date). */
export interface EnGoalSummary {
  target: number | null
  examDate: string | null
  daysLeft: number | null
}

export async function getMyStudyPlan(): Promise<StudyPlan> {
  const response = await apiFetch('/quiz/study-plan')
  return response.json()
}

/** Picks (or changes) the student's target; the answer is the new plan. */
export async function setMyEnGoal(targetGrade: number): Promise<StudyPlan> {
  const response = await putJson('/quiz/en-goal', { targetGrade })
  return response.json()
}

export async function getMyEnGoal(): Promise<EnGoalSummary> {
  const response = await apiFetch('/quiz/en-goal')
  return response.json()
}

export async function getChildEnGoal(childId: number): Promise<EnGoalSummary> {
  const response = await apiFetch('/parent/children/' + childId + '/en-goal')
  return response.json()
}

export async function getStudentEnGoal(studentId: number): Promise<EnGoalSummary> {
  const response = await apiFetch('/admin/students/' + studentId + '/en-goal')
  return response.json()
}

export async function getChildStudyPlan(childId: number): Promise<StudyPlan> {
  const response = await apiFetch('/parent/children/' + childId + '/study-plan')
  return response.json()
}

export async function getStudentStudyPlan(studentId: number): Promise<StudyPlan> {
  const response = await apiFetch('/admin/students/' + studentId + '/study-plan')
  return response.json()
}

/** The teacher puts a chapter first into the student's plan; the answer is the plan with it. */
export async function pinStudyPlanChapter(studentId: number, chapterId: number): Promise<StudyPlan> {
  const response = await apiFetch(`/admin/students/${studentId}/study-plan/pins/${chapterId}`, { method: 'PUT' })
  return response.json()
}

export async function unpinStudyPlanChapter(studentId: number, chapterId: number): Promise<StudyPlan> {
  const response = await apiFetch(`/admin/students/${studentId}/study-plan/pins/${chapterId}`, { method: 'DELETE' })
  return response.json()
}

/** One student in the teacher's class view: estimate (null = too few answers), target (null = none), „în urmă". */
export interface ClassGoalRow {
  studentId: number
  fullName: string
  grade: number | null
  low: number | null
  high: number | null
  target: number | null
  expectedToday: number | null
  behind: boolean
}

export async function getClassEnGoals(classId: number): Promise<ClassGoalRow[]> {
  const response = await apiFetch(`/admin/classes/${classId}/en-goals`)
  return response.json()
}

/** The school's EN exam date ("2027-06-17"), null until an admin sets it. */
export async function getEnExamDate(): Promise<string | null> {
  const response = await apiFetch('/admin/en-exam-date')
  return ((await response.json()) as { examDate: string | null }).examDate
}

/** Sets (or, with null, takes away) the EN exam date; a day already gone is refused. */
export async function setEnExamDate(examDate: string | null): Promise<string | null> {
  const response = await putJson('/admin/en-exam-date', { examDate })
  return ((await response.json()) as { examDate: string | null }).examDate
}

// ---------------------------------------------------------------- notifications (the bell, V86)

export type NotificationType =
  | 'RESULT_READY'
  | 'ASSIGNMENT_NEW'
  | 'ASSIGNMENT_DUE_SOON'
  | 'SUBMISSION_RECEIVED'
  | 'ACCOUNT_PENDING'
  | 'FOLLOWUP_ASSIGNED'
  | 'BADGE_EARNED'
  | 'WEEKLY_DIGEST'
  | 'ANNOUNCEMENT'
  | 'MESSAGE_RECEIVED'
  | 'REPORT_READY'

export interface AppNotification {
  id: number
  type: NotificationType
  title: string
  body: string | null
  /** A route of this app, or null. */
  link: string | null
  createdAt: string
  /** null = not read yet. */
  readAt: string | null
}

/** The latest 30 notifications of the signed-in account, newest first. */
export async function listNotifications(): Promise<AppNotification[]> {
  const response = await apiFetch('/notifications')
  return response.json()
}

/**
 * The bell's number. Asked on its own every minute, so it never trades the refresh cookie for a new session (a 401
 * just fails): the poll must not keep alive a session nobody is using (the idle sign-out).
 */
export async function getUnreadNotificationCount(): Promise<number> {
  const response = await send('/notifications/unread-count', {})
  if (!response.ok) {
    throw new ApiError(response.status, await response.text().catch(() => ''), response.headers)
  }
  const body: { count: number } = await response.json()
  return body.count
}

export async function markNotificationRead(id: number): Promise<void> {
  await apiFetch(`/notifications/${id}/read`, { method: 'POST' })
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiFetch('/notifications/read-all', { method: 'POST' })
}

// ---------------------------------------------------------------- push notifications (V97)

export interface PushDevice {
  id: number
  userAgent: string | null
  createdAt: string
  lastUsedAt: string | null
}

export interface PushPreferences {
  types: Record<string, boolean>
  quietFrom: string
  quietTo: string
}

export async function getPushPublicKey(): Promise<string> {
  const response = await apiFetch('/push/public-key')
  return ((await response.json()) as { publicKey: string }).publicKey
}

export interface PushSubscriptionPayload {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export async function savePushSubscription(subscription: PushSubscriptionPayload): Promise<void> {
  await postJson('/push/subscriptions', subscription)
}

export async function listPushDevices(): Promise<PushDevice[]> {
  const response = await apiFetch('/push/subscriptions')
  return response.json()
}

export async function deletePushDevice(id: number): Promise<void> {
  await apiFetch(`/push/subscriptions/${id}`, { method: 'DELETE' })
}

export async function deleteCurrentPushEndpoint(endpoint: string): Promise<void> {
  await apiFetch(`/push/subscriptions/current?endpoint=${encodeURIComponent(endpoint)}`, { method: 'DELETE' })
}

export async function getNotificationPreferences(): Promise<PushPreferences> {
  const response = await apiFetch('/me/notification-push')
  return response.json()
}

export async function saveNotificationPreferences(preferences: PushPreferences): Promise<PushPreferences> {
  const response = await putJson('/me/notification-push', preferences)
  return response.json()
}

// ---------------------------------------------------------------- teacher/student/parent messages (V98)

export interface MessageContact {
  id: number
  fullName: string
  role: Role
  studentId: number | null
  officeHoursNote: string | null
}

export interface ConversationSummary {
  id: number
  teacherId: number
  otherId: number
  studentId: number
  attemptId: number | null
  itemId: number | null
  subject: string | null
  resolvedAt: string | null
  lastMessageAt: string
  otherName: string
  preview: string
  unreadCount: number
  resolved: boolean
  questionText: string | null
  questionPoints: number | null
  officeHoursNote: string | null
}

export interface ThreadMessage {
  id: number
  senderId: number
  senderName: string
  body: string
  images: string[]
  createdAt: string
  deletedAt: string | null
  readByOther: boolean
  mine: boolean
}

export interface MessagingSettings {
  messagesFromParents: boolean
  parentsOfficeHoursOnly: boolean
  officeHoursNote: string | null
}

export async function listMessageContacts(): Promise<MessageContact[]> {
  const response = await apiFetch('/messages/contacts')
  return response.json()
}

export async function listConversations(filter = 'all', page = 0): Promise<ConversationSummary[]> {
  const response = await apiFetch(`/messages/conversations?filter=${encodeURIComponent(filter)}&page=${page}`)
  return response.json()
}

export async function startConversation(request: { teacherId?: number; otherId?: number; studentId?: number; attemptId?: number; itemId?: number; subject?: string }): Promise<ConversationSummary> {
  const response = await postJson('/messages/conversations', request)
  return response.json()
}

export async function getConversation(id: number): Promise<ConversationSummary> {
  const response = await apiFetch(`/messages/conversations/${id}`)
  return response.json()
}

export async function getConversationMessages(id: number, before?: number): Promise<ThreadMessage[]> {
  const suffix = before === undefined ? '' : `?before=${before}`
  const response = await apiFetch(`/messages/conversations/${id}/messages${suffix}`)
  return response.json()
}

export async function sendConversationMessage(id: number, body: string, images: File[]): Promise<ThreadMessage> {
  const form = new FormData()
  form.set('body', body)
  images.forEach((image) => form.append('images', image))
  const response = await apiFetch(`/messages/conversations/${id}/messages`, { method: 'POST', body: form })
  return response.json()
}

export async function markConversationRead(id: number): Promise<void> {
  await postJson(`/messages/conversations/${id}/read`, {})
}

export async function resolveConversation(id: number): Promise<void> {
  await postJson(`/messages/conversations/${id}/resolve`, {})
}

export async function deleteConversationMessage(id: number): Promise<void> {
  await apiFetch(`/messages/messages/${id}`, { method: 'DELETE' })
}

export async function getMessageUnreadCount(): Promise<number> {
  const response = await apiFetch('/messages/unread-count')
  return ((await response.json()) as { count: number }).count
}

export async function getMessagingSettings(): Promise<MessagingSettings> {
  const response = await apiFetch('/me/messaging-settings')
  return response.json()
}

export async function saveMessagingSettings(settings: MessagingSettings): Promise<MessagingSettings> {
  const response = await putJson('/me/messaging-settings', settings)
  return response.json()
}

// ---------- B: badges, daily goal, class leaderboard (V89) ----------

export type BadgeCode = 'STREAK_7' | 'STREAK_30' | 'CHAPTER_MASTERED' | 'PERFECT_TEST' | 'FIRST_MOCK' | 'COMEBACK' | 'GOAL_REACHED'

export interface Badge {
  code: BadgeCode
  title: string
  /** What it was for ("Fracții", "Test 3"); null = nothing to add. */
  detail: string | null
  earnedAt: string
  /** The "Insignă nouă" card was shown already. */
  seen: boolean
}

export type DailyGoalKind = 'QUESTIONS' | 'MINUTES'

export interface DailyGoal {
  kind: DailyGoalKind
  target: number
  /** Today's count (Bucharest day): questions answered, or estimated minutes. */
  done: number
  reached: boolean
}

export interface Gamification {
  badges: Badge[]
  /** null = none picked yet. */
  dailyGoal: DailyGoal | null
}

export async function getGamification(): Promise<Gamification> {
  const response = await apiFetch('/student/gamification')
  return response.json()
}

/** 5-50 questions or 5-60 minutes; anything else is a 400 with the reason. */
export async function setDailyGoal(kind: DailyGoalKind, target: number): Promise<DailyGoal> {
  const response = await putJson('/student/gamification/daily-goal', { kind, target })
  return response.json()
}

export async function markBadgesSeen(): Promise<void> {
  await postJson('/student/gamification/badges/seen', {})
}

export async function getChildBadges(childId: number): Promise<Badge[]> {
  const response = await apiFetch(`/parent/children/${childId}/badges`)
  return response.json()
}

export interface LeaderboardRow {
  rank: number
  /** The student's own name on their own row, "Elev N" on the others. */
  name: string
  questions: number
  me: boolean
}

export interface Leaderboard {
  className: string
  rows: LeaderboardRow[]
}

/** null while no class of the student has it on (the server's 404). */
export async function getLeaderboard(): Promise<Leaderboard | null> {
  try {
    const response = await apiFetch('/student/leaderboard')
    return await response.json()
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

export async function getClassLeaderboard(classId: number): Promise<boolean> {
  const response = await apiFetch(`/admin/classes/${classId}/leaderboard`)
  return ((await response.json()) as { enabled: boolean }).enabled
}

export async function setClassLeaderboard(classId: number, enabled: boolean): Promise<boolean> {
  const response = await putJson(`/admin/classes/${classId}/leaderboard`, { enabled })
  return ((await response.json()) as { enabled: boolean }).enabled
}

// ---------- C: "Săptămâna ta", Monday's summary (V90) ----------

export interface WeeklyDigest {
  /** Monday and Sunday of the week, yyyy-mm-dd. */
  weekStart: string
  weekEnd: string
  studentName: string
  questions: number
  /** An estimate: tests from start to hand-in, one minute per review answer. */
  minutes: number
  activeDays: number
  testsHandedIn: number
  grades: { quizTitle: string; score: number; maxScore: number }[]
  badges: string[]
  homeworkMissed: number
  streak: number
  /** Nothing done that week. */
  quiet: boolean
}

/** The newest summary; null before the first Monday. */
export async function getMyLatestDigest(): Promise<WeeklyDigest | null> {
  const response = await apiFetch('/student/digest/latest')
  return response.status === 204 ? null : response.json()
}

export async function getChildLatestDigest(childId: number): Promise<WeeklyDigest | null> {
  const response = await apiFetch(`/parent/children/${childId}/digest/latest`)
  return response.status === 204 ? null : response.json()
}

/** The email's "stop these emails" link (no session); a bad link is a 400 with the reason. */
export async function unsubscribeDigest(token: string): Promise<void> {
  await apiFetch(`/public/digest/unsubscribe?token=${encodeURIComponent(token)}`, { method: 'POST' })
}

// ---- 4.4 Class announcements ----

/** One announcement as a student or parent sees it. */
export interface Announcement {
  id: number
  classId: number
  className: string
  authorName: string | null
  /** Markdown + LaTeX, shown with MathContent. */
  body: string
  pinned: boolean
  expiresAt: string | null
  /** Optional date for a class event; shown on the calendar. */
  eventAt?: string | null
  createdAt: string
  read: boolean
}

/** One announcement as its teacher sees it, with how many of its readers pressed "Am citit". */
export interface TeacherAnnouncement {
  id: number
  body: string
  pinned: boolean
  visibleToParents: boolean
  expiresAt: string | null
  eventAt?: string | null
  createdAt: string
  updatedAt: string | null
  expired: boolean
  readCount: number
  audienceCount: number
}

export interface AnnouncementRequest {
  body: string
  pinned: boolean
  visibleToParents: boolean
  expiresAt: string | null
  eventAt?: string | null
  /** On create only: an email to each reader too. */
  sendEmail: boolean
}

export async function getMyAnnouncements(role: 'STUDENT' | 'PARENT'): Promise<Announcement[]> {
  const response = await apiFetch(role === 'PARENT' ? '/parent/announcements' : '/student/announcements')
  return response.json()
}

export async function markAnnouncementRead(role: 'STUDENT' | 'PARENT', id: number): Promise<void> {
  await postJson(`/${role === 'PARENT' ? 'parent' : 'student'}/announcements/${id}/read`, {})
}

export async function getClassAnnouncements(classId: number): Promise<TeacherAnnouncement[]> {
  const response = await apiFetch(`/admin/classes/${classId}/announcements`)
  return response.json()
}

export async function createAnnouncement(classId: number, request: AnnouncementRequest): Promise<TeacherAnnouncement> {
  const response = await postJson(`/admin/classes/${classId}/announcements`, request)
  return response.json()
}

export async function updateAnnouncement(id: number, request: AnnouncementRequest): Promise<TeacherAnnouncement> {
  const response = await putJson(`/admin/announcements/${id}`, request)
  return response.json()
}

export async function deleteAnnouncement(id: number): Promise<void> {
  await apiFetch(`/admin/announcements/${id}`, { method: 'DELETE' })
}

// ---- 5.3 Calendar and private iCalendar subscriptions ----

export interface CalendarEvent {
  id: string
  title: string
  description: string
  type: 'ASSIGNMENT_OPEN' | 'ASSIGNMENT_DUE' | 'ANNOUNCEMENT' | 'EN_EXAM' | 'STUDY_PLAN' | string
  startsAt: string | null
  allDayDate: string | null
  url: string | null
  className: string | null
}

export async function getCalendarEvents(from: string, to: string, studentId?: number): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({ from, to })
  if (studentId !== undefined) params.set('studentId', String(studentId))
  const response = await apiFetch(`/calendar/events?${params}`)
  return response.json()
}

export async function getCalendarSubscription(): Promise<{ active: boolean }> {
  const response = await apiFetch('/calendar/subscription')
  return response.json()
}

/** Issuing again revokes the previous link; the raw bearer URL is returned once. */
export async function createCalendarSubscription(): Promise<{ feedUrl: string }> {
  const response = await postJson('/calendar/subscription', {})
  return response.json()
}

export async function revokeCalendarSubscription(): Promise<void> {
  await del('/calendar/subscription')
}

// ---------- 4.2 Question bank ----------

export type BankDifficulty = 'NEW' | 'EASY' | 'MEDIUM' | 'HARD'

export interface BankItem {
  itemId: number
  quizId: number
  quizTitle: string
  template: boolean
  statement: string
  type: QuizItemType
  points: number
  enChapterCode: string | null
  enChapterTitle: string | null
  /** Points earned out of points possible over the graded answers; null = none yet. */
  successPercent: number | null
  answers: number
  difficulty: BankDifficulty
  difficultyOverridden: boolean
  lastAnsweredAt: string | null
}

export interface BankPage {
  items: BankItem[]
  total: number
  page: number
  pageSize: number
}

export interface BankFilter {
  q?: string
  enChapter?: number | null
  type?: QuizItemType | ''
  difficulty?: BankDifficulty | ''
  maxSuccess?: number | null
  unused?: boolean
  page?: number
}

export async function searchQuestionBank(filter: BankFilter): Promise<BankPage> {
  const query = new URLSearchParams()
  if (filter.q?.trim()) query.set('q', filter.q.trim())
  if (filter.enChapter) query.set('enChapter', String(filter.enChapter))
  if (filter.type) query.set('type', filter.type)
  if (filter.difficulty) query.set('difficulty', filter.difficulty)
  if (filter.maxSuccess != null) query.set('maxSuccess', String(filter.maxSuccess))
  if (filter.unused) query.set('unused', 'true')
  if (filter.page) query.set('page', String(filter.page))
  const qs = query.toString()
  const response = await apiFetch(`/admin/question-bank${qs ? `?${qs}` : ''}`)
  return response.json()
}

/** Copies of the picked questions at the end of the test (with options, hints and pictures). */
export async function importBankItems(quizId: number, itemIds: number[]): Promise<{ added: number }> {
  const response = await postJson(`/admin/quizzes/${quizId}/items/import`, { itemIds })
  return response.json()
}

/** The teacher's say on a question's difficulty; null = back to what the answers say. */
export async function setItemDifficulty(itemId: number, difficulty: Exclude<BankDifficulty, 'NEW'> | null): Promise<void> {
  await putJson(`/admin/quiz-items/${itemId}/difficulty`, { difficulty })
}

// ---------------------------------------------------------------- 6.1 Caiet de greșeli

export interface MistakeOption {
  id: number
  position: number
  text: string
  /** null while the test's key is still hidden (a retake is left). */
  correct: boolean | null
}

export interface MistakePart {
  id: number
  label: string
  statement: string | null
  points: number
  solution: string | null
}

export type MistakeSourceName = 'TEST' | 'REVIEW' | 'PRACTICE'

export interface MistakeEntry {
  id: number
  itemId: number
  source: MistakeSourceName
  quizTitle: string
  type: QuizItemType
  statement: string
  image: string | null
  points: number
  options: MistakeOption[]
  selectedOptionId: number | null
  numericAnswer: string | null
  attemptId: number | null
  photoIds: number[]
  awardedPoints: number | null
  keyHidden: boolean
  solution: string | null
  correctNumeric: string | null
  parts: MistakePart[]
  teacherComment: string | null
  mistakeNote: string | null
  studentNote: string | null
  chapter: ChapterLinkEn | null
  learned: boolean
  correctStreak: number
  firstWrongAt: string
  lastWrongAt: string
}

/** The EN chapter a mistake belongs to (same shape as the result page's lesson link). */
export interface ChapterLinkEn {
  id: number
  code: string
  title: string
  ready: boolean
  revisionTopic: string | null
}

export interface MistakeChapterGroup {
  chapterId: number | null
  code: string | null
  title: string
  open: number
  learned: number
  entries: MistakeEntry[]
}

export interface MistakeNotebook {
  open: number
  learned: number
  chapters: MistakeChapterGroup[]
}

export type MistakeStatus = 'open' | 'learned' | 'all'

export interface MistakeSummary {
  open: number
  learned: number
  chapters: { code: string | null; title: string; open: number; learned: number }[]
}

export interface MistakeRetry {
  id: number
  itemId: number
  type: QuizItemType
  statement: string
  image: string | null
  options: MistakeOption[]
  /** The barem, for a problem only: the student grades themself against it. */
  solution: string | null
  parts: MistakePart[]
}

export type SelfGrade = 'CORRECT' | 'PARTIAL' | 'WRONG'

export interface MistakeRetryResult {
  correct: boolean
  correctOptionId: number | null
  correctNumeric: string | null
  solution: string | null
  learned: boolean
  correctStreak: number
}

export async function getMistakeNotebook(status: MistakeStatus = 'open', chapter?: string): Promise<MistakeNotebook> {
  const params = new URLSearchParams({ status })
  if (chapter) params.set('chapter', chapter)
  const response = await apiFetch(`/student/mistakes?${params}`)
  return response.json()
}

export async function retryMistake(id: number): Promise<MistakeRetry> {
  const response = await postJson(`/student/mistakes/${id}/retry`, {})
  return response.json()
}

export async function answerMistake(
  id: number,
  answer: { optionId?: number; numeric?: string; selfGrade?: SelfGrade },
): Promise<MistakeRetryResult> {
  const response = await postJson(`/student/mistakes/${id}/answer`, answer)
  return response.json()
}

export async function saveMistakeNote(id: number, note: string): Promise<void> {
  await putJson(`/student/mistakes/${id}/note`, { note })
}

export async function getChildMistakeSummary(childId: number): Promise<MistakeSummary> {
  const response = await apiFetch(`/parent/children/${childId}/mistakes/summary`)
  return response.json()
}

export async function getStudentMistakes(studentId: number): Promise<MistakeNotebook> {
  const response = await apiFetch(`/admin/students/${studentId}/mistakes`)
  return response.json()
}

// ---- 6.3 Simulare EN ----

export interface StartedSimulation {
  attemptId: number
  quizId: number
  resumed: boolean
}

export interface SimulationSummary {
  attemptId: number
  quizId: number
  status: string
  startedAt: string
  score: number | null
  maxScore: number
  grade: number | null
  selfGraded: boolean
  minutes: number
}

export type SimulationGrading = 'SELF' | 'TEACHER'

export interface SimulationHistory {
  perWeek: number
  leftThisWeek: number
  grading: SimulationGrading
  simulations: SimulationSummary[]
}

export interface SimulationSectionTime {
  section: string
  seconds: number
  recommendedMinutes: number
  points: number
  maxPoints: number
}

export interface SimulationItemTime {
  itemId: number
  number: string
  section: string | null
  seconds: number
  awarded: number | null
  points: number
}

export interface SimulationLostChapter {
  chapterId: number
  code: string
  title: string
  lost: number
}

export interface SimulationReport {
  attemptId: number
  quizId: number
  status: string
  score: number | null
  maxScore: number | null
  grade: number | null
  selfGraded: boolean
  target: number | null
  previous: SimulationSummary[]
  sections: SimulationSectionTime[]
  items: SimulationItemTime[]
  lostChapters: SimulationLostChapter[]
  selfGradingOpen: boolean
}

export interface SelfGradePart {
  partId: number
  label: string
  statement: string | null
  points: number
  solution: string | null
}

export interface SelfGradeItem {
  itemId: number
  number: string
  statement: string
  points: number
  solution: string | null
  parts: SelfGradePart[]
  photoIds: number[]
}

export interface SelfGradeSheet {
  attemptId: number
  items: SelfGradeItem[]
}

export interface SimulationSettings {
  grading: SimulationGrading
  perWeek: number
}

export async function startSimulation(): Promise<StartedSimulation> {
  const response = await postJson('/student/simulations', {})
  return response.json()
}

export async function getSimulationHistory(): Promise<SimulationHistory> {
  const response = await apiFetch('/student/simulations')
  return response.json()
}

export async function getSimulationReport(attemptId: number): Promise<SimulationReport> {
  const response = await apiFetch(`/student/simulations/${attemptId}/report`)
  return response.json()
}

export async function getSelfGradeSheet(attemptId: number): Promise<SelfGradeSheet> {
  const response = await apiFetch(`/student/simulations/${attemptId}/self-grade`)
  return response.json()
}

export async function submitSelfGrade(
  attemptId: number,
  request: { itemPoints: Record<number, number>; partPoints: Record<number, number> },
): Promise<SimulationReport> {
  const response = await postJson(`/student/simulations/${attemptId}/self-grade`, request)
  return response.json()
}

/** Seconds per question since the last call; the server caps them at the real time. */
export async function addAttemptTime(attemptId: number, seconds: Record<number, number>): Promise<void> {
  await putJson(`/quiz/attempts/${attemptId}/time`, seconds)
}

export async function getChildSimulations(childId: number): Promise<SimulationSummary[]> {
  const response = await apiFetch(`/parent/children/${childId}/simulations`)
  return response.json()
}

export async function getStudentSimulations(studentId: number): Promise<SimulationSummary[]> {
  const response = await apiFetch(`/admin/students/${studentId}/simulations`)
  return response.json()
}

export async function getSimulationSettings(classId: number): Promise<SimulationSettings> {
  const response = await apiFetch(`/admin/classes/${classId}/simulation-settings`)
  return response.json()
}

export async function saveSimulationSettings(classId: number, settings: SimulationSettings): Promise<SimulationSettings> {
  const response = await putJson(`/admin/classes/${classId}/simulation-settings`, settings)
  return response.json()
}

// ---- 6.5 Fișa mea de formule ----

export interface FormulaEntry {
  id: number
  formulaId: number | null
  slug: string | null
  chapterId: number | null
  chapterCode: string | null
  chapterTitle: string | null
  name: string
  latex: string
  note: string | null
  position: number
  box: number
  dueOn: string | null
  own: boolean
}

export interface FormulaSheet {
  entries: FormulaEntry[]
  dueToday: number
  classSheet: number
}

export interface EnFormula {
  id: number
  chapterId: number
  chapterCode: string
  chapterTitle: string
  slug: string
  name: string
  latex: string
}

export type AddFormulaRequest =
  | { formulaId: number }
  | { chapterId: number; slug: string }
  | { name: string; latex: string; chapterId?: number | null; note?: string | null }

export async function getFormulaSheet(): Promise<FormulaSheet> {
  const response = await apiFetch('/student/formula-sheet')
  return response.json()
}

export async function addFormula(request: AddFormulaRequest): Promise<FormulaEntry> {
  const response = await postJson('/student/formula-sheet', request)
  return response.json()
}

export async function saveFormulaNote(id: number, note: string): Promise<FormulaEntry> {
  const response = await apiFetch(`/student/formula-sheet/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  })
  return response.json()
}

export async function orderFormulas(ids: number[]): Promise<void> {
  await putJson('/student/formula-sheet/order', ids)
}

export async function removeFormula(id: number): Promise<void> {
  await apiFetch(`/student/formula-sheet/${id}`, { method: 'DELETE' })
}

export async function getFormulaDrill(): Promise<FormulaEntry[]> {
  const response = await apiFetch('/student/formula-sheet/drill')
  return response.json()
}

export async function answerFormulaDrill(id: number, known: boolean): Promise<FormulaEntry> {
  const response = await postJson(`/student/formula-sheet/drill/${id}`, { known })
  return response.json()
}

export async function copyClassFormulas(): Promise<{ added: number }> {
  const response = await postJson('/student/formula-sheet/copy-class', {})
  return response.json()
}

// --- 7.3 Tipărire test pentru hârtie ---

export interface PrintCreated {
  printId: number
  token: string
  variants: number
  letters: string[]
}

export interface PrintRosterRow {
  studentId: number
  name: string
  attemptId: number | null
  letter: string | null
  status: QuizAttemptStatus | null
  pages: number
}

export interface PaperPrintInfo {
  printId: number
  quizId: number
  quizTitle: string
  classId: number | null
  className: string | null
  variants: number
  letters: string[]
  token: string
  createdAt: string
  students: PrintRosterRow[]
}

export interface PrintVariantItem {
  id: number
  number: number
  type: QuizItemType
  section: string | null
  statement: string
  points: number
  image: string | null
  options: { letter: string; text: string; correct: boolean }[]
  parts: { label: string; statement: string; points: number; solution: string | null }[]
  correctLetter: string | null
  answer: string | null
  solution: string | null
}

export interface PrintVariant {
  printId: number
  quizId: number
  quizTitle: string
  className: string | null
  letter: string
  variants: number
  token: string
  maxScore: number
  items: PrintVariantItem[]
}

export interface PaperAttempt {
  attemptId: number
  quizId: number
  quizTitle: string
  letter: string
  status: QuizAttemptStatus
  uploadUntil: string | null
  photoItemId: number | null
  photoIds: number[]
  choices: { itemId: number; number: number; statement: string; options: { id: number; letter: string; text: string }[]; selectedOptionId: number | null }[]
  studentName: string
}

export async function createPaperPrint(quizId: number, classId: number, variants: number): Promise<PrintCreated> {
  const response = await postJson(`/admin/quizzes/${quizId}/prints`, { classId, variants })
  return response.json()
}

export async function getPaperPrint(printId: number): Promise<PaperPrintInfo> {
  const response = await apiFetch(`/admin/prints/${printId}`)
  return response.json()
}

export async function getPrintVariant(printId: number, letter: string): Promise<PrintVariant> {
  const response = await apiFetch(`/admin/prints/${printId}/variant/${encodeURIComponent(letter)}`)
  return response.json()
}

/** The QR code: opens (or reopens) the signed-in student's attempt for this sheet. */
export async function openPaperAttempt(token: string, letter: string): Promise<PaperAttempt> {
  const response = await apiFetch(`/paper/${encodeURIComponent(token)}/${encodeURIComponent(letter)}`)
  return response.json()
}

/** The teacher scans one student's sheet in: their paper attempt, opened for them. */
export async function scanPaperFor(printId: number, studentId: number, letter: string): Promise<PaperAttempt> {
  const response = await postJson(`/admin/prints/${printId}/scan`, { studentId, letter })
  return response.json()
}

export async function uploadPaperPageAsTeacher(attemptId: number, file: File): Promise<AnswerPhotos> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiFetch(`/admin/prints/attempts/${attemptId}/photo`, { method: 'POST', body: formData })
  return response.json()
}

export async function choosePaperOptionAsTeacher(attemptId: number, itemId: number, optionId: number): Promise<void> {
  await putJson(`/admin/prints/attempts/${attemptId}/responses/${itemId}`, { optionId })
}

export async function submitPaperAsTeacher(attemptId: number): Promise<void> {
  await apiFetch(`/admin/prints/attempts/${attemptId}/submit`, { method: 'POST' })
}

// --- 7.4 Rapoarte pentru ședința cu părinții ---

export interface ProgressReport {
  studentId: number
  studentName: string
  classId: number
  className: string
  teacherName: string | null
  from: string
  to: string
  grades: { title: string; date: string | null; grade: number; classAverage: number | null }[]
  average: number | null
  classAverage: number | null
  chapters: { code: string; title: string; percent: number; questions: number }[]
  estimate: { grade: number | null; low: number | null; high: number | null; target: number | null; history: { day: string; grade: number }[] }
  lastSimulation: { date: string; grade: number } | null
  homework: { total: number; onTime: number; late: number; missing: number }
  activity: { activeDays: number; longestStreak: number }
  strengths: string[]
  toWork: string[]
  teacherComment: string | null
  sharedAt: string | null
}

export interface ReportRow {
  studentId: number
  name: string
  reportId: number | null
  comment: string | null
  sharedAt: string | null
}

export interface SentReport {
  id: number
  className: string
  from: string
  to: string
  sharedAt: string
}

const periodQuery = (from: string, to: string) => `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`

export async function listClassReports(classId: number, from: string, to: string): Promise<ReportRow[]> {
  const response = await apiFetch(`/admin/classes/${classId}/reports?${periodQuery(from, to)}`)
  return response.json()
}

export async function previewReport(classId: number, studentId: number, from: string, to: string): Promise<ProgressReport> {
  const response = await apiFetch(`/admin/reports/preview?classId=${classId}&studentId=${studentId}&${periodQuery(from, to)}`)
  return response.json()
}

export async function saveReportComment(classId: number, studentId: number, from: string, to: string, comment: string): Promise<void> {
  await putJson('/admin/reports/comment', { classId, studentId, from, to, comment })
}

/** Freezes the class's reports for the period and sends them to the parents (the bell). Cannot be taken back. */
export async function shareReports(classId: number, from: string, to: string): Promise<{ sent: number }> {
  const response = await postJson(`/admin/classes/${classId}/reports/share`, { from, to })
  return response.json()
}

export async function listSentReports(childId: number): Promise<SentReport[]> {
  const response = await apiFetch(`/parent/children/${childId}/reports`)
  return response.json()
}

export async function getSentReport(childId: number, reportId: number): Promise<ProgressReport> {
  const response = await apiFetch(`/parent/children/${childId}/reports/${reportId}`)
  return response.json()
}

// ---------------------------------------------------------------- 7.2 differentiated homework (V105)

export interface LevelOverride { studentId: number; level: number }

export interface DifferentiationStudent {
  studentId: number
  name: string
  level: number
  overridden: boolean
  percent: number | null
  questions: number
}

export interface DifferentiationLevel {
  level: number
  students: number
  wantEasy: number
  wantMedium: number
  wantHard: number
  haveEasy: number
  haveMedium: number
  haveHard: number
}

export interface DifferentiationPreview {
  students: DifferentiationStudent[]
  levels: DifferentiationLevel[]
  bank: number
  warnings: string[]
}

export interface DifferentiatedHomework {
  id: number
  title: string
  classId: number
  className: string
  dueAt: string
  students: number
  handedIn: number
  assignmentIds: number[]
}

export interface DifferentiatedLevels {
  id: number
  title: string
  className: string
  dueAt: string
  questionCount: number
  chapters: string[]
  levels: {
    level: number
    average: number | null
    students: { studentId: number; name: string; assignmentId: number; quizId: number; overridden: boolean; handedIn: boolean; percent: number | null; suggestUp: boolean }[]
  }[]
}

export async function previewDifferentiation(classId: number, input: { chapterIds: number[]; count: number; overrides: LevelOverride[] }): Promise<DifferentiationPreview> {
  const response = await postJson(`/admin/classes/${classId}/differentiated/preview`, input)
  return response.json()
}

/** One test per student at their level, each given to that student alone. */
export async function createDifferentiated(classId: number, input: { title: string; chapterIds: number[]; count: number; dueAt: string; overrides: LevelOverride[] }): Promise<{ id: number; students: number; questions: number }> {
  const response = await postJson(`/admin/classes/${classId}/differentiated`, input)
  return response.json()
}

export async function listDifferentiated(): Promise<DifferentiatedHomework[]> {
  const response = await apiFetch('/admin/differentiated')
  return response.json()
}

export async function getDifferentiatedLevels(id: number): Promise<DifferentiatedLevels> {
  const response = await apiFetch(`/admin/differentiated/${id}/levels`)
  return response.json()
}

// ---------------------------------------------------------------- 7.1 live mode (V106)

export type LivePhase = 'LOBBY' | 'QUESTION' | 'REVEAL' | 'ENDED'

export interface LiveQuestion {
  id: number
  type: QuizItemType
  statement: string
  imageKey: string | null
  options: { id: number; letter: string; text: string }[]
}

export interface LiveReveal {
  itemId: number
  answered: number
  correct: number
  correctOptionId: number | null
  correctValue: string | null
  options: { optionId: number; letter: string; text: string; count: number; correct: boolean }[]
  wrongValues: { value: string; count: number }[]
}

export interface LiveTeacherState {
  sessionId: number
  code: string | null
  className: string
  quizTitle: string
  phase: LivePhase
  index: number
  total: number
  question: LiveQuestion | null
  deadline: number | null
  timerSeconds: number | null
  joined: string[]
  answered: number
  reveal: LiveReveal | null
}

/** A student's phone: fields not yet known (the answer before the reveal) are left out. */
export interface LiveStudentState {
  sessionId: number
  quizTitle: string
  phase: LivePhase
  index: number
  total: number
  question?: LiveQuestion
  deadline?: number
  myAnswer?: { optionId?: number; value?: string; correct?: boolean }
  correctOptionId?: number
  correctValue?: string
}

export interface LiveReport {
  sessionId: number
  quizTitle: string
  className: string
  total: number
  questions: { itemId: number; statement: string; answered: number; correct: number }[]
  students: { studentId: number; name: string; answered: number; correct: number }[]
}

export async function startLive(input: { quizId: number; classId: number; timerSeconds: number | null }): Promise<{ sessionId: number; code: string }> {
  const response = await postJson('/admin/live', input)
  return response.json()
}

export async function getLiveTeacherState(id: number): Promise<LiveTeacherState> {
  const response = await apiFetch(`/admin/live/${id}/state`)
  return response.json()
}

/** "next" | "reveal" | "reopen": the projector's buttons. */
export async function liveAction(id: number, action: 'next' | 'reveal' | 'reopen'): Promise<LiveTeacherState> {
  const response = await postJson(`/admin/live/${id}/${action}`, {})
  return response.json()
}

export async function endLive(id: number): Promise<LiveReport> {
  const response = await postJson(`/admin/live/${id}/end`, {})
  return response.json()
}

export async function getLiveReport(id: number): Promise<LiveReport> {
  const response = await apiFetch(`/admin/live/${id}/report`)
  return response.json()
}

export async function joinLive(code: string): Promise<{ sessionId: number }> {
  const response = await postJson('/live/join', { code })
  return response.json()
}

export async function getLiveStudentState(id: number): Promise<LiveStudentState> {
  const response = await apiFetch(`/live/${id}/state`)
  return response.json()
}

export async function answerLive(id: number, answer: { itemId: number; optionId?: number; value?: string }): Promise<{ accepted: boolean }> {
  const response = await postJson(`/live/${id}/answer`, answer)
  return response.json()
}

/** The event stream (SSE) of a session: the projector's or a phone's. */
export function liveEventsUrl(id: number, teacher: boolean): string {
  return teacher ? `/api/admin/live/${id}/events` : `/api/live/${id}/events`
}

// ---------------------------------------------------------------- 7.5 schools, co-teachers, sharing, principal

export type ClassPermission = 'FULL' | 'GRADE'

export interface School { id: number; name: string; city: string | null; teachers: number; principals: number; classes: number }
export interface SchoolMember { id: number; name: string; email: string; role: Role }
export interface ClassTeacher { teacherId: number; name: string; email: string; permission: ClassPermission; owner: boolean }
export interface SchoolQuiz { id: number; title: string; description: string | null; author: string; questions: number }
export interface PrincipalClass {
  id: number
  name: string
  students: number
  teachers: string[]
  average: number | null
  activeLast7Days: number
  papersLast30Days: number
  simulations: number
}
export interface PrincipalClassDetail {
  id: number
  name: string
  students: number
  teachers: string[]
  average: number | null
  activeLast7Days: number
  simulations: number
  tests: { quizId: number; title: string; papers: number; average: number | null }[]
}

export async function listSchools(): Promise<School[]> {
  const response = await apiFetch('/admin/schools')
  return response.json()
}

export async function createSchool(input: { name: string; city: string }): Promise<School> {
  const response = await postJson('/admin/schools', input)
  return response.json()
}

export async function listSchoolMembers(schoolId: number): Promise<SchoolMember[]> {
  const response = await apiFetch(`/admin/schools/${schoolId}/members`)
  return response.json()
}

export async function setSchoolMember(schoolId: number, input: { email: string; role: 'TEACHER' | 'PRINCIPAL' }): Promise<void> {
  await putJson(`/admin/schools/${schoolId}/members`, input)
}

export async function removeSchoolMember(schoolId: number, userId: number): Promise<void> {
  await apiFetch(`/admin/schools/${schoolId}/members/${userId}`, { method: 'DELETE' })
}

export async function listClassTeachers(classId: number): Promise<ClassTeacher[]> {
  const response = await apiFetch(`/admin/classes/${classId}/teachers`)
  return response.json()
}

export async function addClassTeacher(classId: number, input: { email: string; permission: ClassPermission }): Promise<ClassTeacher> {
  const response = await postJson(`/admin/classes/${classId}/teachers`, input)
  return response.json()
}

export async function removeClassTeacher(classId: number, teacherId: number): Promise<void> {
  await apiFetch(`/admin/classes/${classId}/teachers/${teacherId}`, { method: 'DELETE' })
}

export async function setQuizSharing(quizId: number, shared: boolean): Promise<void> {
  await putJson(`/admin/quizzes/${quizId}/sharing`, { shared })
}

export async function listSchoolQuizzes(): Promise<SchoolQuiz[]> {
  const response = await apiFetch('/admin/quizzes/school')
  return response.json()
}

export async function listSharedQuizIds(): Promise<number[]> {
  const response = await apiFetch('/admin/quizzes/shared-ids')
  return response.json()
}

export async function listPrincipalClasses(): Promise<PrincipalClass[]> {
  const response = await apiFetch('/principal/classes')
  return response.json()
}

export async function getPrincipalClass(classId: number): Promise<PrincipalClassDetail> {
  const response = await apiFetch(`/principal/classes/${classId}`)
  return response.json()
}
