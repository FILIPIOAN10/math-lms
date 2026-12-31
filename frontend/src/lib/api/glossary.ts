import { apiFetch, del, postJson, putJson } from './client'

// --- „Dicționar”: the terms of the lessons, each with what it means ---

export interface GlossaryTerm {
  id: number
  term: string
  definition: string
  /** The EN chapter that teaches it; null = none. */
  chapterId: number | null
  chapterCode: string | null
}

export interface GlossaryTermInput {
  term: string
  definition: string
  chapterId: number | null
}

export async function getGlossary(): Promise<GlossaryTerm[]> {
  const response = await apiFetch('/glossary')
  return response.json()
}

/** A term that is already there is refused (409). */
export async function addGlossaryTerm(input: GlossaryTermInput): Promise<void> {
  await postJson('/admin/glossary', input)
}

export async function updateGlossaryTerm(id: number, input: GlossaryTermInput): Promise<void> {
  await putJson(`/admin/glossary/${id}`, input)
}

export async function deleteGlossaryTerm(id: number): Promise<void> {
  await del(`/admin/glossary/${id}`)
}
