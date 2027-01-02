import { useId, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { chooseTheme, readThemeChoice, type ThemeChoice } from '@/lib/theme'
import { chooseTextSize, readTextSize, type TextSize } from '@/lib/textSize'

const THEMES: { value: ThemeChoice; label: string; hint: string }[] = [
  { value: 'light', label: 'Luminos', hint: 'fundal deschis' },
  { value: 'dark', label: 'Întunecat', hint: 'mai odihnitor seara' },
  { value: 'system', label: 'Ca sistemul', hint: 'urmează telefonul sau calculatorul' },
]

const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Mare' },
  { value: 'xlarge', label: 'Foarte mare' },
]

/** Light or dark and the text size, for this browser only (each phone or computer keeps its own). */
export function AppearanceSection() {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice)
  const [size, setSize] = useState<TextSize>(readTextSize)
  const name = useId()
  const sizeName = useId()
  return (
    <HomeSection title="Aspect">
      <Card>
        <CardContent className="py-4">
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-2 text-muted-foreground">Doar pe acest dispozitiv.</legend>
            {THEMES.map((t) => (
              <label key={t.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 has-checked:border-primary sm:min-h-0 touch:min-h-11">
                <input
                  type="radio"
                  name={name}
                  value={t.value}
                  checked={choice === t.value}
                  onChange={() => {
                    setChoice(t.value)
                    chooseTheme(t.value)
                  }}
                  aria-label={t.label}
                />
                <span className="font-medium">{t.label}</span>
                <span className="text-muted-foreground">{t.hint}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="mt-4 space-y-2 text-sm" data-testid="text-size">
            <legend className="mb-2 font-medium">Text</legend>
            <div className="grid grid-cols-3 gap-2">
              {TEXT_SIZES.map((t) => (
                <label key={t.value} className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-2 has-checked:border-primary sm:min-h-0 touch:min-h-11">
                  <input
                    type="radio"
                    name={sizeName}
                    value={t.value}
                    checked={size === t.value}
                    onChange={() => {
                      setSize(t.value)
                      chooseTextSize(t.value)
                    }}
                    aria-label={`Text ${t.label}`}
                  />
                  <span className="font-medium">{t.label}</span>
                </label>
              ))}
            </div>
            <p className="rounded-lg bg-muted/50 px-3 py-2 text-muted-foreground" aria-live="polite">
              Previzualizare: Rezolvă ecuația 2x + 1 = 7.
            </p>
          </fieldset>
        </CardContent>
      </Card>
    </HomeSection>
  )
}
