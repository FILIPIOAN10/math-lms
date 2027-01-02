import { Volume2 } from 'lucide-react'
import { InlineIcon } from '@/components/InlineIcon'
import { useEffect, useId, useState } from 'react'
import { HomeSection } from '@/components/home/HomeBits'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SPEECH_RATES, readSpeechSettings, saveSpeechSettings, type SpeechSettings } from '@/lib/accessibility'
import { onVoicesChanged, romanianVoices, speak, speechAvailable } from '@/lib/tts'

const RATE_LABELS: Record<number, string> = { 0.75: '0,75×', 1: '1×', 1.25: '1,25×' }

/** „Accesibilitate” (6.4): the reading voice on this device: speed, voice, whether the 🔊 buttons show. */
export function SpeechSettingsSection() {
  const [settings, setSettings] = useState<SpeechSettings>(readSpeechSettings)
  const [voices, setVoices] = useState(() => romanianVoices())
  const rateName = useId()

  useEffect(() => onVoicesChanged(() => setVoices(romanianVoices())), [])

  function change(next: Partial<SpeechSettings>) {
    const merged = { ...settings, ...next }
    setSettings(merged)
    saveSpeechSettings(merged)
  }

  return (
    <HomeSection title="Accesibilitate">
      <Card>
        <CardContent className="space-y-4 py-4 text-sm" data-testid="speech-settings">
          <p className="text-muted-foreground">
            Butonul cu difuzor <InlineIcon icon={Volume2} className="mr-0" /> de lângă enunțuri și lecții citește textul cu voce tare, cu formulele în cuvinte. Doar pe acest
            dispozitiv. La testele cu timp, ceasul merge și cât timp asculți.
          </p>
          {!speechAvailable() || voices.length === 0 ? (
            <p className="rounded-lg bg-muted/50 px-3 py-2" data-testid="speech-no-voice">
              Dispozitivul nu are o voce românească, așa că butonul cu difuzor nu apare. Pe Android: Setări → Text în vorbire →
              instalează limba română. Pe Windows: Setări → Oră și limbă → Limbă → Română → Voce. Pe iPhone: Setări →
              Accesibilitate → Conținut vorbit → Voci → Română.
            </p>
          ) : (
            <>
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" checked={settings.show} onChange={(e) => change({ show: e.target.checked })} />
                <span>Arată butonul de citire peste tot</span>
              </label>
              <fieldset className="space-y-2">
                <legend className="mb-1 font-medium">Viteza</legend>
                <div className="grid grid-cols-3 gap-2">
                  {SPEECH_RATES.map((rate) => (
                    <label key={rate} className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-2 has-checked:border-primary sm:min-h-0 touch:min-h-11">
                      <input type="radio" name={rateName} checked={settings.rate === rate} onChange={() => change({ rate })}
                        aria-label={`Viteza ${RATE_LABELS[rate]}`} />
                      <span>{RATE_LABELS[rate]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {voices.length > 1 && (
                <label className="block space-y-1">
                  <span className="font-medium">Vocea</span>
                  <select className="block w-full rounded-md border bg-background px-2 py-2" value={settings.voice ?? ''}
                    onChange={(e) => change({ voice: e.target.value || null })}>
                    <option value="">Prima voce românească</option>
                    {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
                  </select>
                </label>
              )}
              <Button variant="outline" size="sm" onClick={() => speak('Trei pe patru plus radical din doi.')}>
                Încearcă vocea
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </HomeSection>
  )
}
