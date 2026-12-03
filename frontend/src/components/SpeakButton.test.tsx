import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SpeakButton } from '@/components/SpeakButton'
import { SPEECH_KEY } from '@/lib/accessibility'

class FakeUtterance {
  text: string
  lang = ''
  rate = 1
  voice: unknown = null
  onend: (() => void) | null = null
  constructor(text: string) {
    this.text = text
  }
}

function installSpeech(voices: { lang: string; voiceURI: string }[]) {
  const synth = {
    getVoices: () => voices,
    speak: vi.fn(),
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  return synth
}

describe('SpeakButton', () => {
  beforeEach(() => localStorage.removeItem(SPEECH_KEY))
  afterEach(() => vi.unstubAllGlobals())

  it('is not drawn without speech synthesis', () => {
    render(<SpeakButton text="Cât face $\frac{1}{2}$?" />)
    expect(screen.queryByTestId('speak-button')).not.toBeInTheDocument()
  })

  it('is not drawn without a Romanian voice', () => {
    installSpeech([{ lang: 'en-US', voiceURI: 'en' }])
    render(<SpeakButton text="x" />)
    expect(screen.queryByTestId('speak-button')).not.toBeInTheDocument()
  })

  it('is not drawn when the student hid the buttons', () => {
    installSpeech([{ lang: 'ro-RO', voiceURI: 'ro' }])
    localStorage.setItem(SPEECH_KEY, JSON.stringify({ rate: 1, voice: null, show: false }))
    render(<SpeakButton text="x" />)
    expect(screen.queryByTestId('speak-button')).not.toBeInTheDocument()
  })

  it('reads the statement with the formula in words and the options, then stops on a second press', async () => {
    const synth = installSpeech([{ lang: 'ro-RO', voiceURI: 'ro' }])
    render(<SpeakButton text="Cât face $\frac{1}{2}$ din 10?" options={['$5$', '$2$']} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ascultă enunțul' }))
    const spoken = synth.speak.mock.calls.map(([u]) => (u as FakeUtterance).text).join(' ')
    expect(spoken).toBe('Cât face unu pe doi din 10? Varianta A: cinci. Varianta B: doi.')
    expect((synth.speak.mock.calls[0][0] as FakeUtterance).lang).toBe('ro-RO')
    const button = screen.getByRole('button', { name: 'Oprește citirea' })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(button)
    expect(synth.cancel).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Ascultă enunțul' })).toHaveAttribute('aria-pressed', 'false')
  })
})
