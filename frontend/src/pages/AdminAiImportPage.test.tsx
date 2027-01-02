import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminAiImportPage } from '@/pages/AdminAiImportPage'
import { ApiError, type AiImport } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getAiImportSettings: vi.fn(),
  listAiImports: vi.fn(),
  listClasses: vi.fn(),
  listChapterOptions: vi.fn(),
  createAiImport: vi.fn(),
  getAiImport: vi.fn(),
  retryAiImport: vi.fn(),
  discardAiImport: vi.fn(),
  createQuizFromAiImport: vi.fn(),
  publishAndAssign: vi.fn(),
  getAiGradingSettings: vi.fn(),
  createQuestionBaremRead: vi.fn(),
  getQuestionBaremRead: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
const shrink = vi.hoisted(() => ({ calls: [] as unknown[][] }))
vi.mock('@/lib/image', () => ({
  UPLOAD_SIDE: 1800,
  shrinkImage: (...args: unknown[]) => {
    shrink.calls.push(args.slice(1))
    return Promise.resolve(args[0] as File)
  },
  cropImage: (file: File) => Promise.resolve(file),
}))
// pdf.js does not run in jsdom: a test sets the pages a PDF renders to; null = the browser cannot render it.
// slowAbove: drawing larger than this many pixels runs out of time.
const pdfPages = vi.hoisted(() => ({ images: null as File[] | null, calls: [] as unknown[][], slowAbove: Infinity }))
vi.mock('@/lib/pdfPages', () => {
  class PdfProcessingError extends Error { override name = 'PdfProcessingError' }
  class PdfTimeoutError extends PdfProcessingError {}
  return {
    PdfTimeoutError,
    pdfPageImages: async function* (file: File, side: number, quality: number) {
      pdfPages.calls.push([side, quality])
      if (pdfPages.images === null) throw new Error(`cannot render ${file.name}`)
      if (side > pdfPages.slowAbove) throw new PdfTimeoutError('Procesarea PDF-ului a depășit 30 de secunde.')
      for (const [i, image] of pdfPages.images.entries()) yield { file: image, page: i + 1, total: pdfPages.images.length }
    },
  }
})

const done = (over: Partial<AiImport> = {}): AiImport => ({
  id: 5, status: 'DONE', pageCount: 1, pagesAvailable: true, itemCount: 2, error: null, schoolClassId: 8,
  chapterId: null, quizId: null, createdAt: '2026-10-12T08:00:00Z', finishedAt: '2026-10-12T08:00:20Z',
  items: [
    { page: 1, section: 'SUBIECTUL I', type: 'SINGLE_CHOICE', statement: 'Cât face $2+3$?', options: ['4', '5'],
      points: 5, hasFigure: false, warnings: [] },
    { page: 1, section: 'SUBIECTUL al II-lea', type: 'OPEN', statement: 'În figură, calculează aria.', options: [],
      points: 10, hasFigure: true, warnings: ['Are un desen: adaugă-l ca imagine după ce creezi testul.'] },
  ],
  ...over,
})

function Where() {
  const location = useLocation()
  return (
    <>
      <p data-testid="where">{location.pathname}</p>
      <p data-testid="where-state">{JSON.stringify(location.state ?? null)}</p>
    </>
  )
}

