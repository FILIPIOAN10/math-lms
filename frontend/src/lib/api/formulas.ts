import { apiFetch, postJson, putJson } from './client'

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
