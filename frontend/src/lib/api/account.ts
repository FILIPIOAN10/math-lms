import { apiFetch, del, postJson, putJson, type Role, type User } from './client'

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
