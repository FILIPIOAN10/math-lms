import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminLessonDrawingsPage } from '@/pages/AdminLessonDrawingsPage'
import { ApiError, type ChapterDrawings, type LessonDrawing } from '@/lib/api'
import { queryKeys } from '@/lib/queryKeys'
import { axeViolations } from '@/test/axe'
import { renderWithQuery } from '@/test/query'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ listLessonDrawings: vi.fn(), decideLessonDrawing: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const WHEN = '2026-12-20T10:00:00Z'

const drawing = (id: number, description: string, over: Partial<LessonDrawing> = {}): LessonDrawing => ({
  id, photoId: 70, page: 1, bookPage: 144, number: id % 10, description, status: 'PENDING', decidedAt: null, decidedBy: null, ...over,
})

const lists = (): ChapterDrawings[] => [
  { chapterId: 1, code: 'A1', title: 'Ordinea operațiilor', drawings: [drawing(11, 'Axa', { status: 'APPROVED' })] },
  {
    chapterId: 2, code: 'G5', title: 'Triunghiul', drawings: [
      drawing(21, 'Triunghiul ABC'),
      drawing(22, 'Aprobat mai demult', { status: 'APPROVED', decidedAt: WHEN, decidedBy: 'Prof Ion' }),
      drawing(23, 'Înălțimea AD', { photoId: 71, page: 2, bookPage: 145 }),
      drawing(24, 'Mediana AM', { photoId: 71, page: 2, bookPage: 145 }),
    ],
  },
  { chapterId: 3, code: 'G6', title: 'Cercul', drawings: [drawing(31, 'Cercul de centru O', { photoId: 72, bookPage: null })] },
]

function Address() {
  const { pathname, search } = useLocation()
  return <p data-testid="address">{pathname + search}</p>
}

