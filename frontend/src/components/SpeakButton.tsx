import { Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { speakMath, speakOptions } from '@/lib/speakMath'
import { speak, stop } from '@/lib/tts'
import { useSpeechReady } from '@/lib/useSpeechReady'
import { cn } from '@/lib/utils'

/**
 * 🔊 „Ascultă enunțul” (6.4): reads the statement (Markdown + LaTeX) with the formulas in words, and the options of a
 * grila after it. A second press stops. Not drawn where there is no Romanian voice.
 */
export function SpeakButton({ text, options, label = 'Ascultă enunțul', className }: {
  text: string
  options?: string[]
  label?: string
  className?: string
}) {
  const ready = useSpeechReady()
  const [speaking, setSpeaking] = useState(false)

  // Leaving the question (or the page) ends its reading.
  useEffect(() => () => {
    if (speaking) stop()
  }, [speaking])

  if (!ready) return null

  function toggle() {
    if (speaking) {
      stop()
      return
    }
    const spoken = [speakMath(text), options && options.length > 0 ? speakOptions(options) : ''].filter(Boolean).join(' ')
    setSpeaking(true)
    speak(spoken, () => setSpeaking(false))
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={speaking ? 'Oprește citirea' : label}
      aria-pressed={speaking}
      title={speaking ? 'Oprește citirea' : label}
      data-testid="speak-button"
      className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-md border text-muted-foreground hover:bg-muted max-sm:size-11 [&_svg]:size-4',
        speaking && 'border-primary text-primary', className)}
    >
      {speaking ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
    </button>
  )
}
