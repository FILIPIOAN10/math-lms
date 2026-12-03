import { readSpeechSettings } from '@/lib/accessibility'

/**
 * 6.4: the browser's own voice (Web Speech), Romanian only. The text goes sentence by sentence (Chrome cuts a long
 * utterance after ~15 s). One reading at a time in the whole app: a new one, a new page or `stop()` ends the last.
 */

export function speechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

export function romanianVoices(): SpeechSynthesisVoice[] {
  if (!speechAvailable()) return []
  return window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('ro'))
}

/** Calls back when the voices are known (they load late in Chrome); returns the unsubscribe. */
export function onVoicesChanged(listener: () => void): () => void {
  if (!speechAvailable()) return () => {}
  const synth = window.speechSynthesis
  synth.addEventListener?.('voiceschanged', listener)
  return () => synth.removeEventListener?.('voiceschanged', listener)
}

export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter(Boolean)
}

let current = 0
let endListener: (() => void) | null = null

export function stop() {
  current++
  if (speechAvailable()) window.speechSynthesis.cancel()
  const end = endListener
  endListener = null
  end?.()
}

/** Reads `text` aloud; `onEnd` runs once when it ends or is stopped. */
export function speak(text: string, onEnd?: () => void) {
  stop()
  if (!speechAvailable()) {
    onEnd?.()
    return
  }
  const id = ++current
  endListener = onEnd ?? null
  const settings = readSpeechSettings()
  const voices = romanianVoices()
  const voice = voices.find((v) => v.voiceURI === settings.voice) ?? voices[0]
  const parts = sentences(text)
  parts.forEach((part, i) => {
    const utterance = new SpeechSynthesisUtterance(part)
    utterance.lang = 'ro-RO'
    utterance.rate = settings.rate
    try {
      if (voice) utterance.voice = voice
    } catch {
      // a voice the browser no longer accepts: its default Romanian voice reads (lang is set)
    }
    if (i === parts.length - 1) {
      utterance.onend = () => {
        if (id !== current) return
        const end = endListener
        endListener = null
        end?.()
      }
    }
    window.speechSynthesis.speak(utterance)
  })
}
