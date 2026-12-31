import { apiFetch, postJson, type Role } from './client'

// ---------------------------------------------------------------- „Spune-ne ce nu merge” (V131)

export type FeedbackStatus = 'NEW' | 'RESOLVED'

export interface Feedback {
  id: number
  createdAt: string
  /** null = the account no longer exists. */
  author: string | null
  role: Role | null
  page: string | null
  message: string
  userAgent: string | null
  status: FeedbackStatus
  /** The admin's answer (V134); null = none yet. */
  reply: string | null
  repliedAt: string | null
}

/** A message of the signed-in person, with the answer to it. */
export type MyFeedback = Pick<Feedback, 'id' | 'createdAt' | 'message' | 'status' | 'reply' | 'repliedAt'>

/** Tells the admin what does not work; `page` is where the person was. */
export async function sendFeedback(message: string, page: string): Promise<void> {
  await postJson('/feedback', { message, page })
}

/** Admin: the messages, newest first; no status = all. */
export async function listFeedback(status?: FeedbackStatus): Promise<Feedback[]> {
  const response = await apiFetch(`/admin/feedback${status ? `?status=${status}` : ''}`)
  return response.json()
}

/** Admin: answers the person who wrote, which also solves the message; a second answer replaces the first. */
export async function replyToFeedback(id: number, reply: string): Promise<Feedback> {
  const response = await postJson(`/admin/feedback/${id}/reply`, { reply })
  return response.json()
}

/** The signed-in person's own messages, newest first. */
export async function listMyFeedback(): Promise<MyFeedback[]> {
  const response = await apiFetch('/feedback/mine')
  return response.json()
}

export async function markFeedback(id: number, status: FeedbackStatus): Promise<Feedback> {
  const response = await apiFetch(`/admin/feedback/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  })
  return response.json()
}
