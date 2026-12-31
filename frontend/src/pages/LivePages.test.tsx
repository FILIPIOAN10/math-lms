import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StartLiveDialog } from '@/components/StartLiveDialog'
import type { LiveStudentState, LiveTeacherState } from '@/lib/api'
import { formatCode, joinUrl, secondsLeft } from '@/lib/live'
import { followLive } from '@/lib/liveEvents'
import { LiveJoinPage, LivePlayerPage } from '@/pages/LivePlayerPage'
import { LivePresenterPage } from '@/pages/LivePresenterPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  joinLive: vi.fn(),
  getLiveStudentState: vi.fn(),
  answerLive: vi.fn(),
  getLiveTeacherState: vi.fn(),
  liveAction: vi.fn(),
  endLive: vi.fn(),
  getLiveReport: vi.fn(),
  askLiveHelp: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
// The pages follow the stream through followLive; jsdom has no EventSource, so the pages get a stub here
// (followLive itself is tested below with a fake EventSource, through the module's real export).
const live = vi.hoisted(() => ({ onChange: null as null | ((e: string) => void) }))
vi.mock('@/lib/liveEvents', async (original) => {
  const real = await original<typeof import('@/lib/liveEvents')>()
  return {
    followLive: (url: string, onChange: (e: string) => void, options?: Parameters<typeof real.followLive>[2]) => {
      if (options?.open) return real.followLive(url, onChange, options)
      live.onChange = onChange
      return () => { live.onChange = null }
    },
  }
})
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,AAA') } }))

const question = {
  id: 5, type: 'SINGLE_CHOICE' as const, statement: 'Cât face 2+2?', imageKey: null,
  options: [{ id: 51, letter: 'A', text: '3' }, { id: 52, letter: 'B', text: '4' }],
}

const student = (over: Partial<LiveStudentState> = {}): LiveStudentState => ({
  sessionId: 9, quizTitle: 'Recapitulare', phase: 'QUESTION', index: 0, total: 3, question, needsHelp: false, ...over,
})

const teacher = (over: Partial<LiveTeacherState> = {}): LiveTeacherState => ({
  sessionId: 9, code: '482913', className: '8A', quizTitle: 'Recapitulare', phase: 'LOBBY', index: -1, total: 3,
  question: null, deadline: null, timerSeconds: null, joined: ['Ana Pop', 'Dan Ion'], answered: 0, reveal: null, helpNames: [], ...over,
})

function renderAt(path: string, routes: React.ReactNode) {
  return render(<MemoryRouter initialEntries={[path]}><Routes>{routes}</Routes></MemoryRouter>)
}

describe('7.1 helpers', () => {
  it('formats the code, builds the QR link and counts down', () => {
    expect(formatCode('482913')).toBe('482 913')
    expect(joinUrl('https://x.ro', '482913')).toBe('https://x.ro/live?cod=482913')
    expect(secondsLeft(null, 0)).toBeNull()
    expect(secondsLeft(10_500, 1_000)).toBe(10)
    expect(secondsLeft(1_000, 5_000)).toBe(0)
  })
})

describe('7.1 followLive', () => {
  afterEach(() => vi.useRealTimers())

  it('reads the state on open and on each event, polls while the stream is broken, and reconnects', () => {
    vi.useFakeTimers()
    const sources: FakeSource[] = []
    class FakeSource {
      readyState = 1
      onopen: (() => void) | null = null
      onerror: (() => void) | null = null
      listeners: Record<string, () => void> = {}
      closed = false
      addEventListener(name: string, fn: () => void) { this.listeners[name] = fn }
      close() { this.closed = true; this.readyState = 2 }
    }
    const seen: string[] = []
    const stop = followLive('/api/live/9/events', (e) => seen.push(e), {
      pollMs: 1000,
      open: () => { const s = new FakeSource(); sources.push(s); return s as unknown as EventSource },
    })
    sources[0].onopen?.()
    sources[0].listeners.phase()
    sources[0].listeners.count()
    expect(seen).toEqual(['open', 'phase', 'count'])

    sources[0].readyState = 2 // the browser gave up
    sources[0].onerror?.()
    vi.advanceTimersByTime(2000)
    expect(seen.filter((e) => e === 'poll')).toHaveLength(2)
    vi.advanceTimersByTime(1000) // 3 s: a new stream
    expect(sources).toHaveLength(2)
    sources[1].onopen?.()
    const polls = seen.filter((e) => e === 'poll').length
    vi.advanceTimersByTime(5000)
    expect(seen.filter((e) => e === 'poll')).toHaveLength(polls) // polling stopped once the stream is back

    stop()
    expect(sources[1].closed).toBe(true)
  })
})

