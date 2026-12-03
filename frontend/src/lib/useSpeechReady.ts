import { useEffect, useState } from 'react'
import { onSpeechSettings, readSpeechSettings } from '@/lib/accessibility'
import { onVoicesChanged, romanianVoices } from '@/lib/tts'

/** True while this device has a Romanian voice and the student has not hidden the buttons. */
export function useSpeechReady(): boolean {
  const [ready, setReady] = useState(() => romanianVoices().length > 0 && readSpeechSettings().show)
  useEffect(() => {
    const update = () => setReady(romanianVoices().length > 0 && readSpeechSettings().show)
    const offVoices = onVoicesChanged(update)
    const offSettings = onSpeechSettings(update)
    return () => {
      offVoices()
      offSettings()
    }
  }, [])
  return ready
}
