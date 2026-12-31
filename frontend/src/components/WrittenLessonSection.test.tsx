import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WrittenLessonSection } from '@/components/WrittenLessonSection'
import type { WrittenLesson } from '@/lib/api'

const api = vi.hoisted(() => ({
  getWrittenLesson: vi.fn(),
  getGlossary: vi.fn(),
  editWrittenLesson: vi.fn(),
  approveWrittenLesson: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const review = (over: Partial<WrittenLesson> = {}): WrittenLesson => ({
  exists: true,
  markdown: '## Ideea pe scurt\n\nAdunăm numere.',
  status: 'draft',
  editedByTeacher: false,
  redCount: 0,
  yellowCount: 1,
  model: 'gemini-x',
  approvedAt: null,
  updatedAt: '2026-11-24T10:00:00Z',
  claims: [
    { id: 'idea.1', where: 'Ideea pe scurt', text: 'Adunăm numere.', colour: 'green', reasons: [], sourceIds: ['EN-1'] },
    { id: 'formula.1', where: 'Formule și proprietăți', text: 'Comutativitatea.', colour: 'yellow',
      reasons: ['fără sursă (scris de model)'], sourceIds: [] },
  ],
  sources: [{ id: 'EN-1', kind: 'EN', label: 'Culegere EN, pagina 3', text: 'Adunarea numerelor.' }],
  ...over,
})

describe('WrittenLessonSection', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.getGlossary.mockResolvedValue([])
  })

  it('explains a term of the dictionary where it first appears', async () => {
    api.getGlossary.mockResolvedValue([{ id: 4, term: 'ipotenuză', definition: 'Latura opusă unghiului drept.', chapterId: null, chapterCode: null }])
    api.getWrittenLesson.mockResolvedValue({ exists: true, markdown: '## Despre ipotenuză\n\nCea mai lungă latură e **ipotenuza**. O ipotenuză se află cu Pitagora; altă ipotenuză nu e.' })
    renderWithQuery(<WrittenLessonSection chapterId={1} teacher={false} />)

    const term = await screen.findByRole('button', { name: 'ipotenuză' })
    expect(screen.queryByText('Latura opusă unghiului drept.')).not.toBeInTheDocument()
    fireEvent.click(term)
    expect(await screen.findByText('Latura opusă unghiului drept.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Despre ipotenuză' })).toBeInTheDocument()
  })

  it('shows at once the lesson already read when coming back to the chapter, without asking again', async () => {
    api.getWrittenLesson.mockResolvedValue({ exists: true, markdown: '## Ideea pe scurt\n\nAdunăm numere.' })
    const first = renderWithQuery(<WrittenLessonSection chapterId={1} teacher={false} />)
    expect(await screen.findByText('Adunăm numere.')).toBeInTheDocument()
    first.unmount()

    renderWithQuery(<WrittenLessonSection chapterId={1} teacher={false} />, { client: first.client })
    expect(screen.getByText('Adunăm numere.')).toBeInTheDocument()
    expect(api.getWrittenLesson).toHaveBeenCalledTimes(1)
  })

  it('shows a student the approved lesson and nothing when there is none', async () => {
    api.getWrittenLesson.mockResolvedValue({ exists: true, markdown: '## Ideea pe scurt\n\nAdunăm numere.' })
    const { unmount } = renderWithQuery(<WrittenLessonSection chapterId={1} teacher={false} />)

    expect(await screen.findByText('Adunăm numere.')).toBeInTheDocument()
    expect(screen.queryByText(/Ciornă|Aprob/)).not.toBeInTheDocument()
    unmount()

    api.getWrittenLesson.mockResolvedValue({ exists: false })
    renderWithQuery(<WrittenLessonSection chapterId={1} teacher={false} />)
    await waitFor(() => expect(api.getWrittenLesson).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('heading', { name: 'Lecția' })).not.toBeInTheDocument()
  })

  it('lets the teacher review each claim with its sources and approve once the yellow ones are read', async () => {
    api.getWrittenLesson.mockResolvedValue(review())
    api.approveWrittenLesson.mockResolvedValue(undefined)
    renderWithQuery(<WrittenLessonSection chapterId={1} teacher />)

    expect(await screen.findByText('Ciornă: 0 roșii, 1 de citit. Elevii n-o văd.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Revizuiește afirmațiile' }))
    const green = screen.getByTestId('claim-idea.1')
    expect(green).toHaveAttribute('data-colour', 'green')
    fireEvent.click(within(green).getByRole('button', { name: 'EN-1 · Culegere EN, pagina 3' }))
    expect(within(green).getByText('Adunarea numerelor.')).toBeInTheDocument()
    expect(within(screen.getByTestId('claim-formula.1')).getByText('fără sursă (scris de model)')).toBeInTheDocument()

    const approve = screen.getByRole('button', { name: 'Aprobă lecția' })
    expect(approve).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Am citit afirmațiile galbene' }))
    api.getWrittenLesson.mockResolvedValue(review({ status: 'approved', approvedAt: '2026-11-24T11:00:00Z' }))
    fireEvent.click(approve)

    // the version read goes with the approval, so a text regenerated meanwhile is refused (409)
    await waitFor(() => expect(api.approveWrittenLesson).toHaveBeenCalledWith(1, true, '2026-11-24T10:00:00Z'))
    expect(await screen.findByText(/Aprobată\. Elevii o văd după ce arăți capitolul/)).toBeInTheDocument()
  })

  it('keeps a lesson with a red claim from being approved until the teacher corrects the text', async () => {
    api.getWrittenLesson.mockResolvedValue(review({ status: 'flagged', redCount: 1, yellowCount: 0 }))
    api.editWrittenLesson.mockResolvedValue(undefined)
    renderWithQuery(<WrittenLessonSection chapterId={1} teacher />)

    expect(await screen.findByText(/1 roșie/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aprobă lecția' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Corectează textul' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Textul lecției' }), { target: { value: 'Corectat.' } })
    api.getWrittenLesson.mockResolvedValue(review({ status: 'flagged', redCount: 1, yellowCount: 0,
      editedByTeacher: true, markdown: 'Corectat.' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvează' }))

    await waitFor(() => expect(api.editWrittenLesson).toHaveBeenCalledWith(1, 'Corectat.'))
    expect(await screen.findByText(/Textul e corectat de tine/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aprobă lecția' })).toBeEnabled()
  })

  it('in the editor, „Adaugă o formulă” puts a formula block at the cursor and the count says what students can save', async () => {
    api.getWrittenLesson.mockResolvedValue(review({
      markdown: '## Formule și proprietăți\n\n- **Pitagora:** $a^2+b^2=c^2$\n\nSfârșit.' }))
    renderWithQuery(<WrittenLessonSection chapterId={1} teacher />)

    fireEvent.click(await screen.findByRole('button', { name: 'Corectează textul' }))
    expect(screen.getByText(/Elevii pot salva 1 formulă/)).toBeInTheDocument()
    const box = screen.getByRole('textbox', { name: 'Textul lecției' }) as HTMLTextAreaElement
    const end = box.value.length - 'Sfârșit.'.length
    box.setSelectionRange(end, end)
    fireEvent.select(box)
    fireEvent.click(screen.getByRole('button', { name: 'Adaugă o formulă' }))

    expect(box.value).toContain(':::formula id=formula-noua name="Formulă nouă"\n$ $\n:::\nSfârșit.')
    expect(screen.getByText(/Elevii pot salva 2 formule/)).toBeInTheDocument()
  })

  it('without a place chosen in the text, the formula block goes at the end of the formulas section', async () => {
    api.getWrittenLesson.mockResolvedValue(review({
      markdown: '## Ideea pe scurt\n\nText.\n\n## Formule și proprietăți\n\n- $a = b$\n\n## Greșeli frecvente\n\n- Una.' }))
    renderWithQuery(<WrittenLessonSection chapterId={1} teacher />)

    fireEvent.click(await screen.findByRole('button', { name: 'Corectează textul' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adaugă o formulă' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adaugă o formulă' }))

    expect((screen.getByRole('textbox', { name: 'Textul lecției' }) as HTMLTextAreaElement).value).toBe(
      '## Ideea pe scurt\n\nText.\n\n## Formule și proprietăți\n\n- $a = b$\n\n'
      + ':::formula id=formula-noua name="Formulă nouă"\n$ $\n:::\n'
      + ':::formula id=formula-noua-2 name="Formulă nouă"\n$ $\n:::\n'
      + '## Greșeli frecvente\n\n- Una.')
  })
})