describe('7.1 student', () => {
  beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()))

  it('joins with the code from the QR link and opens the session', async () => {
    const user = userEvent.setup()
    api.joinLive.mockResolvedValue({ sessionId: 9 })
    api.getLiveStudentState.mockResolvedValue(student({ phase: 'LOBBY', question: undefined }))
    renderAt('/live?cod=482913', <>
      <Route path="/live" element={<LiveJoinPage />} />
      <Route path="/live/:sessionId" element={<LivePlayerPage />} />
    </>)
    expect(screen.getByLabelText('Codul de pe tablă')).toHaveValue('482913')
    await user.click(screen.getByRole('button', { name: 'Intră' }))
    expect(api.joinLive).toHaveBeenCalledWith('482913')
    expect(await screen.findByText(/Așteaptă prima întrebare/)).toBeInTheDocument()
  })

  it('a wrong code says so without telling whose session it is', async () => {
    const user = userEvent.setup()
    api.joinLive.mockRejectedValue(new Error('Request failed: 404'))
    renderAt('/live', <Route path="/live" element={<LiveJoinPage />} />)
    await user.type(screen.getByLabelText('Codul de pe tablă'), '12a3456')
    expect(screen.getByLabelText('Codul de pe tablă')).toHaveValue('123456')
    await user.click(screen.getByRole('button', { name: 'Intră' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cod greșit sau sesiune a altei clase.')
  })

  it('tells the teacher „Nu am înțeles”, and takes it back', async () => {
    const user = userEvent.setup()
    api.getLiveStudentState
      .mockResolvedValueOnce(student())
      .mockResolvedValueOnce(student({ needsHelp: true }))
      .mockResolvedValue(student())
    api.askLiveHelp.mockResolvedValue(undefined)
    renderAt('/live/9', <Route path="/live/:sessionId" element={<LivePlayerPage />} />)

    await user.click(await screen.findByRole('button', { name: 'Nu am înțeles' }))
    expect(await screen.findByText(/Profesorul vede/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nu am înțeles' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Nu am înțeles' }))
    await waitFor(() => expect(screen.queryByText(/Profesorul vede/)).not.toBeInTheDocument())
    expect(api.askLiveHelp.mock.calls).toEqual([[9, true], [9, false]])
  })

  it('answers once, then sees whether it was right after the reveal', async () => {
    const user = userEvent.setup()
    api.getLiveStudentState
      .mockResolvedValueOnce(student())
      .mockResolvedValueOnce(student({ myAnswer: { optionId: 51 } }))
      .mockResolvedValueOnce(student({ phase: 'REVEAL', myAnswer: { optionId: 51, correct: false }, correctOptionId: 52 }))
    api.answerLive.mockResolvedValue({ accepted: true })
    renderAt('/live/9', <Route path="/live/:sessionId" element={<LivePlayerPage />} />)

    await user.click(await screen.findByRole('button', { name: 'A 3' }))
    expect(api.answerLive).toHaveBeenCalledWith(9, { itemId: 5, optionId: 51 })
    expect(await screen.findByTestId('live-feedback')).toHaveTextContent('Răspuns trimis ✓')
    expect(screen.getByRole('button', { name: 'B 4' })).toBeDisabled()

    act(() => live.onChange?.('phase'))
    await waitFor(() => expect(screen.getByTestId('live-feedback')).toHaveTextContent('Răspunsul corect era B.'))
  })

  it('a number question takes a typed value', async () => {
    const user = userEvent.setup()
    const numeric = { ...question, id: 6, type: 'NUMERIC' as const, options: [] }
    api.getLiveStudentState.mockResolvedValueOnce(student({ question: numeric }))
      .mockResolvedValue(student({ question: numeric, myAnswer: { value: '3/4' } }))
    api.answerLive.mockResolvedValue({ accepted: true })
    renderAt('/live/9', <Route path="/live/:sessionId" element={<LivePlayerPage />} />)
    await user.type(await screen.findByLabelText('Răspunsul tău'), '3/4')
    await user.click(screen.getByRole('button', { name: 'Trimite' }))
    expect(api.answerLive).toHaveBeenCalledWith(9, { itemId: 6, value: '3/4' })
    expect(await screen.findByTestId('live-feedback')).toHaveTextContent('Răspuns trimis ✓')
  })
})

