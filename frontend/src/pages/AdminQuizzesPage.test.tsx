import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { clearToasts, readToasts } from '@/lib/toast'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminQuizzesPage } from '@/pages/AdminQuizzesPage'
import type { QuizDetail, QuizSummary } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  listQuizzes: vi.fn(),
  listQuizSummaries: vi.fn(),
  listQuizFolders: vi.fn(),
  addQuizFolder: vi.fn(),
  updateQuizFolder: vi.fn(),
  deleteQuizFolder: vi.fn(),
  placeQuizzes: vi.fn(),
  listClasses: vi.fn(),
  listDifferentiated: vi.fn(),
  listSharedQuizIds: vi.fn(),
  setQuizSharing: vi.fn(),
  getQuiz: vi.fn(),
  setQuizPublished: vi.fn(),
  publishQuizzes: vi.fn(),
  saveQuizzesAsTemplates: vi.fn(),
  publishAndAssign: vi.fn(),
  getEarlierQuestions: vi.fn(),
  getQuizActivity: vi.fn(),
  copyQuiz: vi.fn(),
  deleteQuiz: vi.fn(),
  deleteQuizItem: vi.fn(),
  restoreQuizItem: vi.fn(),
  moveQuizItem: vi.fn(),
  duplicateQuizItem: vi.fn(),
  listChapterOptions: vi.fn(),
  createQuiz: vi.fn(),
  updateQuiz: vi.fn(),
  getAiImportSettings: vi.fn(),
  getAiGradingSettings: vi.fn(),
  recutQuestionFigure: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const summary = (id: number, title: string, status: QuizSummary['status'] = 'PUBLISHED'): QuizSummary => ({
  id, title, description: null, status, schoolClassId: null, schoolClassName: null, timeLimitMinutes: null,
  practiceAllowed: false, chapterId: null, maxAttempts: null,
})
const detail = (over: Partial<QuizDetail> = {}): QuizDetail => ({
  ...summary(7, 'Simulare EN'),
  items: [{
    id: 70, position: 0, type: 'SINGLE_CHOICE', statement: 'Cât face 2+2?', points: 2, solution: null, hints: [],
    options: [{ id: 700, position: 0, text: '4', correct: true }, { id: 701, position: 1, text: '5', correct: false }],
  }],
  ...over,
} as QuizDetail)

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

/** "Test nou" → "Test gol": the blank test's form ("Adaugă test"). */
async function newBlankTest() {
  await userEvent.click(await screen.findByRole('button', { name: 'Test nou' }))
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Test nou' })).getByRole('button', { name: /Test gol/ }))
}

