import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PaperSheetForm } from '@/components/PaperSheetForm'
import { PrintTestDialog } from '@/components/PrintTestDialog'
import { paperUrl, printPageUrl, sectionHeadings } from '@/lib/paperPrint'
import { PrintTestPage } from '@/pages/PrintTestPage'
import { PaperUploadPage } from '@/pages/PaperUploadPage'
import { ApiError } from '@/lib/api'
import type { PaperAttempt, PrintVariant } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getPaperPrint: vi.fn(),
  getPrintVariant: vi.fn(),
  openPaperAttempt: vi.fn(),
  submitQuizAttempt: vi.fn(),
  deleteQuizPhoto: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async (url: string) => `data:image/png;qr=${url}`) } }))

const variant = (letter: string, over: Partial<PrintVariant> = {}): PrintVariant => ({
  printId: 9, quizId: 3, quizTitle: 'Teză', className: '8A', letter, variants: 2, token: 'tok', maxScore: 15,
  items: [
    { id: 1, number: 1, type: 'SINGLE_CHOICE', section: 'SUBIECTUL I', statement: 'Cât face $1+1$?', points: 5, image: null,
      options: [{ letter: 'a', text: '3', correct: false }, { letter: 'b', text: '2', correct: true }], parts: [],
      correctLetter: 'b', answer: null, solution: null },
    { id: 2, number: 2, type: 'OPEN', section: 'SUBIECTUL III', statement: 'Rezolvă.', points: 10, image: null,
      options: [], parts: [{ label: 'a)', statement: 'Aria.', points: 5, solution: '9' }], correctLetter: null, answer: null, solution: 'x = 2' },
  ],
  ...over,
})

