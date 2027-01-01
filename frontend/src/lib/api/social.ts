import { ApiError, apiFetch, del, postJson, putJson, type Role, send } from './client'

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
  | 'SIMULATION_BANK_SHORT'
  | 'REPORT_READY'
  | 'CONSENT'
  | 'STUDY_REMINDER'
  | 'FEEDBACK_REPLY'
  | 'FEEDBACK_NEW'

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
  /** „Amintește-mi să exersez la”: "18:30" (Bucharest), null = never. */
  studyReminderAt: string | null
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

/** Teachers only: the whole conversation, for both sides. */
export async function deleteConversation(id: number): Promise<void> {
  await apiFetch(`/messages/conversations/${id}`, { method: 'DELETE' })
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

/** One thing the parent can do at home (`ParentTips`). */
export interface HomeTip {
  title: string
  text: string
}

export async function getChildTips(childId: number): Promise<HomeTip[]> {
  const response = await apiFetch(`/parent/children/${childId}/tips`)
  return response.json()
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

/** „Anul tău în cifre": the school year so far; `best` / `grown` null = no chapter to name yet. */
export interface YearSummary {
  studentName: string
  /** 2026 = the school year 2026–2027. */
  startYear: number
  questions: number
  minutes: number
  tests: number
  badges: number
  mistakesLearned: number
  best: { title: string; percent: number } | null
  grown: { title: string; from: number; to: number } | null
}

export async function getMyYear(): Promise<YearSummary> {
  const response = await apiFetch('/student/year')
  return response.json()
}

export async function getChildYear(childId: number): Promise<YearSummary> {
  const response = await apiFetch(`/parent/children/${childId}/year`)
  return response.json()
}

/** „Săptămâna trecută” of a teacher's classes; the students of `noHomework` had homework due and handed in none. */
export interface TeacherDigest {
  weekStart: string
  weekEnd: string
  classes: {
    classId: number
    className: string
    /** Papers that waited for a grade when the week ended. */
    toGrade: number
    noHomework: { studentId: number; fullName: string }[]
    /** The class's lowest chapter; null = too few answers. */
    weakest: { title: string; percent: number } | null
  }[]
}

/** Null before Monday's summary. */
export async function getTeacherDigest(): Promise<TeacherDigest | null> {
  const response = await apiFetch('/admin/digest/latest')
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
  type: 'ASSIGNMENT_OPEN' | 'ASSIGNMENT_DUE' | 'ASSIGNMENT_DONE' | 'ANNOUNCEMENT' | 'EN_EXAM' | 'STUDY_PLAN' | string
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