function renderAt(path: string, state?: unknown) {
  return renderWithQuery( // its own query cache: a second render asks the server again
    <MemoryRouter initialEntries={[state === undefined ? path : { pathname: path, state }]}>
      <Routes>
        <Route path="/admin/quizzes" element={<><AdminQuizzesPage /><Where /></>} />
        <Route path="/admin/quizzes/:quizId" element={<><AdminQuizzesPage /><Where /></>} />
        <Route path="/admin/quizzes/:quizId/stats" element={<p>statistici</p>} />
        <Route path="/admin/quizzes/:quizId/preview" element={<p>ca elev</p>} />
        <Route path="/admin/assignments" element={<p>teme</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const row = async (title: string) =>
  (await screen.findAllByTestId('quiz-row')).find((r) => within(r).queryByText(title) !== null)!

describe('AdminQuizzesPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listQuizzes.mockResolvedValue([summary(7, 'Simulare EN'), summary(8, 'Ciornă nouă', 'DRAFT')])
    api.listQuizSummaries.mockResolvedValue([])
    api.listQuizFolders.mockResolvedValue({ folders: [], tests: [] })
    api.listDifferentiated.mockResolvedValue([])
    api.listSharedQuizIds.mockResolvedValue([])
    api.listClasses.mockResolvedValue([
      { id: 8, name: 'Clasa a 8-a', description: null },
      { id: 9, name: 'Clasa a 9-a', description: null },
    ])
    api.getQuiz.mockResolvedValue(detail())
    api.listChapterOptions.mockResolvedValue([
      { id: 1, title: 'Fracții', bookId: 1, bookTitle: 'Algebra', schoolClassId: 8, schoolClassName: 'Clasa a 8-a' },
      { id: 3, title: 'Funcții', bookId: 2, bookTitle: 'Analiză', schoolClassId: 9, schoolClassName: 'Clasa a 9-a' },
    ])
    api.getAiImportSettings.mockResolvedValue({ enabled: false, maxPages: 0, dailyPageLimit: 0, pagesUsedToday: 0 })
    api.getAiGradingSettings.mockResolvedValue({ enabled: false, baremMaxPages: 0, baremDailyPageLimit: 0, baremPagesUsedToday: 0 })
    api.getQuizActivity.mockResolvedValue({ studentsWriting: 0, homeworkClasses: 0 })
    api.setQuizPublished.mockResolvedValue(summary(7, 'Simulare EN', 'DRAFT'))
  })

  it('cuts a figure from an imported page again, from the part of the page kept around it', async () => {
    api.getQuiz.mockResolvedValue(detail({ items: [{ ...detail().items[0], image: 'v1', figureBox: [200, 250, 800, 750] }] }))
    api.recutQuestionFigure.mockResolvedValue(undefined)
    renderAt('/admin/quizzes/7')

    await userEvent.click(await screen.findByRole('button', { name: 'Ajustează decupajul întrebării 1' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ajustează decupajul' })
    // the page in the editor (and its "Așa va arăta" preview) comes from the part kept on the server
    expect(within(dialog).getAllByRole('img', { name: 'Pagina din jurul desenului întrebării 1' })[0])
      .toHaveAttribute('src', '/api/admin/quiz-items/70/figure-source?v=v1')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează decupajul' }))

    await waitFor(() => expect(api.recutQuestionFigure).toHaveBeenCalledWith(70, [200, 250, 800, 750]))
    await waitFor(() => expect(api.getQuiz).toHaveBeenCalledTimes(2)) // the new picture is shown
    expect(screen.queryByRole('dialog', { name: 'Ajustează decupajul' })).not.toBeInTheDocument()
  })

  it('offers no new cut for a picture that did not come from an imported page', async () => {
    api.getQuiz.mockResolvedValue(detail({ items: [{ ...detail().items[0], image: 'v1', figureBox: null }] }))
    renderAt('/admin/quizzes/7')

    expect(await screen.findByText('Cât face 2+2?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ajustează decupajul/ })).not.toBeInTheDocument()
  })

  it('says what the AI import did when it lands here, once', async () => {
    renderAt('/admin/quizzes/7', { notice: { text: 'Testul e creat, dar nu l-am dat ca temă: Clasa nu are elevi.', homework: false, warn: true } })

    const partly = await screen.findByText(/Testul e creat, dar nu l-am dat ca temă: Clasa nu are elevi./)
    expect(partly.querySelector('svg')).not.toBeNull() // the warning sign, not the tick
    expect(partly).not.toHaveTextContent('✓')
  })

  describe('încercări', () => {
    it('starts a new test at one attempt and sends the choice', async () => {
      api.createQuiz.mockResolvedValue(summary(9, 'Test nou', 'DRAFT'))
      renderAt('/admin/quizzes')
      await newBlankTest()
      const dialog = await screen.findByRole('dialog', { name: 'Adaugă test' })

      await userEvent.type(within(dialog).getByLabelText('Titlu'), 'Test nou')
      const attempts = within(dialog).getByLabelText('Câte încercări are elevul')
      expect(attempts).toHaveValue('1')
      await userEvent.selectOptions(attempts, '3')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

      await waitFor(() => expect(api.createQuiz).toHaveBeenCalledWith(expect.objectContaining({ maxAttempts: 3 })))
    })

    it('asks only for the title and the class; the rest waits folded under Setări, saying what it is set to', async () => {
      renderAt('/admin/quizzes')
      await newBlankTest()
      const dialog = await screen.findByRole('dialog', { name: 'Adaugă test' })

      const settings = within(dialog).getByTestId('quiz-settings')
      expect(settings).not.toHaveAttribute('open')
      expect(settings).toContainElement(within(dialog).getByLabelText('Câte încercări are elevul'))
      expect(settings).toContainElement(within(dialog).getByLabelText('Limită de timp (minute, opțional)'))
      expect(settings).not.toContainElement(within(dialog).getByLabelText('Titlu'))
      expect(settings).not.toContainElement(within(dialog).getByLabelText('Pentru clasa'))
      expect(within(dialog).getByTestId('quiz-settings-summary')).toHaveTextContent('1 încercare · fără limită de timp')

      await userEvent.click(within(settings).getByText('Setări'))
      await userEvent.type(within(dialog).getByLabelText('Limită de timp (minute, opțional)'), '30')
      await userEvent.click(within(dialog).getByLabelText('Permite exersarea'))
      expect(within(dialog).getByTestId('quiz-settings-summary')).toHaveTextContent('1 încercare · 30 min · cu exersare')
    })

    it('tells the teacher what more attempts mean', async () => {
      renderAt('/admin/quizzes')
      await newBlankTest()

      const dialog = await screen.findByRole('dialog', { name: 'Adaugă test' })
      expect(dialog).toHaveTextContent('vede răspunsurile corecte și rezolvarea după ce primește nota')
      expect(dialog).toHaveTextContent('contează cea mai mare notă')
    })

    const editRow = async () => {
      await userEvent.click(within(await row('Simulare EN')).getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Editează detaliile' }))
      return screen.findByRole('dialog', { name: 'Editează testul' })
    }

    it('keeps a test without a limit unlimited when it is edited', async () => {
      api.updateQuiz.mockResolvedValue(summary(7, 'Simulare EN'))
      renderAt('/admin/quizzes')
      const dialog = await editRow()

      expect(within(dialog).getByLabelText('Câte încercări are elevul')).toHaveValue('')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

      await waitFor(() => expect(api.updateQuiz).toHaveBeenCalledWith(7, expect.objectContaining({ maxAttempts: null })))
    })

    it('keeps a limit that is not among the choices', async () => {
      api.listQuizzes.mockResolvedValue([{ ...summary(7, 'Simulare EN'), maxAttempts: 4 }])
      api.updateQuiz.mockResolvedValue(summary(7, 'Simulare EN'))
      renderAt('/admin/quizzes')
      const dialog = await editRow()

      expect(within(dialog).getByLabelText('Câte încercări are elevul')).toHaveValue('4')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

      await waitFor(() => expect(api.updateQuiz).toHaveBeenCalledWith(7, expect.objectContaining({ maxAttempts: 4 })))
    })

    it('shows the limit on each row', async () => {
      api.listQuizzes.mockResolvedValue([
        { ...summary(7, 'Simulare EN'), maxAttempts: 1 },
        summary(8, 'Fracții'),
      ])
      renderAt('/admin/quizzes')

      expect(within(await row('Simulare EN')).getByTestId('quiz-audience')).toHaveTextContent('1 încercare')
      expect(within(await row('Fracții')).getByTestId('quiz-audience')).toHaveTextContent('încercări nelimitate')
    })
  })

  describe('ordinea întrebărilor', () => {
    const item = (id: number, statement: string, section: string | null = null) => ({
      ...detail().items[0], id, position: id, statement, section,
    })
    const menuOf = async (number: string) => {
      await userEvent.click(await screen.findByRole('button', { name: `Mai multe acțiuni pentru întrebarea ${number}` }))
      return (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    }

    it('offers only the moves there is room for', async () => {
      api.getQuiz.mockResolvedValue(detail({ items: [item(1, 'prima'), item(2, 'a doua'), item(3, 'a treia')] }))
      renderAt('/admin/quizzes/7')

      expect(await menuOf('1')).toEqual(['Mută mai jos', 'Duplică', 'Șterge întrebarea'])
      await userEvent.keyboard('{Escape}')
      expect(await menuOf('2')).toEqual(['Mută mai sus', 'Mută mai jos', 'Duplică', 'Șterge întrebarea'])
      await userEvent.keyboard('{Escape}')
      expect(await menuOf('3')).toEqual(['Mută mai sus', 'Duplică', 'Șterge întrebarea'])
    })

    it('keeps a question inside its section', async () => {
      api.getQuiz.mockResolvedValue(detail({ items: [item(1, 'prima', 'SUBIECTUL I'), item(2, 'a doua', 'SUBIECTUL al II-lea')] }))
      renderAt('/admin/quizzes/7')

      expect(await menuOf('I.1')).toEqual(['Duplică', 'Șterge întrebarea'])
    })

    it('moves a question and shows the new order', async () => {
      api.getQuiz.mockResolvedValue(detail({ items: [item(1, 'prima'), item(2, 'a doua')] }))
      api.moveQuizItem.mockResolvedValue(undefined)
      renderAt('/admin/quizzes/7')
      await menuOf('2')

      api.getQuiz.mockResolvedValue(detail({ items: [item(2, 'a doua'), item(1, 'prima')] }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Mută mai sus' }))

      await waitFor(() => expect(api.moveQuizItem).toHaveBeenCalledWith(2, true))
      await waitFor(() => expect(api.getQuiz).toHaveBeenCalledTimes(2))
    })

    it('duplicates a question and shows the copy', async () => {
      api.duplicateQuizItem.mockResolvedValue(undefined)
      renderAt('/admin/quizzes/7')
      await menuOf('1')

      await userEvent.click(await screen.findByRole('menuitem', { name: 'Duplică' }))

      await waitFor(() => expect(api.duplicateQuizItem).toHaveBeenCalledWith(70))
      await waitFor(() => expect(api.getQuiz).toHaveBeenCalledTimes(2))
    })

    it('shows why a move was refused', async () => {
      api.getQuiz.mockResolvedValue(detail({ items: [item(1, 'prima'), item(2, 'a doua')] }))
      api.moveQuizItem.mockRejectedValue(Object.assign(new Error('x'), { status: 409, body: 'Ordinea nu se mai poate schimba.' }))
      renderAt('/admin/quizzes/7')
      await menuOf('2')

      await userEvent.click(await screen.findByRole('menuitem', { name: 'Mută mai sus' }))

      expect(await screen.findByText('Ordinea nu se mai poate schimba.')).toBeInTheDocument()
    })
  })

  it('opens the test the way a student sees it, published or not', async () => {
    api.getQuiz.mockResolvedValue(detail({ status: 'DRAFT' }))
    renderAt('/admin/quizzes/7')
    await screen.findByText('Cât face 2+2?')

    await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))

    // a draft has nothing to unpublish; it can still take more questions from text
    expect((await screen.findAllByRole('menuitem')).map((m) => m.textContent)).toEqual(['Vezi ca elev', 'Importă din text'])
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Vezi ca elev' }))
    await waitFor(() => expect(screen.queryByText('Cât face 2+2?')).not.toBeInTheDocument())
  })

  describe('un test dat deja de elevi', () => {
    it('says so up front and locks what the server would refuse', async () => {
      api.getQuiz.mockResolvedValue(detail({ taken: true }))
      renderAt('/admin/quizzes/7')

      expect(await screen.findByTestId('quiz-taken')).toHaveTextContent('Elevii au dat deja acest test')
      expect(screen.getByRole('button', { name: 'Adaugă întrebare' })).toBeDisabled()
      expect(screen.queryByRole('button', { name: 'Importă din text' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Mai multe acțiuni pentru întrebarea 1' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Editează întrebarea 1' })).toBeEnabled() // the texts can still be corrected
      await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))
      expect(await screen.findByRole('menuitem', { name: 'Vezi ca elev' })).toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: 'Importă din text' })).not.toBeInTheDocument() // no new questions
    })

    it('leaves a test nobody took open for editing', async () => {
      renderAt('/admin/quizzes/7')
      await screen.findByText('Cât face 2+2?')

      expect(screen.queryByTestId('quiz-taken')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Adaugă întrebare' })).toBeEnabled()
    })

    it('opens a copy to edit from the banner', async () => {
      api.getQuiz.mockImplementation((id: number) => Promise.resolve(detail({ id, taken: id === 7 })))
      api.copyQuiz.mockResolvedValue(summary(9, 'Simulare EN (copie)', 'DRAFT'))
      renderAt('/admin/quizzes/7')

      await userEvent.click(within(await screen.findByTestId('quiz-taken')).getByRole('button', { name: 'Copiază și editează' }))

      await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin/quizzes/9'))
      expect(api.copyQuiz).toHaveBeenCalledWith(7)
    })
  })

  describe('Depublică', () => {
    const askFromList = async () => {
      renderAt('/admin/quizzes')
      await userEvent.click(within(await row('Simulare EN')).getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Depublică' }))
      return screen.findByRole('dialog', { name: 'Depublici „Simulare EN”?' })
    }

    it('says who is writing the test and what happens to its homework, and does nothing on "Anulează"', async () => {
      api.getQuizActivity.mockResolvedValue({ studentsWriting: 3, homeworkClasses: 1 })

      const dialog = await askFromList()

      expect(api.getQuizActivity).toHaveBeenCalledWith(7)
      expect(dialog).toHaveTextContent('3 elevi lucrează acum la el')
      expect(dialog).toHaveTextContent('cine iese nu mai poate reveni')
      expect(dialog).toHaveTextContent('Tema dată pe acest test dispare de la elevi')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Anulează' }))
      expect(api.setQuizPublished).not.toHaveBeenCalled()
    })

    it('unpublishes only on yes', async () => {
      const dialog = await askFromList()

      await userEvent.click(within(dialog).getByRole('button', { name: 'Depublică' }))

      await waitFor(() => expect(api.setQuizPublished).toHaveBeenCalledWith(7, false))
    })

    it('still asks when the count cannot be read', async () => {
      api.getQuizActivity.mockRejectedValue(new Error('offline'))

      const dialog = await askFromList()

      expect(dialog).toHaveTextContent('Elevii nu îl mai pot începe')
      expect(api.setQuizPublished).not.toHaveBeenCalled()
    })

    it('in the editor sits behind the last menu, away from the first place', async () => {
      renderAt('/admin/quizzes/7')
      await screen.findByText('Cât face 2+2?')

      expect(screen.queryByRole('button', { name: 'Depublică' })).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Depublică' }))

      expect(await screen.findByRole('dialog', { name: 'Depublici „Simulare EN”?' })).toBeInTheDocument()
      expect(api.setQuizPublished).not.toHaveBeenCalled()
    })
  })

  it('says which grile still wait for their answer, and where it comes from', async () => {
    api.getQuiz.mockResolvedValue(detail({ items: [
      { ...detail().items[0], options: [{ id: 700, position: 0, text: '4', correct: false }, { id: 701, position: 1, text: '5', correct: false }] },
    ] }))
    api.getAiGradingSettings.mockResolvedValue({ enabled: true, baremMaxPages: 5, baremDailyPageLimit: 20, baremPagesUsedToday: 0 })
    renderAt('/admin/quizzes/7')

    const banner = await screen.findByTestId('unanswered-grile')
    expect(banner).toHaveTextContent('1 grilă nu are încă răspunsul corect: 1.')
    expect(banner).toHaveTextContent('nu se poate publica')
    expect(within(banner).getByRole('button', { name: 'Barem din poze (AI)' })).toBeInTheDocument()
    expect(screen.getByTestId('no-correct-answer')).toHaveTextContent('Fără răspuns corect')
  })

  it('keeps one main action in the editor: adding a question, with the AI tools in their own menu', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: true, baremMaxPages: 5, baremDailyPageLimit: 20, baremPagesUsedToday: 0 })
    renderAt('/admin/quizzes/7')
    await screen.findByText('Cât face 2+2?')

    expect(await screen.findByRole('button', { name: 'Instrumente AI' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Barem din poze (AI)' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Importă din text' })).not.toBeInTheDocument() // its questions are in: „…”
    expect(screen.getByRole('button', { name: 'Adaugă întrebare' })).not.toHaveClass('border-border') // the filled one
  })

  it('offers the text import on the toolbar of an empty test, where the questions still have to come from somewhere', async () => {
    api.getQuiz.mockResolvedValue(detail({ items: [] }))
    renderAt('/admin/quizzes/7')

    const importButton = await screen.findByRole('button', { name: 'Importă din text' })
    expect(importButton).toHaveClass('border-border')
    await userEvent.click(importButton)
    expect(await screen.findByRole('dialog', { name: 'Importă întrebări din text' })).toBeInTheDocument()
  })

  it('moves the text import into „…” once the test has its questions', async () => {
    renderAt('/admin/quizzes/7')
    await screen.findByText('Cât face 2+2?')
    expect(screen.queryByRole('button', { name: 'Importă din text' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Importă din text' }))
    expect(await screen.findByRole('dialog', { name: 'Importă întrebări din text' })).toBeInTheDocument()
  })

  it('offers the barem from photos on a test with questions, only where the server reads it', async () => {
    renderAt('/admin/quizzes/7')
    await screen.findByText('Cât face 2+2?')
    expect(screen.queryByRole('button', { name: 'Instrumente AI' })).not.toBeInTheDocument() // no AI on: no empty menu

    api.getAiGradingSettings.mockResolvedValue({ enabled: true, baremMaxPages: 5, baremDailyPageLimit: 20, baremPagesUsedToday: 0 })
    renderAt('/admin/quizzes/7')
    await userEvent.click(await screen.findByRole('button', { name: 'Instrumente AI' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Barem din poze (AI)' }))
    expect(await screen.findByRole('dialog', { name: 'Barem din poze (AI)' })).toBeInTheDocument()
  })

  it('starts every new test from one "Test nou" button: blank, from photos, from a template or from the school', async () => {
    api.getAiImportSettings.mockResolvedValue({ enabled: true, maxPages: 5, dailyPageLimit: 50, pagesUsedToday: 0 })
    renderAt('/admin/quizzes')
    await row('Simulare EN')
    expect(screen.queryByRole('button', { name: 'Adaugă test' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Test nou' }))
    const chooser = await screen.findByRole('dialog', { name: 'Test nou' })
    expect(within(chooser).getByRole('link', { name: /Din poze \(AI\)/ })).toHaveAttribute('href', '/admin/quizzes/ai-import')
    expect(within(chooser).getByRole('button', { name: /Test gol/ })).toBeInTheDocument()
    expect(within(chooser).getByRole('button', { name: /Din șablon/ })).toBeInTheDocument()
    expect(within(chooser).getByRole('button', { name: /Ale școlii/ })).toBeInTheDocument()
  })

  it('offers a quiz from textbook photos only where the server reads them', async () => {
    renderAt('/admin/quizzes')
    await row('Simulare EN')
    await userEvent.click(screen.getByRole('button', { name: 'Test nou' }))
    const chooser = await screen.findByRole('dialog', { name: 'Test nou' })
    expect(within(chooser).queryByRole('link', { name: /Din poze \(AI\)/ })).not.toBeInTheDocument()
  })

  it('closes the "Test nou" chooser with Anulează, starting nothing', async () => {
    renderAt('/admin/quizzes')
    await row('Simulare EN')
    await userEvent.click(screen.getByRole('button', { name: 'Test nou' }))
    const chooser = await screen.findByRole('dialog', { name: 'Test nou' })
    await userEvent.click(within(chooser).getByRole('button', { name: 'Anulează' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('names the page and the browser tab', async () => {
    renderAt('/admin/quizzes')
    expect(await screen.findByRole('heading', { level: 1, name: 'Teste' })).toBeInTheDocument()
    expect(document.title).toBe('Teste · Math LMS')
  })

  it('shows one main action per quiz and keeps the rest in a menu', async () => {
    renderAt('/admin/quizzes')

    const published = await row('Simulare EN')
    expect(within(published).getByRole('link', { name: 'Simulare EN' })).toHaveAttribute('href', '/admin/quizzes/7')
    expect(within(published).getByRole('link', { name: 'Dă ca temă' })).toHaveAttribute('href', '/admin/assignments?quizId=7')
    expect(within(published).queryByRole('button', { name: 'Șterge' })).not.toBeInTheDocument()

    const draft = await row('Ciornă nouă')
    expect(within(draft).getByRole('button', { name: 'Publică' })).toBeInTheDocument()
    expect(within(draft).queryByRole('link', { name: 'Dă ca temă' })).not.toBeInTheDocument()
  })

  it('publishing a homework with older questions says so in the confirmation', async () => {
    api.getEarlierQuestions.mockResolvedValue({ timed: false, questions: [{
      itemId: 31, statement: 'Cât face $2+3$?', image: null, chapter: 'A1 · Fracții', metAt: '2026-11-12T10:00:00Z', knew: 1, students: 4,
    }] })
    api.publishAndAssign.mockResolvedValue({ schoolClassName: 'Clasa a 8-a', dueAt: '2099-01-15T18:00:00Z' })
    renderAt('/admin/quizzes')
    await userEvent.click(within(await row('Ciornă nouă')).getByRole('button', { name: 'Publică' }))
    const dialog = await screen.findByRole('dialog')
    const classes = within(dialog).getByLabelText('Clasa') as HTMLSelectElement
    await userEvent.selectOptions(classes, classes.options[1])
    await within(dialog).findByRole('checkbox', { name: 'Adaugă la final 1 întrebare din capitole mai vechi' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publică și dă tema' }))

    expect(await screen.findByText(/dat ca temă clasei Clasa a 8-a.* La final are și 1 întrebare din capitole mai vechi\./)).toBeInTheDocument()
    expect(api.publishAndAssign.mock.calls[0][1]).toMatchObject({ earlierItemIds: [31] })
  })

  it('"Anulează" right after publishing takes the test back, unless a student already started it', async () => {
    clearToasts()
    renderAt('/admin/quizzes')
    const draft = await row('Ciornă nouă')
    await userEvent.click(within(draft).getByRole('button', { name: 'Publică' }))
    const dialog = await screen.findByRole('dialog')
    const homework = within(dialog).getByRole('checkbox', { name: 'Dă-l și ca temă' })
    if ((homework as HTMLInputElement).checked) await userEvent.click(homework) // only a plain publish offers "Anulează"
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publică' }))

    const published = await waitFor(() => {
      const t = readToasts().find((x) => x.message === '„Ciornă nouă” e publicat.')
      expect(t).toBeDefined()
      return t!
    })
    const draftId = api.setQuizPublished.mock.calls[0][0]
    expect(api.setQuizPublished).toHaveBeenCalledWith(draftId, true)

    api.getQuizActivity.mockResolvedValueOnce({ studentsWriting: 1, homeworkClasses: 0 })
    published.action?.onClick()
    await waitFor(() => expect(readToasts().some((t) => t.message.startsWith('Un elev a început deja testul'))).toBe(true))
    expect(api.setQuizPublished).not.toHaveBeenCalledWith(draftId, false)

    published.action?.onClick()
    await waitFor(() => expect(api.setQuizPublished).toHaveBeenCalledWith(draftId, false))
  })

  it('shows the numbers on each row and a visible link to the statistics of a published test', async () => {
    api.listQuizSummaries.mockResolvedValue([
      { quizId: 7, questions: 18, papers: 24, average: 7.42, dueAt: '2026-11-02T18:00:00Z', toCheck: 0 },
      { quizId: 8, questions: 1, papers: 0, average: null, dueAt: null, toCheck: 0 },
    ])
    renderAt('/admin/quizzes')

    const published = await row('Simulare EN')
    const numbers = await within(published).findByTestId('quiz-numbers')
    expect(numbers).toHaveTextContent('18 întrebări')
    expect(numbers).toHaveTextContent('24 de lucrări')
    expect(numbers).toHaveTextContent('media 7,42')
    expect(numbers).toHaveTextContent('Termen:')
    expect(within(published).getByRole('link', { name: 'Statistici' })).toHaveAttribute('href', '/admin/quizzes/7/stats')

    const draft = await row('Ciornă nouă')
    const draftNumbers = await within(draft).findByTestId('quiz-numbers')
    expect(draftNumbers).toHaveTextContent('1 întrebare')
    expect(draftNumbers).not.toHaveTextContent('media')
    expect(draftNumbers).not.toHaveTextContent('Termen')
    expect(within(draft).queryByRole('link', { name: 'Statistici' })).not.toBeInTheDocument()
  })

  it('flags a test whose marked answer looks wrong, linking to its statistics', async () => {
    api.listQuizSummaries.mockResolvedValue([
      { quizId: 7, questions: 3, papers: 6, average: 5, dueAt: null, toCheck: 1 },
      { quizId: 8, questions: 1, papers: 0, average: null, dueAt: null, toCheck: 0 },
    ])
    renderAt('/admin/quizzes')

    const flagged = await within(await row('Simulare EN')).findByTestId('quiz-to-check')
    expect(flagged).toHaveTextContent('1 răspuns de verificat')
    expect(flagged).toHaveAttribute('href', '/admin/quizzes/7/stats')
    expect(within(await row('Ciornă nouă')).queryByTestId('quiz-to-check')).not.toBeInTheDocument()
  })

  it('searches and filters the list once there are five tests', async () => {
    const user = userEvent.setup()
    api.listQuizzes.mockResolvedValue([
      { ...summary(1, 'Fracții'), schoolClassName: '7A' },
      { ...summary(2, 'Ecuații'), schoolClassName: '7A' },
      { ...summary(3, 'Procente', 'DRAFT'), schoolClassName: '8B' },
      summary(4, 'Geometrie'),
      summary(5, 'Simulare EN', 'DRAFT'),
    ])
    renderAt('/admin/quizzes')
    await screen.findByText('Fracții')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Stare' }), 'DRAFT')
    expect(screen.getAllByTestId('quiz-row')).toHaveLength(2)

    await user.selectOptions(screen.getByRole('combobox', { name: 'Clasa' }), '8B')
    expect(screen.getAllByTestId('quiz-row')).toHaveLength(1)
    expect(screen.getByText('Procente')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Șterge filtrele' }))
    await user.type(screen.getByRole('searchbox', { name: /Caută test/ }), 'ecuatii')
    expect(screen.getAllByTestId('quiz-row')).toHaveLength(1)
    expect(within(screen.getByTestId('filter-bar')).getByRole('status')).toHaveTextContent('1 din 5')
  })

  it('filters by homework and papers, and puts the tests in the order asked for', async () => {
    const user = userEvent.setup()
    api.listQuizzes.mockResolvedValue([summary(1, 'Testul 10'), summary(2, 'Testul 2'), summary(3, 'Testul 1'), summary(4, 'Alt test'), summary(5, 'Testul 3')])
    const numbers = (quizId: number, papers: number, average: number | null, dueAt: string | null, toCheck = 0) =>
      ({ quizId, questions: 3, papers, average, dueAt, toCheck })
    api.listQuizSummaries.mockResolvedValue([
      numbers(1, 4, 6.5, '2099-03-01T10:00:00Z'), numbers(2, 2, 4, '2099-02-01T10:00:00Z', 1), numbers(3, 0, null, '2020-01-01T10:00:00Z'),
      numbers(4, 0, null, null), numbers(5, 0, null, null),
    ])
    renderAt('/admin/quizzes')
    await screen.findAllByTestId('quiz-numbers')
    const titles = () => screen.getAllByTestId('quiz-row').map((r) => /Alt test|Testul \d+/.exec(r.textContent!)![0])
    const choose = (name: string, option: string) => user.selectOptions(screen.getByRole('combobox', { name }), option)

    expect(titles()).toEqual(['Alt test', 'Testul 1', 'Testul 2', 'Testul 3', 'Testul 10'])
    await choose('Ordine', 'Ordine: cele mai noi')
    expect(titles()).toEqual(['Testul 3', 'Alt test', 'Testul 1', 'Testul 2', 'Testul 10'])
    await choose('Ordine', 'Ordine: termenul temei')
    expect(titles()).toEqual(['Testul 2', 'Testul 10', 'Testul 1', 'Alt test', 'Testul 3'])
    await choose('Ordine', 'Ordine: media cea mai mică')
    expect(titles()).toEqual(['Testul 2', 'Testul 10', 'Alt test', 'Testul 1', 'Testul 3'])

    await choose('Teme și lucrări', 'Date ca temă')
    expect(titles()).toEqual(['Testul 2', 'Testul 10', 'Testul 1'])
    await choose('Teme și lucrări', 'Fără lucrări')
    expect(titles()).toEqual(['Alt test', 'Testul 1', 'Testul 3'])
    await choose('Teme și lucrări', 'Cu răspunsuri de verificat')
    expect(titles()).toEqual(['Testul 2'])
    await user.click(screen.getByRole('button', { name: 'Șterge filtrele' }))
    expect(titles()).toHaveLength(5)
    expect(screen.getByRole('combobox', { name: 'Ordine' })).toHaveValue('AVERAGE') // the order is not a filter
  })

  it('starts a long list with 30 tests and adds the others on a press; „Selectează toate” ticks them all', async () => {
    api.listQuizzes.mockResolvedValue(Array.from({ length: 65 }, (_, i) => summary(i + 1, `Testul ${i + 1}`)))
    renderAt('/admin/quizzes')
    expect(await screen.findAllByTestId('quiz-row')).toHaveLength(30)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    expect(screen.getByText('65 de teste selectate')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Arată încă (mai sunt 35)' }))
    expect(screen.getAllByTestId('quiz-row')).toHaveLength(60)
    await userEvent.click(screen.getByRole('button', { name: 'Arată încă (mai sunt 5)' }))
    expect(screen.getAllByTestId('quiz-row')).toHaveLength(65)
    expect(screen.queryByTestId('more-tests')).not.toBeInTheDocument()
  })

  it('leaves out a description several tests share, until a search may have found them by it', async () => {
    api.listQuizzes.mockResolvedValue([
      ...[1, 2, 3, 4].map((id) => ({ ...summary(id, `Testul ${id}`), description: 'Evaluare Națională' })),
      { ...summary(5, 'Testul 5'), description: 'Doar geometrie' },
    ])
    renderAt('/admin/quizzes')
    expect(await screen.findByText('Doar geometrie')).toBeInTheDocument()
    expect(screen.queryByText('Evaluare Națională')).not.toBeInTheDocument()

    await userEvent.type(screen.getByRole('searchbox', { name: /Caută test/ }), 'nationala')
    expect(screen.getAllByText('Evaluare Națională')).toHaveLength(4)
  })

  it('on a phone keeps the filters behind „Filtre”, which says how many are set', async () => {
    api.listQuizzes.mockResolvedValue([1, 2, 3, 4, 5].map((id) => summary(id, `Testul ${id}`)))
    renderAt('/admin/quizzes')
    const filters = await screen.findByRole('button', { name: 'Filtre' })
    expect(filters).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(filters)
    expect(filters).toHaveAttribute('aria-expanded', 'true')

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Stare' }), 'PUBLISHED')
    expect(screen.getByRole('button', { name: 'Filtre (1)' })).toBeInTheDocument()
  })

  it('offers no search for a short list', async () => {
    renderAt('/admin/quizzes')

    await screen.findByText('Simulare EN')
    expect(screen.queryByTestId('filter-bar')).not.toBeInTheDocument()
  })

  it('offers the other actions in the menu, deleting last', async () => {
    renderAt('/admin/quizzes')
    await userEvent.click(within(await row('Simulare EN')).getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))

    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    expect(items).toEqual(['Editează detaliile', 'Copiază', 'Mută în folder', 'Salvează ca șablon', 'Tipărește', 'Partajează cu școala', 'Pornește la clasă', 'Depublică', 'Șterge'])
  })

  it('offers to try again when the list could not load', async () => {
    api.listQuizzes.mockRejectedValue(new TypeError('Failed to fetch'))
    renderAt('/admin/quizzes')

    expect(await screen.findByTestId('error-state')).toBeInTheDocument()
    expect(screen.queryByText('Niciun test. Adaugă primul.')).not.toBeInTheDocument()
  })

  it('shows a refused action as a plain message: trying again would change nothing', async () => {
    api.deleteQuiz.mockRejectedValue(Object.assign(new Error('x'), { status: 409, body: 'Testul nu poate fi șters.' }))
    renderAt('/admin/quizzes')
    await userEvent.click(within(await row('Simulare EN')).getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Șterge' }))

    expect(await screen.findByText('Testul nu poate fi șters.')).toBeInTheDocument()
    expect(screen.queryByTestId('error-state')).not.toBeInTheDocument()
  })

  it('asks in a dialog before deleting, and deletes only on yes', async () => {
    api.deleteQuiz.mockResolvedValue(undefined)
    renderAt('/admin/quizzes')
    const open = async () => {
      await userEvent.click(within(await row('Simulare EN')).getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge' }))
      return screen.findByRole('dialog', { name: 'Ștergi testul „Simulare EN”?' })
    }

    await userEvent.click(within(await open()).getByRole('button', { name: 'Anulează' }))
    expect(api.deleteQuiz).not.toHaveBeenCalled()

    await userEvent.click(within(await open()).getByRole('button', { name: 'Șterge' }))
    await waitFor(() => expect(api.deleteQuiz).toHaveBeenCalledWith(7))
  })

  it('deletes several tests at once: tick them on the left, one question, then every one goes', async () => {
    api.deleteQuiz.mockResolvedValue(undefined)
    renderAt('/admin/quizzes')
    await row('Simulare EN')
    expect(screen.queryByRole('button', { name: /Șterge selectate/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează Simulare EN' }))
    expect(screen.getByText('1 test selectat')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    expect(screen.getByText('2 teste selectate')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Selectează Ciornă nouă' })).toBeChecked()

    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    const ask = await screen.findByRole('dialog', { name: 'Ștergi 2 teste?' })
    expect(ask).toHaveTextContent('Simulare EN')
    await userEvent.click(within(ask).getByRole('button', { name: 'Anulează' }))
    expect(api.deleteQuiz).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Ștergi 2 teste?' })).getByRole('button', { name: 'Șterge' }))
    await waitFor(() => expect(api.deleteQuiz).toHaveBeenCalledWith(8))
    expect(api.deleteQuiz).toHaveBeenCalledWith(7)
    await waitFor(() => expect(screen.queryByText(/selectat/)).not.toBeInTheDocument())
  })

  it('publishes the ticked drafts at once, and keeps ticked the ones that stayed drafts, with the reason', async () => {
    api.listQuizzes.mockResolvedValue([summary(7, 'Simulare EN'), summary(8, 'Testul 1', 'DRAFT'),
      { ...summary(9, 'Testul 2', 'DRAFT'), maxAttempts: 3, schoolClassId: 8, schoolClassName: 'Clasa a 8-a' }])
    api.publishQuizzes.mockResolvedValue({ published: 1, notPublished: [{ id: 9, title: 'Testul 2', reason: 'Grila 3 nu are răspunsul corect.' }] })
    renderAt('/admin/quizzes')
    await row('Simulare EN')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează Simulare EN' }))
    expect(screen.queryByRole('button', { name: 'Publică selectate' })).not.toBeInTheDocument() // published already
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))

    await userEvent.click(screen.getByRole('button', { name: 'Publică selectate' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publici 2 ciorne?' })
    expect(within(dialog).getByLabelText('Clasa testelor care nu au una (1)')).toBeRequired()
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Clasa testelor/), 'Clasa a 8-a')
    expect(within(dialog).getByLabelText('Încercări la testele fără limită (1)')).toHaveValue('1')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publică' }))

    expect(api.publishQuizzes).toHaveBeenCalledWith([8, 9], 1, 8)
    expect(await screen.findByText(/1 test publicat\./)).toBeInTheDocument()
    expect(screen.getByText('„Testul 2” a rămas ciornă: Grila 3 nu are răspunsul corect.')).toBeInTheDocument()
    expect(screen.getByText('1 test selectat')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Selectează Testul 2' })).toBeChecked()
  })

  it('says what no limit on attempts means, and leaves it when asked', async () => {
    api.publishQuizzes.mockResolvedValue({ published: 1, notPublished: [] })
    renderAt('/admin/quizzes')
    await row('Ciornă nouă')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează Ciornă nouă' }))
    await userEvent.click(screen.getByRole('button', { name: 'Publică selectate' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publici 1 ciornă?' })
    await userEvent.selectOptions(within(dialog).getByLabelText(/Încercări/), 'încercări nelimitate')
    expect(dialog).toHaveTextContent('poate da testul din nou, știind răspunsurile')
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Clasa testelor/), 'Toți elevii')
    expect(dialog).toHaveTextContent('Le vede orice elev activ, din orice clasă.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publică' }))
    await waitFor(() => expect(api.publishQuizzes).toHaveBeenCalledWith([8], null, null))
  })

  it('saves the ticked tests as templates, ten at a time; a refused one stays ticked, with the reason', async () => {
    const many = Array.from({ length: 12 }, (_, i) => summary(20 + i, `Testul ${i + 1}`, 'DRAFT'))
    api.listQuizzes.mockResolvedValue(many)
    api.saveQuizzesAsTemplates.mockReset()
      .mockResolvedValueOnce({ saved: [101, 102, 103, 104, 105, 106, 107, 108, 109, 110], refused: [] })
      .mockResolvedValueOnce({ saved: [111], refused: [{ id: 31, title: 'Testul 12', reason: 'Testul nu are nicio întrebare.' }] })
    renderAt('/admin/quizzes')
    await row('Testul 1')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvează ca șabloane' }))
    const dialog = await screen.findByRole('dialog', { name: 'Salvezi 12 teste ca șabloane?' })
    expect(dialog).toHaveTextContent('salvează doar teste pe care le-ai verificat')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

    expect(await screen.findByText('„Testul 12” nu s-a salvat: Testul nu are nicio întrebare.')).toBeInTheDocument()
    expect(api.saveQuizzesAsTemplates.mock.calls.map(([ids]) => ids.length)).toEqual([10, 2])
    expect(screen.getByText('1 test selectat')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Selectează Testul 12' })).toBeChecked()
  })

  it('a break while saving templates says how many are left, and keeps those ticked', async () => {
    api.listQuizzes.mockResolvedValue(Array.from({ length: 12 }, (_, i) => summary(20 + i, `Testul ${i + 1}`, 'DRAFT')))
    api.saveQuizzesAsTemplates.mockReset()
      .mockResolvedValueOnce({ saved: [101], refused: [] }).mockRejectedValueOnce(new Error('Nu ai internet.'))
    renderAt('/admin/quizzes')
    await row('Testul 1')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvează ca șabloane' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Salvează' }))
    expect(await screen.findByText('Nu ai internet. 2 teste au rămas nesalvate.')).toBeInTheDocument()
    expect(screen.getByText('2 teste selectate')).toBeInTheDocument()
  })

  it("shows a differentiated homework's tests (one per student) as one row, whose box ticks them all", async () => {
    api.deleteQuiz.mockResolvedValue(undefined)
    api.listQuizzes.mockResolvedValue([summary(7, 'Simulare EN'), summary(21, 'Temă pe A3'), summary(22, 'Temă pe A3'),
      summary(8, 'Ciornă nouă', 'DRAFT'), summary(23, 'Temă pe A3')])
    api.listDifferentiated.mockResolvedValue([{ id: 5, title: 'Temă pe A3', classId: 8, className: 'Clasa a 8-a',
      dueAt: '2026-12-20T18:00:00Z', students: 3, handedIn: 0, assignmentIds: [31, 32, 33], quizIds: [21, 22, 23] }])
    renderAt('/admin/quizzes')

    const group = await screen.findByTestId('quiz-group-row')
    expect(screen.getAllByTestId('quiz-row')).toHaveLength(2)
    expect(group).toHaveTextContent('Diferențiată · 3 elevi')
    expect(within(group).getByRole('link', { name: 'Rezultate pe niveluri' })).toHaveAttribute('href', '/admin/teme-diferentiate/5')
    // one row in its place by name: after Ciornă nouă and Simulare EN
    const titles = screen.getAllByRole('listitem').map((r) => r.textContent ?? '')
    expect(titles.findIndex((t) => t.includes('Temă pe A3'))).toBe(2)

    await userEvent.click(within(group).getByRole('checkbox', { name: 'Selectează testele temei Temă pe A3' }))
    expect(screen.getByText('3 teste selectate')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Ștergi 3 teste?' })).getByRole('button', { name: 'Șterge' }))
    await waitFor(() => expect(api.deleteQuiz).toHaveBeenCalledTimes(3))
    expect(api.deleteQuiz.mock.calls.map(([id]) => id).sort()).toEqual([21, 22, 23])
  })

  describe('folders', () => {
    const ART = { id: 1, name: 'Editura Art', parentId: null }
    const YEAR = { id: 2, name: '2026', parentId: 1 }
    const BOOKLET = { id: 3, name: 'Booklet', parentId: null }
    const rows = () => screen.queryAllByTestId('quiz-row').map((r) => within(r).getAllByRole('link')[0].textContent)
    const folderRows = () => screen.queryAllByTestId('folder-row').map((r) => r.textContent)
    const menuOf = async (folder: string, item: string) => {
      await userEvent.click(screen.getByRole('button', { name: `Mai multe acțiuni pentru folderul ${folder}` }))
      await userEvent.click(await screen.findByRole('menuitem', { name: item }))
    }

    beforeEach(() => {
      api.listQuizzes.mockResolvedValue([1, 2, 3, 4, 5].map((n) => summary(n, `Testul ${n}`, n === 5 ? 'DRAFT' : 'PUBLISHED')))
      api.listQuizFolders.mockResolvedValue({ folders: [BOOKLET, ART, YEAR], tests: [{ quizId: 1, folderId: 1 }, { quizId: 2, folderId: 2 }] })
      api.placeQuizzes.mockResolvedValue(undefined)
      api.addQuizFolder.mockImplementation(async (input) => ({ id: 9, ...input }))
      api.updateQuizFolder.mockResolvedValue(undefined)
      api.deleteQuizFolder.mockResolvedValue(undefined)
    })

    it('shows the folders with what they hold, opens them one in another, and goes back by the trail', async () => {
      renderAt('/admin/quizzes')
      await screen.findAllByTestId('folder-row')
      expect(folderRows()).toEqual(['Booklet0 teste', 'Editura Art2 teste · 1 folder'].map((t) => expect.stringContaining(t)))
      expect(rows()).toEqual(['Testul 3', 'Testul 4', 'Testul 5'])

      await userEvent.click(screen.getByRole('link', { name: 'Editura Art' }))
      expect(screen.getByRole('heading', { level: 1, name: 'Editura Art' })).toBeInTheDocument()
      expect(rows()).toEqual(['Testul 1'])
      await userEvent.click(screen.getByRole('link', { name: '2026' }))
      expect(rows()).toEqual(['Testul 2'])
      await userEvent.click(within(screen.getByRole('navigation', { name: 'Unde ești' })).getByRole('link', { name: 'Editura Art' }))
      expect(rows()).toEqual(['Testul 1'])
      await userEvent.click(within(screen.getByRole('navigation', { name: 'Unde ești' })).getByRole('link', { name: 'Teste' }))
      await userEvent.click(screen.getByRole('link', { name: 'Booklet' }))
      expect(screen.getByText('Folderul e gol.')).toBeInTheDocument()
    })

    it('searches in all the folders, and says where each test was found', async () => {
      renderAt('/admin/quizzes')
      await screen.findAllByTestId('folder-row')
      const search = screen.getByRole('searchbox', { name: 'Caută test sau clasă' })
      await userEvent.type(search, 'testul 2')
      expect(rows()).toEqual(['Testul 2'])
      expect(screen.getByTestId('quiz-audience')).toHaveTextContent('în Editura Art / 2026')
      expect(screen.getByText('1 din 5')).toBeInTheDocument()
      await userEvent.clear(search)
      await userEvent.type(search, '2026') // a folder's name finds the folder
      expect(folderRows()).toEqual([expect.stringContaining('în Editura Art · 1 test')])
      expect(screen.queryByTestId('no-matches')).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('link', { name: '2026' })) // opened whole, without the search
      expect(rows()).toEqual(['Testul 2'])
      await userEvent.click(within(screen.getByRole('navigation', { name: 'Unde ești' })).getByRole('link', { name: 'Teste' }))
      expect(rows()).toEqual(['Testul 3', 'Testul 4', 'Testul 5'])
    })

    it('filters the folders too: one stays while it holds a test that fits, and opens with the filter on', async () => {
      api.listQuizSummaries.mockResolvedValue([{ quizId: 2, questions: 3, papers: 1, average: 5, dueAt: null, toCheck: 0 }])
      renderAt('/admin/quizzes')
      await screen.findAllByTestId('folder-row')
      const use = () => screen.getByRole('combobox', { name: 'Teme și lucrări' })
      await userEvent.selectOptions(use(), 'PAPERS')
      expect(folderRows()).toEqual([expect.stringContaining('Editura Art1 din 2 teste · 1 folder')])
      expect(rows()).toEqual([])
      expect(screen.getByText('1 din 5')).toBeInTheDocument()
      expect(screen.queryByTestId('no-matches')).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('link', { name: 'Editura Art' }))
      expect(use()).toHaveValue('PAPERS')
      expect(folderRows()).toEqual([expect.stringContaining('20261 din 1 test')])
      expect(rows()).toEqual([])
      await userEvent.selectOptions(use(), 'TO_CHECK')
      expect(screen.getByTestId('no-matches')).toBeInTheDocument()
      await userEvent.click(screen.getAllByRole('button', { name: 'Șterge filtrele' })[0])
      expect(rows()).toEqual(['Testul 1'])
    })

    it('puts the folders in the order chosen for the tests', async () => {
      const numbers = (quizId: number, average: number, dueAt: string) => ({ quizId, questions: 3, papers: 1, average, dueAt, toCheck: 0 })
      api.listQuizFolders.mockResolvedValue({ folders: [BOOKLET, ART, YEAR, { id: 4, name: 'Zoe', parentId: null }],
        tests: [{ quizId: 1, folderId: 3 }, { quizId: 2, folderId: 2 }] })
      api.listQuizSummaries.mockResolvedValue([numbers(1, 3, '2099-03-01T10:00:00Z'), numbers(2, 6, '2099-02-01T10:00:00Z')])
      renderAt('/admin/quizzes')
      await screen.findAllByTestId('folder-row')
      const names = () => screen.getAllByTestId('folder-row').map((r) => within(r).getByRole('link').textContent)
      const choose = (order: string) => userEvent.selectOptions(screen.getByRole('combobox', { name: 'Ordine' }), order)
      expect(names()).toEqual(['Booklet', 'Editura Art', 'Zoe'])
      await choose('NEWEST')
      expect(names()).toEqual(['Zoe', 'Booklet', 'Editura Art'])
      await choose('DUE') // by the first deadline of a test in it, in its own folders too; an empty one last
      expect(names()).toEqual(['Editura Art', 'Booklet', 'Zoe'])
      await choose('AVERAGE')
      expect(names()).toEqual(['Booklet', 'Editura Art', 'Zoe'])
    })

    it('moves the ticked tests into a folder made on the spot, and back with „Anulează”', async () => {
      renderAt('/admin/quizzes')
      await screen.findAllByTestId('folder-row')
      await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
      await userEvent.click(screen.getByRole('button', { name: 'Mută în folder' }))
      const dialog = await screen.findByRole('dialog', { name: 'Muți 3 teste' })
      expect(within(dialog).getAllByRole('option').map((o) => o.textContent)).toEqual(['Alege folderul…', 'Booklet', 'Editura Art',
        'Editura Art / 2026', 'Folder nou…', 'Pe pagina Teste, în niciun folder'])
      await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Unde' }), 'Folder nou…')
      await userEvent.type(within(dialog).getByRole('textbox', { name: 'Numele folderului' }), 'Paralela 45')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Mută' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(api.addQuizFolder).toHaveBeenCalledWith({ name: 'Paralela 45', parentId: null })
      expect(api.placeQuizzes).toHaveBeenCalledWith([3, 4, 5], 9)
      const said = readToasts().at(-1)!
      expect(said.message).toBe('3 teste mutate în „Paralela 45”.')
      said.action!.onClick()
      await waitFor(() => expect(api.placeQuizzes).toHaveBeenLastCalledWith([3, 4, 5], null))
    })

    it('makes, renames, moves and deletes a folder; what is in it stays', async () => {
      renderAt('/admin/quizzes?folder=1')
      await screen.findByRole('heading', { level: 1, name: 'Editura Art' })
      await userEvent.click(screen.getByRole('button', { name: 'Folder nou' }))
      await userEvent.type(screen.getByRole('textbox', { name: 'Numele folderului' }), '2027')
      api.addQuizFolder.mockRejectedValueOnce(new Error('Ai deja aici un folder „2027”.'))
      await userEvent.click(screen.getByRole('button', { name: 'Creează' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Ai deja aici un folder')
      await userEvent.click(screen.getByRole('button', { name: 'Creează' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(api.addQuizFolder).toHaveBeenLastCalledWith({ name: '2027', parentId: 1 })

      await menuOf('2026', 'Redenumește')
      const name = await screen.findByRole('textbox', { name: 'Numele folderului' })
      await userEvent.clear(name)
      await userEvent.type(name, 'Anul 2026')
      await userEvent.click(screen.getByRole('button', { name: 'Salvează' }))
      await waitFor(() => expect(api.updateQuizFolder).toHaveBeenLastCalledWith(2, { name: 'Anul 2026', parentId: 1 }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      await menuOf('2026', 'Mută în alt folder')
      const places = await screen.findByRole('combobox', { name: 'Unde' })
      expect(within(places).queryByRole('option', { name: 'Editura Art / 2026' })).not.toBeInTheDocument() // not into itself
      await userEvent.selectOptions(places, 'Booklet')
      await userEvent.click(screen.getByRole('button', { name: 'Mută' }))
      await waitFor(() => expect(api.updateQuizFolder).toHaveBeenLastCalledWith(2, { name: '2026', parentId: 3 }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      await menuOf('2026', 'Șterge folderul')
      const question = await screen.findByRole('dialog', { name: 'Ștergi folderul „2026”?' })
      expect(question).toHaveTextContent('Testele nu se șterg')
      expect(question).toHaveTextContent('trece în „Editura Art”')
      await userEvent.click(within(question).getByRole('button', { name: 'Șterge folderul' }))
      await waitFor(() => expect(api.deleteQuizFolder).toHaveBeenCalledWith(2))
      expect(api.deleteQuiz).not.toHaveBeenCalled()
    })

    it('puts a new test in the open folder, a copy next to its original, and shows the folder above a test', async () => {
      api.createQuiz.mockResolvedValue(summary(30, 'Nou', 'DRAFT'))
      const { unmount } = renderAt('/admin/quizzes?folder=2')
      await screen.findByRole('heading', { level: 1, name: '2026' })
      await newBlankTest()
      const form = await screen.findByRole('dialog', { name: 'Adaugă test' })
      await userEvent.type(within(form).getByLabelText('Titlu'), 'Nou')
      await userEvent.click(within(form).getByRole('button', { name: 'Salvează' }))
      await waitFor(() => expect(api.placeQuizzes).toHaveBeenCalledWith([30], 2))
      unmount()

      api.copyQuiz.mockResolvedValue(summary(31, 'Testul 1 (copie)', 'DRAFT'))
      api.getQuiz.mockResolvedValue(detail({ id: 2, title: 'Testul 2' }))
      renderAt('/admin/quizzes/2')
      const trail = await screen.findByRole('navigation', { name: 'Unde ești' })
      await waitFor(() => expect(trail).toHaveTextContent('Teste/Editura Art/2026/Testul 2'))
    })

    it('is the plain long list when the server does not answer about folders', async () => {
      api.listQuizFolders.mockRejectedValue(new Error('404'))
      renderAt('/admin/quizzes')
      await waitFor(() => expect(rows()).toHaveLength(5), { timeout: 4000 })
      expect(screen.queryByRole('button', { name: 'Folder nou' })).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
      expect(screen.queryByRole('button', { name: 'Mută în folder' })).not.toBeInTheDocument()
    })
  })

  describe('the tests of a class in the archive', () => {
    const old = (id: number, title: string, status: QuizSummary['status'] = 'PUBLISHED'): QuizSummary => ({
      ...summary(id, title, status), schoolClassId: 5, schoolClassName: '8A (2025–2026)', classArchived: true,
    })

    it('wait behind „Arată-le”, and can only be copied', async () => {
      api.listQuizzes.mockResolvedValue([summary(7, 'Simulare EN'), old(17, 'Teză veche')])
      api.copyQuiz.mockResolvedValue(old(18, 'Teză veche (copie)', 'DRAFT'))
      renderAt('/admin/quizzes')
      await row('Simulare EN')
      expect(screen.queryByText('Teză veche')).not.toBeInTheDocument()
      expect(screen.getByTestId('archived-tests')).toHaveTextContent('Testele claselor din arhivă (1) nu apar aici.')

      await userEvent.click(screen.getByRole('button', { name: 'Arată-le' }))
      const teza = await row('Teză veche')
      expect(teza).toHaveTextContent('Clasa: 8A (2025–2026) · în arhivă')
      expect(within(teza).queryByRole('link', { name: 'Dă ca temă' })).not.toBeInTheDocument()
      await userEvent.click(within(teza).getByRole('button', { name: 'Mai multe acțiuni pentru Teză veche' }))
      const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
      expect(items).not.toContain('Tipărește')
      expect(items).not.toContain('Pornește la clasă')
      expect(items).toContain('Salvează ca șablon')
      await userEvent.keyboard('{Escape}')

      await userEvent.click(within(await row('Teză veche')).getByRole('button', { name: 'Copiază' }))
      await waitFor(() => expect(api.copyQuiz).toHaveBeenCalledWith(17))
      expect(await screen.findByTestId('where')).toHaveTextContent('/admin/quizzes/18')
    })

    it('hide again with one click; a teacher with only such tests is told where they are', async () => {
      api.listQuizzes.mockResolvedValue([old(17, 'Teză veche')])
      renderAt('/admin/quizzes')
      expect(await screen.findByText('Niciun test încă.')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Arată-le' }))
      expect(await row('Teză veche')).toBeDefined()
      await userEvent.click(screen.getByRole('button', { name: 'Ascunde-le' }))
      expect(screen.queryByTestId('quiz-row')).not.toBeInTheDocument()
    })

    it('a draft among them asks for its new class first, not for „Publică”', async () => {
      api.listQuizzes.mockResolvedValue([old(7, 'Teză (copie)', 'DRAFT')])
      api.getQuiz.mockResolvedValue(detail({ status: 'DRAFT' }))
      api.updateQuiz.mockResolvedValue(summary(7, 'Teză (copie)', 'DRAFT'))
      renderAt('/admin/quizzes/7')
      const notice = await screen.findByTestId('quiz-archived')
      expect(notice).toHaveTextContent('Testul e al clasei „8A (2025–2026)”, care e în arhivă. Ca să-l dai, alege-i altă clasă.')
      expect(screen.queryByRole('button', { name: 'Publică' })).not.toBeInTheDocument()

      await userEvent.click(within(notice).getByRole('button', { name: 'Alege clasa' }))
      const dialog = await screen.findByRole('dialog', { name: 'Editează testul' })
      const choice = within(dialog).getByLabelText('Pentru clasa')
      expect(choice).toHaveDisplayValue('8A (2025–2026) · în arhivă')
      await userEvent.selectOptions(choice, 'Clasa a 8-a')
      api.listQuizzes.mockResolvedValue([{ ...summary(7, 'Teză (copie)', 'DRAFT'), schoolClassId: 8, schoolClassName: 'Clasa a 8-a' }])
      await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

      await waitFor(() => expect(api.updateQuiz).toHaveBeenCalledWith(7, expect.objectContaining({ schoolClassId: 8 })))
      expect(await screen.findByRole('button', { name: 'Publică' })).toBeInTheDocument()
      expect(screen.queryByTestId('quiz-archived')).not.toBeInTheDocument()
    })

    it('one students took is copied from its own page', async () => {
      api.listQuizzes.mockResolvedValue([old(7, 'Teză')])
      api.getQuiz.mockResolvedValue(detail({ taken: true }))
      api.copyQuiz.mockResolvedValue(summary(18, 'Teză (copie)', 'DRAFT'))
      renderAt('/admin/quizzes/7')
      const notice = await screen.findByTestId('quiz-archived')
      expect(notice).toHaveTextContent('Elevii l-au dat deja')
      expect(screen.queryByTestId('quiz-taken')).not.toBeInTheDocument() // one notice, not two
      await userEvent.click(within(notice).getByRole('button', { name: 'Copiază și editează' }))
      await waitFor(() => expect(api.copyQuiz).toHaveBeenCalledWith(7))
    })
  })

  it('in a bulk delete, tests students handed in lose their grades only after a second, explicit yes', async () => {
    const { ApiError } = await import('@/lib/api')
    api.deleteQuiz.mockImplementation(async (id: number, withResults?: boolean) => {
      if (id === 7 && !withResults) {
        throw new ApiError(409, 'Testul nu poate fi șters.', new Headers({ 'X-Handed-In-Attempts': '3' }))
      }
    })
    renderAt('/admin/quizzes')
    await row('Simulare EN')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Ștergi 2 teste?' })).getByRole('button', { name: 'Șterge' }))

    const second = await screen.findByRole('dialog', { name: 'Ștergi și testele predate, cu tot cu note?' })
    expect(second).toHaveTextContent('Simulare EN')
    expect(second).toHaveTextContent('3 încercări')
    expect(api.deleteQuiz).toHaveBeenCalledWith(8)
    expect(api.deleteQuiz).not.toHaveBeenCalledWith(7, true)
    await userEvent.click(within(second).getByRole('button', { name: 'Șterge și notele' }))
    await waitFor(() => expect(api.deleteQuiz).toHaveBeenCalledWith(7, true))
    expect(screen.queryByText('Testul nu poate fi șters.')).not.toBeInTheDocument()
  })

  it('in a bulk delete, a test students are writing is unpublished and deleted only after its own yes', async () => {
    const { ApiError } = await import('@/lib/api')
    let published = true
    api.setQuizPublished.mockImplementation(async () => { published = false; return summary(7, 'Simulare EN', 'DRAFT') })
    api.deleteQuiz.mockImplementation(async (id: number) => {
      if (id === 7 && published) {
        throw new ApiError(409, 'Testul nu poate fi șters acum.', new Headers({ 'X-Attempts-In-Progress': '2' }))
      }
    })
    renderAt('/admin/quizzes')
    await row('Simulare EN')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    await userEvent.click(screen.getByRole('button', { name: 'Șterge selectate' }))
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Ștergi 2 teste?' })).getByRole('button', { name: 'Șterge' }))

    const writing = await screen.findByRole('dialog', { name: 'Elevii lucrează acum la 1 test. Îl depublic și îl șterg?' })
    expect(writing).toHaveTextContent('Simulare EN')
    expect(writing).toHaveTextContent('2 încercări începute')
    expect(api.setQuizPublished).not.toHaveBeenCalled()
    await userEvent.click(within(writing).getByRole('button', { name: 'Depublică și șterge' }))
    await waitFor(() => expect(api.deleteQuiz).toHaveBeenCalledTimes(3))
    expect(api.setQuizPublished).toHaveBeenCalledWith(7, false)
    expect(screen.queryByText('Testul nu poate fi șters acum.')).not.toBeInTheDocument()
  })

  it('a test students handed in is deleted with its grades only after a second, explicit yes', async () => {
    const { ApiError } = await import('@/lib/api')
    api.deleteQuiz.mockImplementation(async (_id: number, withResults?: boolean) => {
      if (!withResults) {
        throw new ApiError(409, 'Testul nu poate fi șters.', new Headers({ 'X-Handed-In-Attempts': '3' }))
      }
    })
    renderAt('/admin/quizzes')
    const askTwice = async () => {
      await userEvent.click(within(await row('Simulare EN')).getByRole('button', { name: 'Mai multe acțiuni pentru Simulare EN' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Șterge' }))
      return screen.findByRole('dialog', { name: 'Ștergi testul „Simulare EN” cu tot cu note?' })
    }

    const second = await askTwice()
    expect(second).toHaveTextContent('3 încercări')
    await userEvent.click(within(second).getByRole('button', { name: 'Anulează' }))
    expect(api.deleteQuiz).not.toHaveBeenCalledWith(7, true)

    await userEvent.click(within(await askTwice()).getByRole('button', { name: 'Șterge și notele' }))
    await waitFor(() => expect(api.deleteQuiz).toHaveBeenCalledWith(7, true))
    expect(screen.queryByText('Testul nu poate fi șters.')).not.toBeInTheDocument()
  })

  it('opens the editor at its own address', async () => {
    renderAt('/admin/quizzes')
    await userEvent.click(within(await row('Simulare EN')).getByRole('link', { name: 'Simulare EN' }))

    expect(await screen.findByText('Cât face 2+2?')).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/quizzes/7')
  })

  it('loads the editor straight from the address, so refresh and Back work', async () => {
    renderAt('/admin/quizzes/7')

    expect(await screen.findByRole('heading', { level: 1, name: 'Simulare EN' })).toBeInTheDocument()
    expect(api.getQuiz).toHaveBeenCalledWith(7)
    const trail = screen.getByRole('navigation', { name: 'Unde ești' })
    expect(within(trail).getByRole('link', { name: 'Teste' })).toHaveAttribute('href', '/admin/quizzes')
  })

  it('says so when the quiz in the address does not exist', async () => {
    const { ApiError } = await import('@/lib/api')
    api.getQuiz.mockRejectedValue(new ApiError(404, 'Quiz 99 not found'))
    renderAt('/admin/quizzes/99')

    expect(await screen.findByText('Quiz 99 not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Înapoi la teste' })).toHaveAttribute('href', '/admin/quizzes')
  })

  it('deletes an item at once and "Anulează" brings it back', async () => {
    api.deleteQuizItem.mockResolvedValue(undefined)
    api.restoreQuizItem.mockResolvedValue(undefined)
    clearToasts()
    renderAt('/admin/quizzes/7')
    await screen.findByText('Cât face 2+2?')

    expect(screen.queryByRole('button', { name: 'Șterge întrebarea 1' })).not.toBeInTheDocument() // not next to Editează
    await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru întrebarea 1' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge întrebarea' }))

    expect(screen.queryByRole('dialog', { name: /Ștergi întrebarea/ })).not.toBeInTheDocument()
    await waitFor(() => expect(api.deleteQuizItem).toHaveBeenCalledWith(70))
    const shown = await waitFor(() => {
      const t = readToasts().find((x) => x.message === 'Întrebarea 1 a fost ștearsă.')
      expect(t).toBeDefined()
      return t!
    })
    shown.action?.onClick()
    await waitFor(() => expect(api.restoreQuizItem).toHaveBeenCalledWith(70))
  })
})

describe('AdminQuizzesPage — chapter tag', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listQuizzes.mockResolvedValue([])
    api.listQuizSummaries.mockResolvedValue([])
    api.listClasses.mockResolvedValue([
      { id: 8, name: 'Clasa a 8-a', description: null },
      { id: 9, name: 'Clasa a 9-a', description: null },
    ])
    api.listChapterOptions.mockResolvedValue([
      { id: 1, title: 'Fracții', bookId: 1, bookTitle: 'Algebra', schoolClassId: 8, schoolClassName: 'Clasa a 8-a' },
      { id: 3, title: 'Funcții', bookId: 2, bookTitle: 'Analiză', schoolClassId: 9, schoolClassName: 'Clasa a 9-a' },
    ])
    api.createQuiz.mockResolvedValue({ ...summary(20, 'Nou'), status: 'DRAFT' })
    api.getQuiz.mockResolvedValue(detail({ id: 20, title: 'Nou', items: [] }))
    api.getAiImportSettings.mockResolvedValue({ enabled: false, maxPages: 0, dailyPageLimit: 0, pagesUsedToday: 0 })
    api.getAiGradingSettings.mockResolvedValue({ enabled: false, baremMaxPages: 0, baremDailyPageLimit: 0, baremPagesUsedToday: 0 })
  })

  it("offers only the chosen class's chapters and sends the one picked", async () => {
    renderAt('/admin/quizzes')
    await newBlankTest()
    const dialog = await screen.findByRole('dialog')

    await userEvent.type(within(dialog).getByLabelText('Titlu'), 'Nou')
    await userEvent.selectOptions(within(dialog).getByLabelText('Pentru clasa'), '8')
    const chapter = within(dialog).getByLabelText('Capitol (pentru harta pe capitole)')
    const offered = within(chapter).getAllByRole('option').map((o) => o.textContent)
    expect(offered).toContain('Fracții')
    expect(offered).not.toContain('Funcții')
    await userEvent.selectOptions(chapter, '1')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

    await waitFor(() => expect(api.createQuiz).toHaveBeenCalledWith(expect.objectContaining({ schoolClassId: 8, chapterId: 1 })))
  })
})
