import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TakeHeader, TopBanner, type TakeStatus } from '@/components/take/TakeHeader'
import { HIDE_CLOCK_KEY } from '@/lib/hideClock'

type Props = Parameters<typeof TakeHeader>[0]

function renderHeader(over: Partial<Props> = {}) {
  const props: Props = {
    title: 'Teză semestrul I', description: null, practice: false, onePerScreen: false,
    onSwitchOnePerScreen: vi.fn(), timesLeft: 0, focusTracked: false, practiceOnly: null, storageFailed: false,
    online: true, waiting: false, pendingCount: 0, ...over,
  }
  render(<MemoryRouter><TakeHeader {...props} /></MemoryRouter>)
  return props
}

const STATUS: TakeStatus = { answered: 1, total: 3, pendingCount: 0, online: true, waiting: false, sending: false }

describe('TopBanner', () => {
  afterEach(() => localStorage.removeItem(HIDE_CLOCK_KEY))

  it('shows the time left with its tone, and announces only the threshold', () => {
    render(<TopBanner timeLeft={125} timeUp={false} tone="warning" practice={false} status={STATUS} />)
    expect(screen.getByRole('timer')).toHaveAttribute('data-tone', 'warning')
    expect(screen.getByRole('timer')).toHaveTextContent('Timp rămas')
    expect(screen.getByTestId('quiz-timer-announcement')).toHaveTextContent('Mai ai mai puțin de 10 minute.')
  })

  it('says the paper is being handed in when time is up', () => {
    render(<TopBanner timeLeft={0} timeUp tone="danger" practice={false} status={STATUS} />)
    expect(screen.getByRole('timer')).toHaveTextContent('Timpul a expirat — se trimite lucrarea...')
    expect(screen.getByTestId('quiz-timer-announcement')).toBeEmptyDOMElement()
  })

  it('hides the clock when asked, remembers it, and shows it again', async () => {
    const { unmount } = render(<TopBanner timeLeft={1500} timeUp={false} tone="normal" practice={false} status={STATUS} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ascunde ceasul' }))
    expect(screen.getByRole('timer')).toHaveTextContent('Ceas ascuns · Arată')
    expect(screen.getByRole('timer')).not.toHaveTextContent('25:00')
    unmount()

    render(<TopBanner timeLeft={1500} timeUp={false} tone="normal" practice={false} status={STATUS} />)
    expect(screen.getByRole('timer')).toHaveTextContent('Ceas ascuns')
    await userEvent.click(screen.getByRole('button', { name: 'Arată ceasul' }))
    expect(screen.getByRole('timer')).toHaveTextContent('Timp rămas: 25:00')
  })

  it('a hidden clock comes back by itself for the last ten minutes, and cannot be hidden then', () => {
    localStorage.setItem(HIDE_CLOCK_KEY, '1')
    const { rerender } = render(<TopBanner timeLeft={601} timeUp={false} tone="normal" practice={false} status={STATUS} />)
    expect(screen.getByRole('timer')).toHaveTextContent('Ceas ascuns')
    rerender(<TopBanner timeLeft={600} timeUp={false} tone="warning" practice={false} status={STATUS} />)
    expect(screen.getByRole('timer')).toHaveTextContent('Timp rămas: 10:00')
    expect(screen.queryByTestId('hide-clock')).toBeNull()
    expect(screen.getByTestId('quiz-timer-announcement')).toHaveTextContent('Mai ai mai puțin de 10 minute.')
  })

  it('an untimed practice shows the practice strip and no clock', () => {
    render(<TopBanner timeLeft={null} timeUp={false} tone="normal" practice status={STATUS} />)
    expect(screen.queryByRole('timer')).toBeNull()
    expect(screen.getByTestId('quiz-practice-banner')).toHaveTextContent('fără notă')
  })

  it('counts the answers and the ones still waiting to be sent, on every test', () => {
    render(<TopBanner timeLeft={null} timeUp={false} tone="normal" practice={false} status={{ ...STATUS, pendingCount: 2 }} />)
    expect(screen.getByTestId('quiz-answered')).toHaveTextContent('1 / 3 răspunsuri · 2 netrimise încă')
    expect(screen.getByRole('progressbar', { name: 'Cât ai răspuns' })).toHaveAttribute('aria-valuenow', '1')
  })

  it('the save state reads Offline, Se reîncearcă, Se salvează… or Salvat', () => {
    const cases: [Partial<TakeStatus>, string | null][] = [
      [{ online: false }, 'Offline'],
      [{ waiting: true }, 'Se reîncearcă'],
      [{ sending: true }, 'Se salvează…'],
      [{}, 'Salvat'],
      [{ answered: 0 }, null],
    ]
    for (const [over, text] of cases) {
      const view = render(<TopBanner timeLeft={null} timeUp={false} tone="normal" practice={false} status={{ ...STATUS, ...over }} />)
      if (text === null) expect(view.queryByTestId('save-status')).toBeNull()
      else expect(view.getByTestId('save-status')).toHaveAttribute('title', text)
      view.unmount()
    }
  })
})

describe('TakeHeader', () => {
  it('shows the title and switches one question per screen', async () => {
    const props = renderHeader({ description: 'Capitolul 3', onePerScreen: true })
    expect(screen.getByRole('heading', { name: 'Teză semestrul I' })).toBeInTheDocument()
    expect(screen.getByText('Capitolul 3')).toBeInTheDocument()
    const toggle = screen.getByTestId('one-per-screen')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(toggle)
    expect(props.onSwitchOnePerScreen).toHaveBeenCalled()
  })

  it('a single question has no one-per-screen switch', () => {
    renderHeader({ onePerScreen: null })
    expect(screen.queryByTestId('one-per-screen')).toBeNull()
  })

  it('tells the student how often they left, and whether the teacher sees it', () => {
    renderHeader({ timesLeft: 1 })
    expect(screen.getByTestId('focus-lost')).toHaveTextContent('Ai ieșit din test o dată. Răspunsurile rămân salvate.')
  })

  it('says the teacher sees the count on an EN mock', () => {
    renderHeader({ timesLeft: 3, focusTracked: true })
    expect(screen.getByTestId('focus-lost')).toHaveTextContent('de 3 ori. Profesorul vede câte ieșiri au fost la acest test.')
  })

  it('a practice of the mistakes links to the whole test', () => {
    renderHeader({ practice: true, practiceOnly: { count: 2, allHref: '/quiz/5/take?practice=1' } })
    expect(screen.getByTestId('practice-only')).toHaveTextContent('2 întrebări')
    expect(screen.getByRole('link', { name: 'Exersează tot testul' })).toHaveAttribute('href', '/quiz/5/take?practice=1')
  })

  it('warns when answers cannot be kept on the device', () => {
    renderHeader({ storageFailed: true })
    expect(screen.getByTestId('storage-warning')).toHaveAttribute('role', 'alert')
  })

  it('the connection banner tells offline from retrying', () => {
    const { unmount } = render(<MemoryRouter><TakeHeader {...{
      title: 't', description: null, practice: false, onePerScreen: null, onSwitchOnePerScreen: vi.fn(),
      timesLeft: 0, focusTracked: false, practiceOnly: null, storageFailed: false, online: false, waiting: false, pendingCount: 0,
    }} /></MemoryRouter>)
    expect(screen.getByTestId('connection-banner')).toHaveTextContent('Fără internet')
    unmount()
    renderHeader({ waiting: true, pendingCount: 1 })
    expect(screen.getByTestId('connection-banner')).toHaveTextContent('Se reîncearcă trimiterea: 1 răspuns netrimis.')
  })

  it('no banner while online and nothing waits', () => {
    renderHeader()
    expect(screen.queryByTestId('connection-banner')).toBeNull()
    expect(screen.queryByTestId('focus-lost')).toBeNull()
  })
})