describe('7.3 Tipărire test', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(window, 'print').mockImplementation(() => {})
  })

  it('the print page and QR URLs carry the options and the variant', () => {
    expect(printPageUrl(9, { space: 'l', qr: false, school: ' Școala 5 ', date: '2026-12-04', barem: true }))
      .toBe('/admin/tipar/9?spatiu=l&qr=0&scoala=%C8%98coala+5&data=2026-12-04&barem=1')
    expect(paperUrl('https://x.ro', 'tok', 'B')).toBe('https://x.ro/p/tok/B')
    expect(sectionHeadings([{ section: 'I' }, { section: 'I' }, { section: 'II' }, { section: null }])).toEqual(['I', null, 'II', null])
  })

  it('prints every variant on its own page, with answer space and a QR per variant', async () => {
    api.getPaperPrint.mockResolvedValue({ letters: ['A', 'B'] })
    api.getPrintVariant.mockImplementation(async (_id: number, letter: string) => variant(letter))
    render(
      <MemoryRouter initialEntries={['/admin/tipar/9?spatiu=s&qr=1']}>
        <Routes><Route path="/admin/tipar/:printId" element={<PrintTestPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByTestId('variant-B')).toBeInTheDocument()
    expect(screen.getByTestId('variant-A')).toBeInTheDocument()
    expect(screen.getAllByTestId('answer-space')[0]).toHaveAttribute('style', expect.stringContaining('height: 40mm'))
    expect(screen.getByAltText('Cod QR pentru varianta B')).toHaveAttribute('src', expect.stringContaining('/p/tok/B'))
    expect(screen.getAllByText(/Nume și prenume/)).toHaveLength(2)
    await waitFor(() => expect(window.print).toHaveBeenCalled())
  })

  it('the barem names each variant’s right letter and has no QR', async () => {
    api.getPaperPrint.mockResolvedValue({ letters: ['A'] })
    api.getPrintVariant.mockResolvedValue(variant('A', { variants: 1 }))
    render(
      <MemoryRouter initialEntries={['/admin/tipar/9?barem=1']}>
        <Routes><Route path="/admin/tipar/:printId" element={<PrintTestPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByTestId('barem-letter')).toHaveTextContent('Varianta corectă: b)')
    expect(screen.queryByAltText(/Cod QR/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Nume și prenume/)).not.toBeInTheDocument()
  })

  it('the dialog asks for a class, then creates the printing', async () => {
    const create = vi.fn().mockResolvedValue({ printId: 9, token: 'tok', variants: 4, letters: ['A', 'B', 'C', 'D'] })
    render(
      <MemoryRouter>
        <PrintTestDialog open onClose={() => {}} quiz={{ id: 3, title: 'Teză', schoolClassId: null }}
          classes={[{ id: 5, name: '8A' }, { id: 6, name: '8B' }] as never} createPaperPrint={create} />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Pregătește foile' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Alege clasa')
    await userEvent.selectOptions(screen.getByLabelText('Clasa'), '6')
    await userEvent.click(screen.getByLabelText('4 (A–D)'))
    await userEvent.click(screen.getByRole('button', { name: 'Pregătește foile' }))
    expect(create).toHaveBeenCalledWith(3, 6, 4)
    expect(await screen.findByTestId('print-ready')).toHaveTextContent('Variantele A, B, C, D')
    expect(screen.getByRole('link', { name: 'Scanez lucrările clasei' })).toHaveAttribute('href', '/admin/tipar/9/scanare')
  })

  it('a sheet: pages are uploaded, letters ticked, then handed in', async () => {
    const paper: PaperAttempt = {
      attemptId: 4, quizId: 3, quizTitle: 'Teză', letter: 'B', status: 'IN_PROGRESS', uploadUntil: null, photoItemId: 2,
      photoIds: [], studentName: 'Ana',
      choices: [{ itemId: 1, number: 1, statement: 'x', selectedOptionId: null, options: [{ id: 11, letter: 'a', text: '3' }, { id: 12, letter: 'b', text: '2' }] }],
    }
    const upload = vi.fn().mockResolvedValue({ photoIds: [70], feedback: null })
    const choose = vi.fn().mockResolvedValue(null)
    const submit = vi.fn().mockResolvedValue({})
    const done = vi.fn()
    render(<PaperSheetForm paper={paper} uploadPage={upload} choose={choose} submit={submit} photoUrl={(id) => `/p/${id}`} onSubmitted={done} />)
    expect(screen.getByRole('button', { name: 'Trimite lucrarea' })).toBeDisabled()
    await userEvent.upload(screen.getByTestId('paper-photo-input'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('O pagină încărcată.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'b' }))
    expect(choose).toHaveBeenCalledWith(1, 12)
    expect(screen.getByRole('radio', { name: 'b' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite lucrarea' }))
    expect(submit).toHaveBeenCalled()
    expect(done).toHaveBeenCalled()
  })

  it('a sheet cannot be handed in while a letter is still saving; a failed save goes back to the old letter', async () => {
    const paper: PaperAttempt = {
      attemptId: 4, quizId: 3, quizTitle: 'Teză', letter: 'B', status: 'IN_PROGRESS', uploadUntil: null, photoItemId: null,
      photoIds: [], studentName: 'Ana',
      choices: [{ itemId: 1, number: 1, statement: 'x', selectedOptionId: 11, options: [{ id: 11, letter: 'a', text: '3' }, { id: 12, letter: 'b', text: '2' }] }],
    }
    let fail: (e: Error) => void = () => {}
    const choose = vi.fn(() => new Promise((_, reject) => { fail = reject }))
    const submit = vi.fn().mockResolvedValue({})
    render(<PaperSheetForm paper={paper} uploadPage={vi.fn()} choose={choose} submit={submit} photoUrl={(id) => `/p/${id}`} onSubmitted={vi.fn()} />)
    await userEvent.click(screen.getByRole('radio', { name: 'b' }))
    expect(screen.getByRole('button', { name: 'Se salvează…' })).toBeDisabled()
    fail(new Error('Rețea căzută'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Rețea căzută')
    expect(screen.getByRole('radio', { name: 'a' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'Trimite lucrarea' })).toBeEnabled()
    expect(submit).not.toHaveBeenCalled()
  })

  const sheet = (over: Partial<PaperAttempt> = {}): PaperAttempt => ({
    attemptId: 4, quizId: 3, quizTitle: 'Teză', letter: 'B', status: 'IN_PROGRESS', uploadUntil: '2027-01-03T11:30:00Z',
    photoItemId: 2, photoIds: [70, 71], studentName: 'Ana',
    choices: [1, 2].map((n) => ({ itemId: n, number: n, statement: 'x', selectedOptionId: n === 1 ? 11 : null,
      options: [{ id: n * 10 + 1, letter: 'a', text: '3' }, { id: n * 10 + 2, letter: 'b', text: '2' }] })),
    ...over,
  })

  it('a sheet with letters left out asks before it goes, naming them', async () => {
    const submit = vi.fn().mockResolvedValue({})
    render(<PaperSheetForm paper={sheet()} uploadPage={vi.fn()} choose={vi.fn()} submit={submit} photoUrl={(id) => `/p/${id}`} onSubmitted={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Trimite lucrarea' }))
    expect(await screen.findByTestId('paper-missing')).toHaveTextContent('1 grilă fără literă: 2.')
    await userEvent.click(screen.getByRole('button', { name: 'Înapoi la foaie' }))
    expect(submit).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Trimite lucrarea' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Trimite oricum' }))
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1))
  })

  it('a letter that was not saved says so beside its own question', async () => {
    render(<PaperSheetForm paper={sheet()} uploadPage={vi.fn()} choose={vi.fn().mockRejectedValue(new Error('Rețea căzută'))}
                           submit={vi.fn()} photoUrl={(id) => `/p/${id}`} onSubmitted={vi.fn()} />)
    const second = screen.getAllByTestId('paper-choice')[1]
    await userEvent.click(within(second).getByRole('radio', { name: 'b' }))
    expect(await within(second).findByRole('alert')).toHaveTextContent('Litera nu s-a salvat. Rețea căzută')
  })

  it('on the QR page the student takes a wrong page out, sees until when it can go, and where to look after', async () => {
    api.openPaperAttempt.mockResolvedValue(sheet({ choices: [] }))
    api.deleteQuizPhoto.mockResolvedValue({ photoIds: [71], feedback: null })
    api.submitQuizAttempt.mockResolvedValue({ attemptId: 4, status: 'SUBMITTED' })
    render(<MemoryRouter initialEntries={['/p/tok/b']}><Routes><Route path="/p/:token/:letter" element={<PaperUploadPage />} /></Routes></MemoryRouter>)
    expect(await screen.findByText(/Poți trimite lucrarea până la/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Șterge pagina 1' }))
    await userEvent.click(await screen.findByTestId('confirm-yes'))
    expect(await screen.findByText('O pagină încărcată.')).toBeInTheDocument()
    expect(api.deleteQuizPhoto).toHaveBeenCalledWith(4, 2, 70)

    await userEvent.click(screen.getByRole('button', { name: 'Trimite lucrarea' }))
    expect(await screen.findByTestId('paper-done')).toHaveTextContent('Profesorul o corectează.')
    expect(screen.getByRole('link', { name: 'Vezi ce ai trimis' })).toHaveAttribute('href', '/quizzes/attempts/4/result')
  })

  it('the QR page says „wrong code” only when the server does not know it; other failures can be retried', async () => {
    const at = () => render(
      <MemoryRouter initialEntries={['/p/tok/b']}><Routes><Route path="/p/:token/:letter" element={<PaperUploadPage />} /></Routes></MemoryRouter>)
    api.openPaperAttempt.mockRejectedValueOnce(new ApiError(404, ''))
    const first = at()
    expect(await screen.findByRole('alert')).toHaveTextContent('Codul nu se potrivește')
    expect(screen.getByRole('link', { name: 'Testele mele' })).toHaveAttribute('href', '/quizzes')
    first.unmount()

    // refused for a reason of its own: trying again changes nothing
    api.openPaperAttempt.mockRejectedValueOnce(new ApiError(400, 'La acest test e deja o lucrare începută.'))
    const second = at()
    expect(await screen.findByRole('alert')).toHaveTextContent('La acest test e deja o lucrare începută.')
    expect(screen.queryByRole('button', { name: 'Reîncearcă' })).not.toBeInTheDocument()
    second.unmount()

    api.openPaperAttempt.mockRejectedValueOnce(new ApiError(500, ''))
    at()
    expect(await screen.findByTestId('error-state')).toBeInTheDocument()
    expect(screen.queryByText(/Codul nu se potrivește/)).not.toBeInTheDocument()
  })
})
