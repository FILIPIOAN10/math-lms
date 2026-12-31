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
}

/** Tells the admin what does not work; `page` is where the person was. */
export async function sendFeedback(message: string, page: string): Promise<void> {
  await postJson('/feedback', { message, page })
}

/** Admin: the messages, newest first; no status = all. */
export async function listFeedback(status?: FeedbackStatus): Promise<Feedback[]> {
  const response = await apiFetch(`/admin/feedback${status ? `?status=${status}` : ''}`)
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
