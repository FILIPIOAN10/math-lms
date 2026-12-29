import { apiFetch, del, postJson, putJson } from './client'

// ---------- The agreement a student's account needs (V127), and the privacy page ----------

/**
 * NOT_ASKED: the student has not said yet if they are 16; WAITING: a parent was asked; TO_CONFIRM: the answer was yes, but
 * a teacher confirms first who gave it; WITHDRAWN: the student took back the agreement a parent gave, so a parent answers
 * again. Only GIVEN opens the account.
 */
export type ConsentState = 'NOT_ASKED' | 'WAITING' | 'TO_CONFIRM' | 'GIVEN' | 'REFUSED' | 'WITHDRAWN'

export type ConsentAnsweredBy = 'STUDENT' | 'PARENT_EMAIL' | 'PARENT_ACCOUNT' | 'PAPER'

/** Who answers for the data here (empty until the owner fills it in) and which AI functions this installation has on. */
export interface PrivacyInfo {
  operator: string
  contact: string
  version: string
  /** „Nu înțeleg…”: a pupil's typed question goes to the AI provider. */
  aiQuestions: boolean
  /** The grade proposals: photos of a pupil's work go to the AI provider. */
  aiPhotos: boolean
}

export async function getPrivacyInfo(): Promise<PrivacyInfo> {
  const response = await apiFetch('/public/privacy')
  return response.json()
}

/** The signed-in student's own agreement. */
export interface MyConsent {
  state: ConsentState
  /** The parent account linked to the student: the request goes there. Null: the student writes an address. */
  linkedParent: string | null
  parentEmail: string | null
  sentAt: string | null
  answeredBy: ConsentAnsweredBy | null
  answeredAt: string | null
  /** The separate agreement for the AI functions. */
  ai: boolean
}

export async function getMyConsent(): Promise<MyConsent> {
  const response = await apiFetch('/consent')
  return response.json()
}

/** "I am 16 or older and I agree", which a teacher then confirms: 409 once a parent was asked or answered. */
export async function agreeForMyself(ai: boolean): Promise<void> {
  await postJson('/consent/own', { ai })
}

/** Sends the request to the linked parent, or to this address; null sends it again to the last one. */
export async function askMyParent(parentEmail: string | null): Promise<void> {
  await postJson('/consent/parent-request', { parentEmail })
}

export async function changeMyAiConsent(ai: boolean): Promise<void> {
  await putJson('/consent/ai', { ai })
}

/** Takes the agreement back, the student's own or a parent's: the account stops at once. */
export async function withdrawMyConsent(): Promise<void> {
  await del('/consent')
}

/** What a parent answers. `erase`: they refuse and want the child's data deleted. */
export interface ParentAnswer {
  agree: boolean
  /** "I am the parent or legal guardian, and the child is under 16". */
  guardian: boolean
  ai: boolean
  erase: boolean
}

/** The parent's page from the email: whose account it is and where the answer stands. */
export interface ParentRequest {
  studentName: string
  classes: string[]
  state: ConsentState
  answeredBy: ConsentAnsweredBy | null
  answeredAt: string | null
  ai: boolean
}

/** A link that is no longer good answers 410, with the reason. */
export async function viewParentRequest(code: string): Promise<ParentRequest> {
  const response = await postJson('/public/consent/view', { code })
  return response.json()
}

export async function answerParentRequest(code: string, parentName: string, answer: ParentAnswer): Promise<ParentRequest> {
  const response = await postJson('/public/consent/answer', { code, parentName, ...answer })
  return response.json()
}

/** One child of the signed-in parent; an empty list when this installation does not ask for the agreement. */
export interface ChildConsent {
  studentId: number
  studentName: string
  state: ConsentState
  answeredBy: ConsentAnsweredBy | null
  answeredAt: string | null
  ai: boolean
}

export async function listChildConsents(): Promise<ChildConsent[]> {
  const response = await apiFetch('/parent/consents')
  return response.json()
}

export async function answerForChild(studentId: number, answer: ParentAnswer): Promise<void> {
  await postJson(`/parent/children/${studentId}/consent`, answer)
}

/** One student on the teacher's list; an empty list when this installation does not ask for the agreement. */
export interface StudentConsent {
  studentId: number
  state: ConsentState
  parentEmail: string | null
  sentAt: string | null
  answeredBy: ConsentAnsweredBy | null
  answeredAt: string | null
  parentName: string | null
  ai: boolean
  /** The parent refused and asked for the child's data to be deleted. */
  erasureRequested: boolean
}

export async function listStudentConsents(): Promise<StudentConsent[]> {
  const response = await apiFetch('/admin/consents')
  return response.json()
}

/** The teacher knows who gave these answers. `answeredAt` says which one was on the screen: 409 if another came since. */
export async function confirmConsents(answers: { studentId: number; answeredAt: string }[]): Promise<void> {
  await postJson('/admin/consents/confirm', { answers })
}

/** Agreements the teacher holds on paper: all of these students or none. */
export async function recordPaperConsents(studentIds: number[], ai: boolean): Promise<void> {
  await postJson('/admin/consents/paper', { studentIds, ai })
}

/** Sends the request to the linked parent, or to this address (null: the last one). */
export async function askParentOf(studentId: number, parentEmail: string | null): Promise<void> {
  await postJson(`/admin/consents/${studentId}/request`, { parentEmail })
}

/** The parent told the teacher they no longer agree. */
export async function withdrawConsentOf(studentId: number): Promise<void> {
  await postJson(`/admin/consents/${studentId}/withdraw`, {})
}

/** The student is asked again from the start. */
export async function askStudentAgain(studentId: number): Promise<void> {
  await postJson(`/admin/consents/${studentId}/ask-again`, {})
}