function renderPage(url = '/admin/en-chapters/desene') {
  return renderWithQuery(
    <MemoryRouter initialEntries={[url]}>
      <Address />
      <Routes>
        <Route path="/admin/en-chapters/desene" element={<AdminLessonDrawingsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const drawn = () => screen.getByTestId('lesson-drawing')
const bookPage = () => screen.getByTestId('book-page')
const good = () => screen.getByRole('button', { name: 'E bun' })
const bad = () => screen.getByRole('button', { name: 'Nu' })
/** jsdom loads no pictures: say they arrived. */
function picturesArrive() {
  fireEvent.load(bookPage())
  fireEvent.load(drawn())
}
const later = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
/** The drawing on screen, with both its pictures there long enough to have been looked at. */
async function lookAt(description: string) {
  await waitFor(() => expect(drawn()).toHaveAttribute('alt', description))
  picturesArrive()
  later(500)
}
const press = (key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(document.body, { key, ...init })

describe('AdminLessonDrawingsPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listLessonDrawings.mockResolvedValue(lists())
    api.decideLessonDrawing.mockImplementation(async (chapterId: number, id: number, approved: boolean) => ({
      ...lists().find((c) => c.chapterId === chapterId)!.drawings.find((d) => d.id === id)!,
      status: approved ? 'APPROVED' : 'REJECTED', decidedAt: '2026-12-23T09:00:00Z', decidedBy: 'Prof',
    }))
  })
  afterEach(() => { vi.useRealTimers() })

  it('opens on the first chapter with drawings left: the book page next to the drawing, and how many are left', async () => {
    const { container } = renderPage()
    expect(screen.getAllByTestId('skeleton-card').length).toBeGreaterThan(0)

    expect(await screen.findByRole('heading', { name: 'G5 Triunghiul', level: 2 })).toBeInTheDocument()
    expect(drawn()).toHaveAttribute('src', '/api/en-chapters/2/drawings/21')
    expect(bookPage()).toHaveAttribute('src', '/api/en-chapters/2/photos/70')
    expect(screen.getByText('Triunghiul ABC')).toBeInTheDocument()
    expect(screen.getByText('Pagina 144 din carte, figura 1')).toBeInTheDocument()
    expect(screen.getByText('Desenul 1 din 3')).toBeInTheDocument()

    expect(screen.getByText('Au rămas 4 desene')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Desene hotărâte de tine' })).toHaveAttribute('aria-valuetext', '1 din 5')
    const chapters = within(screen.getByRole('navigation', { name: 'Capitole' }))
    expect(chapters.getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual([
      'A1 Ordinea operațiilor: gata', 'G5 Triunghiul: 3 desene rămase', 'G6 Cercul: 1 desen rămas',
    ])
    expect(chapters.getByRole('link', { current: true })).toHaveTextContent('G5')
    picturesArrive()
    expect(await axeViolations(container)).toEqual([])
  })

  it('waits for both pictures before an answer: nobody approves what they have not seen', async () => {
    renderPage()
    await screen.findByTestId('lesson-drawing')
    expect(good()).toHaveAttribute('aria-disabled', 'true')
    press('b')
    fireEvent.load(drawn())
    expect(good()).toHaveAttribute('aria-disabled', 'true')
    expect(bad()).toHaveAttribute('aria-disabled', 'true')
    press('n')
    fireEvent.click(good())
    fireEvent.load(bookPage())
    later(500)
    expect(good()).not.toHaveAttribute('aria-disabled')
    expect(bad()).not.toHaveAttribute('aria-disabled')
    expect(api.decideLessonDrawing).not.toHaveBeenCalled()
  })

  it('takes a double click for one answer: its second half says nothing about the next drawing', async () => {
    renderPage()
    await lookAt('Triunghiul ABC')
    fireEvent.click(good())
    await waitFor(() => expect(drawn()).toHaveAttribute('alt', 'Înălțimea AD'))
    picturesArrive()  // asked for beforehand, the next pair is there at once
    later(300)
    fireEvent.click(good())
    press('b')
    expect(good()).toHaveAttribute('aria-disabled', 'true')
    expect(api.decideLessonDrawing).toHaveBeenCalledTimes(1)
    expect(drawn()).toHaveAttribute('alt', 'Înălțimea AD')

    later(200)
    fireEvent.click(good())
    await waitFor(() => expect(api.decideLessonDrawing).toHaveBeenLastCalledWith(2, 23, true))
  })

  it('"E bun" and "Nu" save the answer, bring the next drawing and count down', async () => {
    const { client } = renderPage()
    client.setQueryData(queryKeys.chapters.enLesson(2), { published: true })
    await lookAt('Triunghiul ABC')

    fireEvent.click(good())
    await waitFor(() => expect(api.decideLessonDrawing).toHaveBeenCalledWith(2, 21, true))
    await lookAt('Înălțimea AD')
    expect(screen.getByText('Au rămas 3 desene')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'G5 Triunghiul: 2 desene rămase' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Aprobat: Triunghiul ABC')
    // the chapter's lesson, if it was read before, is asked for again with the drawing in it
    expect(client.getQueryState(queryKeys.chapters.enLesson(2))?.isInvalidated).toBe(true)

    fireEvent.click(bad())
    await waitFor(() => expect(api.decideLessonDrawing).toHaveBeenLastCalledWith(2, 23, false))
    await lookAt('Mediana AM')
    expect(screen.getByRole('status')).toHaveTextContent('Respins: Înălțimea AD')
    expect(api.listLessonDrawings).toHaveBeenCalledTimes(1)
  })

  it('works from the keyboard: B, N, and the arrows to go back and change an answer or to leave one for later', async () => {
    renderPage()
    await lookAt('Triunghiul ABC')
    press('b')
    await lookAt('Înălțimea AD')
    expect(api.decideLessonDrawing).toHaveBeenLastCalledWith(2, 21, true)

    press('ArrowLeft')
    await lookAt('Triunghiul ABC')
    expect(screen.getByText('Aprobat')).toBeInTheDocument()
    press('n')
    await waitFor(() => expect(api.decideLessonDrawing).toHaveBeenLastCalledWith(2, 21, false))
    await lookAt('Înălțimea AD')

    press('ArrowRight')  // left for later
    await lookAt('Mediana AM')
    press('ArrowRight')  // the last one: nowhere further
    expect(drawn()).toHaveAttribute('alt', 'Mediana AM')
    press('b')
    await lookAt('Înălțimea AD')  // back to the one left for later
    expect(api.decideLessonDrawing).toHaveBeenCalledTimes(3)
  })

  it('does not take a held key, a browser shortcut or a key pressed over the enlarged picture for an answer', async () => {
    renderPage()
    await lookAt('Triunghiul ABC')
    press('b', { repeat: true })
    press('n', { ctrlKey: true })
    expect(good()).toHaveAttribute('aria-keyshortcuts', 'B')
    // Held down on the button itself, Enter would press it again and again.
    expect(fireEvent.keyDown(good(), { key: 'Enter', repeat: true })).toBe(false)

    fireEvent.click(bookPage())
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    press('b')
    expect(api.decideLessonDrawing).not.toHaveBeenCalled()
  })

  it('takes one answer at a time', async () => {
    let answer: (d: LessonDrawing) => void = () => undefined
    api.decideLessonDrawing.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    renderPage()
    await lookAt('Triunghiul ABC')
    press('b')
    press('b')
    press('n')
    press('ArrowRight')
    expect(api.decideLessonDrawing).toHaveBeenCalledTimes(1)
    expect(drawn()).toHaveAttribute('alt', 'Triunghiul ABC')
    await act(async () => answer(drawing(21, 'Triunghiul ABC', { status: 'APPROVED', decidedAt: WHEN, decidedBy: 'Prof' })))
    await lookAt('Înălțimea AD')
  })

  it('brings the next drawing into view after an answer: on a phone the book page is under it', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = function (this: Element) { scrolled(this.contains(screen.queryByTestId('lesson-drawing'))) }
    try {
      renderPage()
      await lookAt('Triunghiul ABC')
      expect(scrolled).not.toHaveBeenCalledWith(true)  // opening the page does not jump past its title
      press('b')
      await lookAt('Înălțimea AD')
      expect(scrolled).toHaveBeenLastCalledWith(true)
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('at the end of a chapter says what was decided and leads to the next one with drawings left', async () => {
    renderPage('/admin/en-chapters/desene?capitol=2')
    for (const [description, key] of [['Triunghiul ABC', 'b'], ['Înălțimea AD', 'n'], ['Mediana AM', 'b']]) {
      await lookAt(description)
      press(key)
    }
    expect(await screen.findByText('Gata cu G5')).toBeInTheDocument()
    expect(screen.getByText('3 desene aprobate, 1 desen respins.')).toBeInTheDocument()
    expect(screen.queryByTestId('lesson-drawing')).not.toBeInTheDocument()
    const onward = screen.getByRole('link', { name: 'Mai departe: G6 Cercul (1 desen)' })
    await waitFor(() => expect(onward).toHaveFocus())

    fireEvent.click(onward)
    await lookAt('Cercul de centru O')
    expect(screen.getByTestId('address')).toHaveTextContent('/admin/en-chapters/desene?capitol=3')
    expect(screen.getByText('Poza 1 a capitolului, figura 1')).toBeInTheDocument()
    press('b')
    expect(await screen.findByText('Ai hotărât toate desenele')).toBeInTheDocument()
    expect(screen.getByText('Nu a mai rămas niciun desen')).toBeInTheDocument()
  })

  it('goes back from the end to the last answer', async () => {
    renderPage('/admin/en-chapters/desene?capitol=3')
    await lookAt('Cercul de centru O')
    press('b')
    await screen.findByText('Gata cu G6')
    press('ArrowLeft')
    await lookAt('Cercul de centru O')
    press('n')
    await waitFor(() => expect(api.decideLessonDrawing).toHaveBeenLastCalledWith(3, 31, false))
  })

  it('opens the chapter in the address, also one with nothing left, and shows its decided drawings when asked', async () => {
    renderPage('/admin/en-chapters/desene?capitol=1')
    expect(await screen.findByText('Gata cu A1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Arată și desenele hotărâte' }))
    await lookAt('Axa')
    expect(screen.getByText('la verificarea automată')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: /^G5/ }))
    await lookAt('Triunghiul ABC')
    expect(screen.getByText('Desenul 1 din 4')).toBeInTheDocument()
    press('ArrowRight')
    await lookAt('Aprobat mai demult')
    expect(screen.getByText('de Prof Ion, 20 dec. 2026')).toBeInTheDocument()
    fireEvent.click(bad())
    await waitFor(() => expect(api.decideLessonDrawing).toHaveBeenCalledWith(2, 22, false))
    await lookAt('Înălțimea AD')
  })

  it('says when an answer was not saved and keeps the drawing on screen', async () => {
    api.decideLessonDrawing.mockRejectedValueOnce(new ApiError(500, ''))
    renderPage()
    await lookAt('Triunghiul ABC')
    fireEvent.click(good())
    expect(await screen.findByRole('alert')).toHaveTextContent('Operația a eșuat. Reîncearcă.')
    expect(drawn()).toHaveAttribute('alt', 'Triunghiul ABC')
    expect(screen.getByText('Au rămas 4 desene')).toBeInTheDocument()

    press('b')
    await lookAt('Înălțimea AD')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('asks for the list again when the drawing was replaced by a later import', async () => {
    api.decideLessonDrawing.mockRejectedValueOnce(new ApiError(404, 'No drawing with id 21'))
    renderPage()
    await lookAt('Triunghiul ABC')
    const [first, second, third] = lists()
    second.drawings[0] = drawing(41, 'Triunghiul ABC, desenat din nou')
    api.listLessonDrawings.mockResolvedValue([first, second, third])

    press('b')
    expect(await screen.findByRole('alert')).toHaveTextContent('Desenul a fost înlocuit între timp. Uită-te la cel nou.')
    await lookAt('Triunghiul ABC, desenat din nou')
  })

  it('says when a picture does not load, and tries again', async () => {
    renderPage()
    await screen.findByTestId('book-page')
    fireEvent.load(drawn())
    fireEvent.error(bookPage())
    expect(screen.getByText('Pagina din carte nu s-a încărcat.')).toBeInTheDocument()
    expect(good()).toHaveAttribute('aria-disabled', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }))
    fireEvent.load(bookPage())
    later(500)
    expect(good()).not.toHaveAttribute('aria-disabled')
  })

  it('says when there are no drawings yet, and when the list does not load', async () => {
    api.listLessonDrawings.mockResolvedValueOnce([])
    const { unmount } = renderPage()
    expect(await screen.findByTestId('empty-state')).toHaveTextContent('Niciun desen încă')
    unmount()

    api.listLessonDrawings.mockRejectedValueOnce(new ApiError(500, ''))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Operația a eșuat')
  })
})
