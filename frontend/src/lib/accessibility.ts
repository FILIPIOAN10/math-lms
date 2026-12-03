/** 6.4: the reading voice's settings, kept on this device (like the theme and the text size). */
export interface SpeechSettings {
  rate: number
  /** The chosen voice (its voiceURI); null = the first Romanian one. */
  voice: string | null
  /** „Arată butonul de citire peste tot”. */
  show: boolean
}

export const SPEECH_KEY = 'mathlms.speech'
export const SPEECH_RATES = [0.75, 1, 1.25] as const
const DEFAULTS: SpeechSettings = { rate: 1, voice: null, show: true }
const listeners = new Set<() => void>()

export function readSpeechSettings(): SpeechSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(SPEECH_KEY) ?? 'null') as Partial<SpeechSettings> | null
    if (!saved) return DEFAULTS
    return {
      rate: SPEECH_RATES.includes(saved.rate as (typeof SPEECH_RATES)[number]) ? saved.rate! : 1,
      voice: typeof saved.voice === 'string' ? saved.voice : null,
      show: saved.show !== false,
    }
  } catch {
    return DEFAULTS
  }
}

export function saveSpeechSettings(settings: SpeechSettings) {
  try {
    localStorage.setItem(SPEECH_KEY, JSON.stringify(settings))
  } catch {
    // private mode: the choice lasts for this page only
  }
  listeners.forEach((l) => l())
}

export function onSpeechSettings(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