describe('7.1 teacher', () => {
  beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()))

  it('starts from the test list dialog and opens the projector', async () => {
    const user = userEvent.setup()
    const startLive = vi.fn().mockResolvedValue({ sessionId: 9, code: '482913' })
    api.getLiveTeacherState.mockResolvedValue(teacher())
    renderAt('/admin/quizzes', <>
      <Route path="/admin/quizzes" element={
        <StartLiveDialog open onClose={() => {}} quiz={{ id: 3, title: 'Recapitulare', schoolClassId: null }}
          classes={[{ id: 1, name: '8A' }, { id: 2, name: '8B' }] as never} startLive={startLive} />
      } />
      <Route path="/admin/live/:sessionId" element={<LivePresenterPage />} />
    </>)
    await user.click(screen.getByRole('button', { name: 'Pornește' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Alege clasa')
    await user.selectOptions(screen.getByLabelText('Clasa'), '2')
    await user.click(screen.getByLabelText('60 s'))
    await user.click(screen.getByRole('button', { name: 'Pornește' }))
    expect(startLive).toHaveBeenCalledWith({ quizId: 3, classId: 2, timerSeconds: 60 })
    expect(await screen.findByTestId('live-code')).toHaveTextContent('482 913')
    expect(screen.getByTestId('live-joined')).toHaveTextContent('Au intrat: 2')
    expect(await screen.findByAltText('Cod QR pentru intrare')).toBeInTheDocument()
  })

  it('says how many did not understand, and who only when asked, question by question', async () => {
    const user = userEvent.setup()
    const helpNames = ['Ana Pop', 'Dan Ion']
    api.getLiveTeacherState.mockResolvedValue(teacher({ phase: 'QUESTION', index: 0, question, helpNames, joined: [] }))
    renderAt('/admin/live/9', <Route path="/admin/live/:sessionId" element={<LivePresenterPage />} />)
    expect(await screen.findByTestId('live-help')).toHaveTextContent('2 elevi n-au înțeles')
    expect(screen.queryByText(/Ana Pop/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Arată cine' }))
    expect(screen.getByText('Ana Pop, Dan Ion')).toBeInTheDocument()

    api.getLiveTeacherState.mockResolvedValue(teacher({ phase: 'QUESTION', index: 1, question: { ...question, id: 6 }, helpNames: ['Ana Pop'], joined: [] }))
    act(() => live.onChange?.('help'))
    await waitFor(() => expect(screen.getByTestId('live-help')).toHaveTextContent('Un elev n-a înțeles'))
    expect(screen.queryByText('Ana Pop')).not.toBeInTheDocument()
  })

  it('shows how the class answered after the reveal and moves on with Space', async () => {
    const user = userEvent.setup()
    const asked = teacher({ phase: 'QUESTION', index: 0, question, answered: 2 })
    api.getLiveTeacherState.mockResolvedValue(asked)
    api.liveAction.mockResolvedValueOnce(teacher({
      phase: 'REVEAL', index: 0, question, answered: 2,
      reveal: {
        itemId: 5, answered: 2, correct: 1, correctOptionId: 52, correctValue: null, wrongValues: [],
        options: [
          { optionId: 51, letter: 'A', text: '3', count: 1, correct: false },
          { optionId: 52, letter: 'B', text: '4', count: 1, correct: true },
        ],
      },
    })).mockResolvedValueOnce(teacher({ phase: 'QUESTION', index: 1, question: { ...question, id: 7 } }))
    renderAt('/admin/live/9', <Route path="/admin/live/:sessionId" element={<LivePresenterPage />} />)

    expect(await screen.findByTestId('live-answered')).toHaveTextContent('2/2 au răspuns')
    await user.click(screen.getByRole('button', { name: /Arată rezultatele/ }))
    expect(api.liveAction).toHaveBeenCalledWith(9, 'reveal')
    expect(await screen.findByTestId('live-count-B')).toHaveTextContent('1')
    expect(screen.getByText('1 corecte')).toBeInTheDocument()

    await user.keyboard(' ')
    expect(api.liveAction).toHaveBeenLastCalledWith(9, 'next')
    expect(await screen.findByText('Întrebarea 2 din 3')).toBeInTheDocument()
  })

  it('asks before ending the session on Escape', async () => {
    const user = userEvent.setup()
    api.getLiveTeacherState.mockResolvedValue(teacher({ phase: 'REVEAL', index: 0, question }))
    renderAt('/admin/live/9', <Route path="/admin/live/:sessionId" element={<LivePresenterPage />} />)
    await screen.findByTestId('live-presenter')
    await user.keyboard('{Escape}')
    expect(await screen.findByText('Închei testul live?')).toBeInTheDocument()
    expect(api.endLive).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Anulează|Renunță/ }))
    expect(api.endLive).not.toHaveBeenCalled()
  })

  it('ends with a report per question and per student', async () => {
    const user = userEvent.setup()
    api.getLiveTeacherState.mockResolvedValueOnce(teacher({ phase: 'REVEAL', index: 2, question })).mockResolvedValue(teacher({ phase: 'ENDED', code: null }))
    const report = {
      sessionId: 9, quizTitle: 'Recapitulare', classId: 8, className: '8A', exitTicket: false, total: 3,
      questions: [{ itemId: 5, statement: 'Cât face 2+2?', answered: 2, correct: 1 }],
      students: [{ studentId: 1, name: 'Ana Pop', answered: 3, correct: 2 }],
    }
    api.endLive.mockResolvedValue(report)
    api.getLiveReport.mockResolvedValue(report)
    renderAt('/admin/live/9', <Route path="/admin/live/:sessionId" element={<LivePresenterPage />} />)
    expect(screen.queryByRole('button', { name: /Următoarea/ })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: /Încheie \(Esc\)/ }))
    await user.click(await screen.findByRole('button', { name: 'Încheie' }))
    expect(await screen.findByTestId('live-report')).toHaveTextContent('Ana Pop')
    expect(screen.getByTestId('live-report')).toHaveTextContent('1/2 corecte')
  })
})
