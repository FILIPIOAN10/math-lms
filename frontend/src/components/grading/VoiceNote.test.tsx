import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VoiceNote } from '@/components/grading/VoiceNote'

const api = vi.hoisted(() => ({ saveVoiceNote: vi.fn(), deleteVoiceNote: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

/** What the browser gives, without a microphone: one piece of sound, handed over at stop. */
class FakeRecorder {
  static supported = ['audio/webm']
  static isTypeSupported = (kind: string) => FakeRecorder.supported.includes(kind)
  state = 'inactive'
  mimeType: string
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor(_: unknown, options: { mimeType: string }) { this.mimeType = options.mimeType }
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['sunet'], { type: this.mimeType }) })
    this.onstop?.()
  }
}

const track = { stop: vi.fn() }
const getUserMedia = vi.fn()
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))

function show(over: Partial<Parameters<typeof VoiceNote>[0]> = {}) {
  const onChange = vi.fn()
  const view = render(<VoiceNote attemptId={12} itemId={300} recorded={false} onChange={onChange} {...over} />)
  return { onChange, ...view }
}

beforeEach(() => {
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [track] })
  track.stop.mockReset()
  api.saveVoiceNote.mockReset().mockResolvedValue(undefined)
  api.deleteVoiceNote.mockReset().mockResolvedValue(undefined)
  URL.createObjectURL = vi.fn(() => 'blob:inregistrare')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  FakeRecorder.supported = ['audio/webm']
})

describe('VoiceNote', () => {
  it('stopping sends the recording and lets the microphone go', async () => {
    const { onChange } = show()
    await press('Înregistrează un comentariu')
    expect(screen.getByRole('timer')).toHaveTextContent('0:00 / 1:00')
    await press('Oprește și salvează')

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(true))
    expect(api.saveVoiceNote).toHaveBeenCalledWith(12, 300, expect.objectContaining({ type: 'audio/webm' }))
    expect(track.stop).toHaveBeenCalled()
  })

  it('stops by itself after a minute', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    show()
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(
      screen.getByRole('button', { name: 'Înregistrează un comentariu' }))
    await act(() => vi.advanceTimersByTimeAsync(58_000))
    expect(api.saveVoiceNote).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(3_000))
    expect(api.saveVoiceNote).toHaveBeenCalledTimes(1)
  })

  it('giving up sends nothing', async () => {
    show()
    await press('Înregistrează un comentariu')
    await press('Renunță')
    expect(await screen.findByRole('button', { name: 'Înregistrează un comentariu' })).toBeVisible()
    expect(api.saveVoiceNote).not.toHaveBeenCalled()
  })

  it('a recording that was not saved stays to listen to and is sent again', async () => {
    api.saveVoiceNote.mockRejectedValueOnce(new Error('fără net'))
    const { onChange } = show()
    await press('Înregistrează un comentariu')
    await press('Oprește și salvează')
    expect(await screen.findByRole('alert')).toHaveTextContent('nu s-a salvat')
    expect(screen.getByLabelText('Comentariul vocal')).toHaveAttribute('src', 'blob:inregistrare')

    await press('Încearcă din nou')
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(true))
    expect(api.saveVoiceNote).toHaveBeenCalledTimes(2)
  })

  it('leaving the paper waits for what is still being recorded', async () => {
    let flush: (() => Promise<boolean>) | null = null
    show({ registerFlush: (f) => { flush = f } })
    await press('Înregistrează un comentariu')
    let saved: boolean | undefined
    await act(async () => { saved = await flush!() })
    expect(saved).toBe(true)
    expect(api.saveVoiceNote).toHaveBeenCalledTimes(1)
  })

  it('says why there is no recording when the browser refuses the microphone', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    show()
    await press('Înregistrează un comentariu')
    expect(await screen.findByRole('alert')).toHaveTextContent('nu are voie să folosească microfonul')
  })

  it('a saved one is played from the server and deleted after a question', async () => {
    const { onChange } = show({ recorded: true })
    expect(screen.getByLabelText('Comentariul vocal'))
      .toHaveAttribute('src', '/api/admin/quiz/attempts/12/responses/300/audio?v=0')
    await press('Șterge înregistrarea')
    expect(api.deleteVoiceNote).not.toHaveBeenCalled()
    await press('Șterge')
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(false))
    expect(api.deleteVoiceNote).toHaveBeenCalledWith(12, 300)
  })

  it('a graded paper only plays it; a browser that cannot record shows nothing', () => {
    const { unmount } = show({ recorded: true, readOnly: true })
    expect(screen.getByLabelText('Comentariul vocal')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    unmount()
    FakeRecorder.supported = []
    expect(show().container).toBeEmptyDOMElement()
  })
})