function renderAt(path: string) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/quizzes/ai-import" element={<><AdminAiImportPage /><Where /></>} />
        <Route path="/admin/quizzes/ai-import/:importId" element={<><AdminAiImportPage /><Where /></>} />
        <Route path="/admin/quizzes/:quizId" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('AdminAiImportPage', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.values(api).forEach((fn) => fn.mockReset())
    api.getAiImportSettings.mockResolvedValue({ enabled: true, maxPages: 5, dailyPageLimit: 50, pagesUsedToday: 3 })
    api.listAiImports.mockResolvedValue([])
    api.listClasses.mockResolvedValue([{ id: 8, name: 'Clasa a 8-a', description: null }])
    api.listChapterOptions.mockResolvedValue([])
    api.getAiImport.mockResolvedValue(done())
    api.getAiGradingSettings.mockResolvedValue({ enabled: false, baremMaxPages: 0, baremDailyPageLimit: 0, baremPagesUsedToday: 0 })
    URL.createObjectURL = vi.fn(() => 'blob:barem')
    URL.revokeObjectURL = vi.fn()
  })

  it('says how many pages one reading takes, as the server allows', async () => {
    api.getAiImportSettings.mockResolvedValue({ enabled: true, maxPages: 12, dailyPageLimit: 50, pagesUsedToday: 0 })
    renderAt('/admin/quizzes/ai-import')

    expect(await screen.findByText(/Fotografiază până la 12 pagini/)).toBeInTheDocument()
  })

  it('sends the chosen pages once the teacher confirms they are textbook pages only', async () => {
    const user = userEvent.setup()
    api.createAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null }))
    renderAt('/admin/quizzes/ai-import')

    expect(await screen.findByText('Azi mai poți trimite 47 de pagini (din 50).')).toBeInTheDocument()
    const page = new File(['x'], 'pagina.jpg', { type: 'image/jpeg' })
    await user.upload(screen.getByTestId('ai-gallery'), page)
    await user.selectOptions(screen.getByLabelText('Clasa'), '8')
    const send = screen.getByRole('button', { name: 'Citește 1 pagină' })
    expect(send).toBeDisabled()

    await user.click(screen.getByLabelText(/doar pagini din manual/))
    await user.click(send)

    expect(api.createAiImport).toHaveBeenCalledWith([page], 8, null, null)
    // kept large for the drawings cut out of it; the server gives the model a smaller copy
    expect(shrink.calls.at(-1)).toEqual([3200, 0.92])
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin/quizzes/ai-import/5'))
  })

  it('sends a scanned PDF as its page images, made in the browser, so a big PDF is no bigger than its pages', async () => {
    const user = userEvent.setup()
    const pageOne = new File(['jpg1'], 'subiect-p01.jpg', { type: 'image/jpeg' })
    const pageTwo = new File(['jpg2'], 'subiect-p02.jpg', { type: 'image/jpeg' })
    pdfPages.images = [pageOne, pageTwo]
    api.createAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null }))
    renderAt('/admin/quizzes/ai-import')
    await screen.findByText(/Azi mai poți trimite/)

    await user.upload(screen.getByTestId('ai-gallery'), new File(['%PDF-1.7'], 'subiect.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByLabelText(/doar pagini din manual/))
    await user.click(screen.getByRole('button', { name: 'Citește 1 fișier' }))

    // the PDF goes too, only for its text layer (app.ai.savings.text-layer)
    await waitFor(() => expect(api.createAiImport).toHaveBeenCalledWith([pageOne, pageTwo], null, null,
      expect.objectContaining({ name: 'subiect.pdf' })))
    pdfPages.images = null
  })

  it('draws PDF pages as large as photos, so a small drawing cut out of them stays legible', async () => {
    const user = userEvent.setup()
    pdfPages.images = [new File(['jpg1'], 'subiect-p01.jpg', { type: 'image/jpeg' })]
    pdfPages.calls = []
    api.createAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null }))
    renderAt('/admin/quizzes/ai-import')
    await screen.findByText(/Azi mai poți trimite/)

    await user.upload(screen.getByTestId('ai-gallery'), new File(['%PDF-1.7'], 'subiect.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByLabelText(/doar pagini din manual/))
    await user.click(screen.getByRole('button', { name: 'Citește 1 fișier' }))

    await waitFor(() => expect(api.createAiImport).toHaveBeenCalled())
    expect(pdfPages.calls).toEqual([[3200, 0.92]])
    pdfPages.images = null
  })

  it('draws the PDF again at the size the AI reads when large pages take too long', async () => {
    const user = userEvent.setup()
    const page = new File(['jpg1'], 'subiect-p01.jpg', { type: 'image/jpeg' })
    pdfPages.images = [page]
    pdfPages.calls = []
    pdfPages.slowAbove = 1800
    api.createAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null }))
    renderAt('/admin/quizzes/ai-import')
    await screen.findByText(/Azi mai poți trimite/)

    await user.upload(screen.getByTestId('ai-gallery'), new File(['%PDF-1.7'], 'subiect.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByLabelText(/doar pagini din manual/))
    await user.click(screen.getByRole('button', { name: 'Citește 1 fișier' }))

    await waitFor(() => expect(api.createAiImport).toHaveBeenCalledWith([page], null, null,
      expect.objectContaining({ name: 'subiect.pdf' })))
    expect(pdfPages.calls).toEqual([[3200, 0.92], [1800, 0.85]])
    pdfPages.images = null
    pdfPages.slowAbove = Infinity
  })

  it('sends large pages again smaller when together they pass the server cap', async () => {
    const user = userEvent.setup()
    const page = (i: number) => new File([new Uint8Array(3 * 1024 * 1024)], `p${i}.jpg`, { type: 'image/jpeg' })
    pdfPages.images = Array.from({ length: 11 }, (_, i) => page(i)) // 33 MB of pages
    api.getAiImportSettings.mockResolvedValue({ enabled: true, maxPages: 12, dailyPageLimit: 50, pagesUsedToday: 0 })
    shrink.calls = []
    api.createAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null }))
    renderAt('/admin/quizzes/ai-import')
    await screen.findByText(/Azi mai poți trimite/)

    await user.upload(screen.getByTestId('ai-gallery'), new File(['%PDF-1.7'], 'subiect.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByLabelText(/doar pagini din manual/))
    await user.click(screen.getByRole('button', { name: 'Citește 1 fișier' }))

    await waitFor(() => expect(api.createAiImport).toHaveBeenCalled())
    expect(shrink.calls).toHaveLength(11)
    expect(shrink.calls.every((args) => args[0] === 1800 && args[1] === 0.85)).toBe(true)
    pdfPages.images = null
  })

  it('leaves the PDF out when it would push the upload over the server cap, so the pages still go to the AI', async () => {
    const user = userEvent.setup()
    const big = (name: string) => new File([new Uint8Array(5.5 * 1024 * 1024)], name, { type: 'image/jpeg' })
    pdfPages.images = Array.from({ length: 5 }, (_, i) => big(`subiect-p0${i + 1}.jpg`)) // 27.5 MB of pages
    api.createAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null }))
    renderAt('/admin/quizzes/ai-import')
    await screen.findByText(/Azi mai poți trimite/)

    await user.upload(screen.getByTestId('ai-gallery'),
      new File([new Uint8Array(4 * 1024 * 1024)], 'subiect.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByLabelText(/doar pagini din manual/))
    await user.click(screen.getByRole('button', { name: 'Citește 1 fișier' }))

    await waitFor(() => expect(api.createAiImport).toHaveBeenCalledWith(pdfPages.images, null, null, null))
    pdfPages.images = null
  })

  it('takes a scanned PDF as it is, next to photos - the server turns its pages into images', async () => {
    const user = userEvent.setup()
    api.createAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null }))
    renderAt('/admin/quizzes/ai-import')
    await screen.findByText(/Azi mai poți trimite/)

    const pdf = new File(['%PDF-1.3'], 'testul1.pdf', { type: 'application/pdf' })
    await user.upload(screen.getByTestId('ai-gallery'), pdf)

    expect(screen.getByTestId('ai-gallery')).toHaveAttribute('accept', expect.stringContaining('application/pdf'))
    expect(screen.getByText('testul1.pdf')).toBeInTheDocument() // a file tile, not a broken picture
    await user.click(screen.getByLabelText(/doar pagini din manual/))
    await user.click(screen.getByRole('button', { name: 'Citește 1 fișier' }))

    expect(api.createAiImport).toHaveBeenCalledWith([pdf], null, null, null)
  })

  it('says so where the server does not read photos', async () => {
    api.getAiImportSettings.mockResolvedValue({ enabled: false, maxPages: 0, dailyPageLimit: 0, pagesUsedToday: 0 })
    renderAt('/admin/quizzes/ai-import')

    expect(await screen.findByText(/nu e pornită pe acest server/)).toBeInTheDocument()
  })

  it('waits while the pages are read, then shows the questions', async () => {
    api.getAiImport.mockResolvedValueOnce(done({ status: 'RUNNING', items: null })).mockResolvedValue(done())
    renderAt('/admin/quizzes/ai-import/5')

    expect(await screen.findByText('Se citește pagina...')).toBeInTheDocument()
    expect(await screen.findAllByTestId('ai-draft', {}, { timeout: 4000 })).toHaveLength(2)
  })

  it('keeps checking past a failed check while the pages are read, and stops once the questions are there', async () => {
    api.getAiImport
      .mockResolvedValueOnce(done({ status: 'RUNNING', items: null }))
      .mockRejectedValueOnce(new ApiError(502, 'Serverul nu răspunde.'))
      .mockResolvedValue(done())
    renderAt('/admin/quizzes/ai-import/5')

    expect(await screen.findByText('Se citește pagina...')).toBeInTheDocument()
    expect(await screen.findByText('Serverul nu răspunde.', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(await screen.findAllByTestId('ai-draft', {}, { timeout: 3000 })).toHaveLength(2)
    expect(screen.queryByText('Serverul nu răspunde.')).not.toBeInTheDocument()

    // read: nothing more is asked while the teacher checks the questions
    await new Promise((r) => setTimeout(r, 2300))
    expect(api.getAiImport).toHaveBeenCalledTimes(3)
  }, 12_000)

  it("keeps the teacher's corrections through a refresh, and can start again from the AI's reading", async () => {
    const user = userEvent.setup()
    const first = renderAt('/admin/quizzes/ai-import/5')
    const [, open] = await screen.findAllByTestId('ai-draft')
    await user.click(within(open).getByLabelText('Îl includ'))
    await user.clear(screen.getByLabelText('Titlul testului'))
    await user.type(screen.getByLabelText('Titlul testului'), 'Testul meu')
    first.unmount()

    renderAt('/admin/quizzes/ai-import/5')

    expect(await screen.findByRole('button', { name: 'Creează testul (1 întrebare)' })).toBeInTheDocument()
    expect(screen.getByLabelText('Titlul testului')).toHaveValue('Testul meu')
    expect(screen.getByTestId('ai-restored')).toHaveTextContent(/Am păstrat modificările tale/)

    await user.click(screen.getByRole('button', { name: 'Pornește de la citirea AI' }))

    expect(screen.getByRole('button', { name: 'Creează testul (2 întrebări)' })).toBeInTheDocument()
    expect(screen.queryByTestId('ai-restored')).not.toBeInTheDocument()
  })

  it('asks before the tab is closed with corrections not yet made into a test', async () => {
    const user = userEvent.setup()
    renderAt('/admin/quizzes/ai-import/5')
    const [, open] = await screen.findAllByTestId('ai-draft')

    const untouched = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(untouched)
    expect(untouched.defaultPrevented).toBe(false)

    await user.click(within(open).getByLabelText('Îl includ'))
    const changed = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(changed)
    expect(changed.defaultPrevented).toBe(true)
  })

  it('forgets the saved corrections once the test is made', async () => {
    const user = userEvent.setup()
    api.createQuizFromAiImport.mockResolvedValue(9)
    renderAt('/admin/quizzes/ai-import/5')
    const [, open] = await screen.findAllByTestId('ai-draft')
    await user.click(within(open).getByLabelText('Îl includ'))
    expect(Object.keys(localStorage).some((k) => k.includes('ai-review'))).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Creează testul (1 întrebare)' }))

    await waitFor(() => expect(Object.keys(localStorage).some((k) => k.includes('ai-review'))).toBe(false))
  })

  it('shows only the questions with a warning, on request', async () => {
    const user = userEvent.setup()
    renderAt('/admin/quizzes/ai-import/5')
    expect(await screen.findAllByTestId('ai-draft')).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Doar cu avertismente (1)' }))
    const shown = screen.getAllByTestId('ai-draft')
    expect(shown).toHaveLength(1)
    expect(within(shown[0]).getByText(/Are un desen/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Arată toate (2)' }))
    expect(screen.getAllByTestId('ai-draft')).toHaveLength(2)
  })

  it('keeps the page of the question being checked beside the list, and each card can show its own page', async () => {
    const user = userEvent.setup()
    const base = done()
    api.getAiImport.mockResolvedValue(done({ pageCount: 2, items: [base.items![0], { ...base.items![1], page: 2 }] }))
    renderAt('/admin/quizzes/ai-import/5')
    const [grila, open] = await screen.findAllByTestId('ai-draft')
    const panel = screen.getByTestId('ai-page-panel')
    expect(within(panel).getByRole('img', { name: 'Pagina 1 din manual' })).toBeInTheDocument()

    await user.click(within(open).getByText('pagina 2'))
    expect(within(panel).getByRole('img', { name: 'Pagina 2 din manual' })).toBeInTheDocument()

    await user.click(within(grila).getByRole('button', { name: 'Vezi pagina 1' }))
    expect(within(grila).getByRole('img', { name: 'Pagina 1 din manual' })).toBeInTheDocument()
  })

  it('once the photos are gone, asks for no check against them', async () => {
    const items = done().items!
    items[1] = { ...items[1], figurePage: 1, figureBox: [200, 300, 500, 500],
      warnings: ['Am decupat desenul din poză: verifică decupajul (îl poți ajusta sau scoate).'] }
    api.getAiImport.mockResolvedValue(done({ items, pagesAvailable: false }))
    renderAt('/admin/quizzes/ai-import/5')

    await screen.findAllByTestId('ai-draft')
    expect(screen.getByText(/Pozele s-au șters între timp/)).toBeInTheDocument()
    expect(screen.queryByText(/Am decupat desenul/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Doar cu avertismente/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('ai-page-panel')).not.toBeInTheDocument()
  })

  it('makes the quiz with the kept questions; a grilă may wait for the barem', async () => {
    const user = userEvent.setup()
    api.createQuizFromAiImport.mockResolvedValue(9)
    renderAt('/admin/quizzes/ai-import/5')

    const [grila, open] = await screen.findAllByTestId('ai-draft')
    expect(within(open).getByText(/Are un desen/)).toBeInTheDocument()
    expect(screen.queryByTestId('ai-problems')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Creează testul (2 întrebări)' })).toBeEnabled()
    expect(screen.getByText(/Barem din poze/)).toBeInTheDocument() // says where the answers come from otherwise

    await user.click(within(grila).getByLabelText('Varianta b) e corectă'))
    await user.click(within(open).getByLabelText('Îl includ'))
    await user.click(screen.getByRole('button', { name: 'Creează testul (1 întrebare)' }))

    expect(api.createQuizFromAiImport).toHaveBeenCalledWith(5, expect.objectContaining({
      schoolClassId: 8,
      items: [expect.objectContaining({
        type: 'SINGLE_CHOICE',
        options: [{ position: 0, text: '4', correct: false }, { position: 1, text: '5', correct: true }],
      })],
    }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin/quizzes/9'))
  })

  it('shows each exercise to read, grouped under its subject; the form opens only on Editează', async () => {
    const user = userEvent.setup()
    renderAt('/admin/quizzes/ai-import/5')

    const [grila, open] = await screen.findAllByTestId('ai-draft')
    expect(screen.getByRole('heading', { name: /SUBIECTUL I\b.*1 exercițiu/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /SUBIECTUL al II-lea.*1 exercițiu/ })).toBeInTheDocument()
    expect(within(grila).getByRole('heading', { name: 'Exercițiul 1' })).toBeInTheDocument()
    expect(within(grila).queryByRole('textbox')).not.toBeInTheDocument() // nothing to fill in by default
    expect(within(grila).getByText(/Cât face/)).toBeInTheDocument()

    const b = within(grila).getByLabelText('Varianta b) e corectă')
    expect(b).toHaveAttribute('aria-pressed', 'false')
    await user.click(b)
    expect(b).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(open).getByRole('button', { name: 'Editează' }))
    await user.clear(within(open).getByLabelText('Enunțul'))
    await user.type(within(open).getByLabelText('Enunțul'), 'Calculează perimetrul.')
    await user.click(within(open).getByRole('button', { name: 'Gata' }))
    expect(within(open).queryByLabelText('Enunțul')).not.toBeInTheDocument()
    expect(within(open).getByText('Calculează perimetrul.')).toBeInTheDocument()
  })

  it('shows the generic shared-statement warning and keeps the problem requirements in the review', async () => {
    const warning = 'Am adăugat un enunț generic pentru că problema nu avea text comun; îl poți edita.'
    api.getAiImport.mockResolvedValue(done({ itemCount: 1, items: [
      { page: 4, section: 'SUBIECTUL al III-lea', type: 'OPEN', statement: 'Rezolvați cerințele de mai jos.',
        options: [], points: 5, hasFigure: false, warnings: [warning],
        parts: [{ statement: 'Arătați că $x=25$.', points: 2 }, { statement: 'Calculați $x+3$.', points: 3 }] },
    ] }))
    renderAt('/admin/quizzes/ai-import/5')

    const [problem] = await screen.findAllByTestId('ai-draft')
    expect(within(problem).getByText(/Am adăugat un enunț generic/)).toBeInTheDocument()
    const parts = within(problem).getByTestId('ai-parts')
    expect(within(parts).getAllByRole('listitem')).toHaveLength(2)
    expect(parts).toHaveTextContent('Arătați că')
    expect(parts).toHaveTextContent('Calculați')
  })

  it('opens the form by itself for a grilă that cannot go in as read', async () => {
    const items = done().items!
    items[0] = { ...items[0], options: ['7'] }
    api.getAiImport.mockResolvedValue(done({ items }))
    renderAt('/admin/quizzes/ai-import/5')

    const [grila] = await screen.findAllByTestId('ai-draft')
    expect(within(grila).getByLabelText('Enunțul')).toBeInTheDocument()
  })

  it('gives the test as homework in the same step once every grilă has its answer', async () => {
    const user = userEvent.setup()
    api.createQuizFromAiImport.mockResolvedValue(9)
    api.publishAndAssign.mockResolvedValue({ id: 3, schoolClassName: 'Clasa a 8-a', dueAt: '2030-01-10T18:00:00Z' })
    renderAt('/admin/quizzes/ai-import/5')

    const [grila] = await screen.findAllByTestId('ai-draft')
    const homework = screen.getByLabelText(/Dă-l și ca temă clasei Clasa a 8-a/)
    expect(homework).toBeDisabled() // a grilă still without its answer: publishing would be refused
    expect(screen.getByText(/1 grilă fără răspuns/)).toBeInTheDocument()

    await user.click(within(grila).getByLabelText('Varianta b) e corectă'))
    await user.click(homework)
    await user.clear(screen.getByLabelText('Termen'))
    await user.type(screen.getByLabelText('Termen'), '2030-01-10T20:00')
    await user.click(screen.getByRole('button', { name: 'Creează și dă ca temă (2 întrebări)' }))

    await waitFor(() => expect(api.publishAndAssign).toHaveBeenCalledWith(9, {
      schoolClassId: 8, dueAt: new Date('2030-01-10T20:00').toISOString(), earlierItemIds: [],
    }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin/quizzes/9'))
    expect(screen.getByTestId('where-state')).toHaveTextContent('dat ca temă clasei Clasa a 8-a')
  })

  it('a test made but not given as homework opens in its editor, saying why', async () => {
    const user = userEvent.setup()
    api.createQuizFromAiImport.mockResolvedValue(9)
    api.publishAndAssign.mockRejectedValue({ status: 409, body: 'Clasa nu are elevi.' })
    renderAt('/admin/quizzes/ai-import/5')

    const [grila] = await screen.findAllByTestId('ai-draft')
    await user.click(within(grila).getByLabelText('Varianta b) e corectă'))
    await user.click(screen.getByLabelText(/Dă-l și ca temă/))
    await user.click(screen.getByRole('button', { name: 'Creează și dă ca temă (2 întrebări)' }))

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin/quizzes/9'))
    expect(screen.getByTestId('where-state')).toHaveTextContent('Testul e creat, dar nu l-am dat ca temă: Clasa nu are elevi.')
  })

  it('puts the drawing the AI cut out under its question; the teacher keeps it or takes it out', async () => {
    const user = userEvent.setup()
    api.createQuizFromAiImport.mockResolvedValue(9)
    const items = done().items!
    items[1] = { ...items[1], figurePage: 1, figureBox: [200, 300, 500, 500],
      warnings: ['Am decupat desenul din poză: verifică decupajul (îl poți ajusta sau scoate).'] }
    api.getAiImport.mockResolvedValue(done({ items }))
    renderAt('/admin/quizzes/ai-import/5')

    const [grila, open] = await screen.findAllByTestId('ai-draft')
    expect(within(open).getByRole('img', { name: 'Desenul întrebării 2' })).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Ajustează decupajul' })).toBeInTheDocument()
    await user.click(within(grila).getByLabelText('Varianta b) e corectă'))
    await user.click(screen.getByRole('button', { name: 'Creează testul (2 întrebări)' }))

    expect(api.createQuizFromAiImport).toHaveBeenCalledWith(5, expect.objectContaining({
      figures: [{ index: 1, page: 1, box: [200, 300, 500, 500] }],
    }))
  })

  it('a drawing taken out is not sent, and the question is left for a picture added by hand', async () => {
    const user = userEvent.setup()
    api.createQuizFromAiImport.mockResolvedValue(9)
    const items = done().items!
    items[1] = { ...items[1], figurePage: 1, figureBox: [200, 300, 500, 500] }
    api.getAiImport.mockResolvedValue(done({ items }))
    renderAt('/admin/quizzes/ai-import/5')

    const [grila, open] = await screen.findAllByTestId('ai-draft')
    await user.click(within(open).getByRole('button', { name: 'Scoate desenul' }))
    expect(within(open).queryByRole('img', { name: 'Desenul întrebării 2' })).not.toBeInTheDocument()
    expect(within(open).getByLabelText(/Are desen/)).toBeChecked()
    await user.click(within(grila).getByLabelText('Varianta b) e corectă'))
    await user.click(screen.getByRole('button', { name: 'Creează testul (2 întrebări)' }))

    expect(api.createQuizFromAiImport).toHaveBeenCalledWith(5, expect.objectContaining({ figures: [] }))
  })

  it('says when a PDF was read from its own text with no AI, and can still ask the AI', async () => {
    const user = userEvent.setup()
    api.getAiImport.mockResolvedValue(done({ readWithoutAi: true }))
    api.retryAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null, readWithoutAi: false }))
    renderAt('/admin/quizzes/ai-import/5')

    expect(await screen.findByTestId('ai-text-layer')).toHaveTextContent('fără cost AI')
    expect(screen.getAllByTestId('ai-draft')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Citește din nou cu AI' }))

    expect(api.retryAiImport).toHaveBeenCalledWith(5)
  })

  it('says when the same pages reused an earlier reading at no cost, and can still ask the AI afresh', async () => {
    const user = userEvent.setup()
    api.getAiImport.mockResolvedValue(done({ reusedFrom: 3 }))
    api.retryAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null, reusedFrom: null }))
    renderAt('/admin/quizzes/ai-import/5')

    expect(await screen.findByTestId('ai-reused')).toHaveTextContent('fără cost AI')
    expect(screen.getAllByTestId('ai-draft')).toHaveLength(2) // the reading is there to review as usual
    await user.click(screen.getByRole('button', { name: 'Citește din nou cu AI' }))

    expect(api.retryAiImport).toHaveBeenCalledWith(5)
    expect(await screen.findByText('Se citește pagina...')).toBeInTheDocument()
  })

  it('offers to try a failed read again', async () => {
    const user = userEvent.setup()
    api.getAiImport.mockResolvedValue(done({ status: 'FAILED', error: 'Poza e prea neclară.', items: null }))
    api.retryAiImport.mockResolvedValue(done({ status: 'QUEUED', items: null }))
    renderAt('/admin/quizzes/ai-import/5')

    expect(await screen.findByText('Poza e prea neclară.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }))

    expect(api.retryAiImport).toHaveBeenCalledWith(5)
    expect(await screen.findByText('Se citește pagina...')).toBeInTheDocument()
  })

  it('reads the barem of a Subiectul III problem from a photo and sends it with each requirement', async () => {
    const user = userEvent.setup()
    api.getAiGradingSettings.mockResolvedValue({ enabled: true, baremMaxPages: 5, baremDailyPageLimit: 20, baremPagesUsedToday: 0 })
    api.getAiImport.mockResolvedValue(done({ itemCount: 1, items: [
      { page: 1, section: 'SUBIECTUL al III-lea', type: 'OPEN', statement: 'Într-o pungă sunt bomboane.', options: [],
        points: null, hasFigure: false, warnings: [],
        parts: [{ statement: 'Verificați 55.', points: 2 }, { statement: 'Cel mai mic număr.', points: 3 }] },
    ] }))
    api.createQuestionBaremRead.mockResolvedValue({ id: 4, status: 'QUEUED', error: null, barem: null })
    api.getQuestionBaremRead.mockResolvedValue({ id: 4, status: 'DONE', error: null, barem: {
      barem: null, parts: [{ label: 'a', barem: '55 : 4 = 13 rest 3 ... 1p' }, { label: 'b', barem: 'x = 27 ... 3p' }],
      warnings: [],
    } })
    api.createQuizFromAiImport.mockResolvedValue(9)
    renderAt('/admin/quizzes/ai-import/5')

    const [problem] = await screen.findAllByTestId('ai-draft')
    await user.click(within(problem).getByRole('button', { name: 'Editează' }))
    await user.click(await within(problem).findByRole('button', { name: 'Barem din poză (AI)' }))
    await user.upload(within(problem).getByLabelText('Poza cu baremul'), new File(['x'], 'barem.jpg', { type: 'image/jpeg' }))
    await user.click(await within(problem).findByRole('button', { name: 'Citește baremul (AI)' }))

    await waitFor(() => expect(within(problem).getByLabelText('Barem cerința b)')).toHaveValue('x = 27 ... 3p'), { timeout: 4000 })
    expect(api.createQuestionBaremRead.mock.calls[0][1]).toEqual({
      statement: 'Într-o pungă sunt bomboane.', points: 5,
      parts: [{ statement: 'Verificați 55.', points: 2 }, { statement: 'Cel mai mic număr.', points: 3 }],
    })
    await user.click(screen.getByRole('button', { name: 'Creează testul (1 întrebare)' }))
    await waitFor(() => expect(api.createQuizFromAiImport).toHaveBeenCalled())
    expect(api.createQuizFromAiImport.mock.calls[0][1].items[0].parts.map((p: { solution: string }) => p.solution))
      .toEqual(['55 : 4 = 13 rest 3 ... 1p', 'x = 27 ... 3p'])
  })

  it('offers no barem photo when the server does not read barems', async () => {
    renderAt('/admin/quizzes/ai-import/5')
    const [, open] = await screen.findAllByTestId('ai-draft')
    await userEvent.setup().click(within(open).getByRole('button', { name: 'Editează' }))
    expect(within(open).queryByRole('button', { name: 'Barem din poză (AI)' })).not.toBeInTheDocument()
  })
})
