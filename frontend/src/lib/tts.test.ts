import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SPEECH_KEY } from '@/lib/accessibility'
import { romanianVoices, sentences, speak, speechAvailable, stop } from '@/lib/tts'

class FakeUtterance {
  lang = ''
  rate = 1
  voice: unknown = null
  onend: (() => void) | null = null
  text: string
  constructor(text: string) { this.text = text }
}

const voice = (voiceURI: string, lang: string) => ({ voiceURI, lang, name: voiceURI }) as SpeechSynthesisVoice

describe('tts', () => {
  let spoken: FakeUtterance[]
  const synth = {
    speak: vi.fn((u: FakeUtterance) => spoken.push(u)),
    cancel: vi.fn(),
    getVoices: vi.fn(() => [voice('en', 'en-US'), voice('ro-1', 'ro-RO'), voice('ro-2', 'ro_RO')]),
  }
  beforeEach(() => {
    spoken = []
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth })
  })
  afterEach(() => {
    stop()
    vi.unstubAllGlobals()
    // @ts-expect-error removing the stub
    delete window.speechSynthesis
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('splits a text into sentences, also at a new line', () => {
    expect(sentences('Fie x = 2. Calculează x + 1!\nApoi verifică; gata')).toEqual(['Fie x = 2.', 'Calculează x + 1!', 'Apoi verifică;', 'gata'])
    expect(sentences('   ')).toEqual([])
  })

  it('only Romanian voices are offered', () => {
    expect(speechAvailable()).toBe(true)
    expect(romanianVoices().map((v) => v.voiceURI)).toEqual(['ro-1', 'ro-2'])
  })

  it('reads sentence by sentence in Romanian, with the saved voice and speed; onEnd after the last', () => {
    localStorage.setItem(SPEECH_KEY, JSON.stringify({ rate: 0.75, voice: 'ro-2' }))
    const onEnd = vi.fn()
    speak('Prima. A doua.', onEnd)
    expect(spoken.map((u) => u.text)).toEqual(['Prima.', 'A doua.'])
    expect(spoken[0].lang).toBe('ro-RO')
    expect((spoken[0].voice as SpeechSynthesisVoice).voiceURI).toBe('ro-2')
    expect(spoken[0].rate).toBe(0.75)
    expect(spoken[0].onend).toBeNull()
    spoken[1].onend!()
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('a new reading stops the last one, whose onEnd runs once', () => {
    const first = vi.fn()
    speak('Unu.', first)
    const old = spoken[0]
    speak('Doi.')
    expect(first).toHaveBeenCalledTimes(1)
    expect(synth.cancel).toHaveBeenCalled()
    old.onend!() // the cancelled utterance ending later changes nothing
    expect(first).toHaveBeenCalledTimes(1)
  })

  it('without speech in the browser, onEnd runs at once', () => {
    // @ts-expect-error removing the stub
    delete window.speechSynthesis
    const onEnd = vi.fn()
    expect(speechAvailable()).toBe(false)
    expect(romanianVoices()).toEqual([])
    speak('Ceva.', onEnd)
    expect(onEnd).toHaveBeenCalled()
  })
})
