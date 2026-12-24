import { Link } from 'react-router-dom'
import type { PrivacyInfo } from '@/lib/api'
import { consentPoints } from '@/lib/consent'

/**
 * What someone agrees to, in a few short lines, with the way to the whole text. `name`: the child's, when a parent reads
 * it. The page opens in a new tab, so an answer half filled in is not lost.
 */
export function ConsentPoints({ name, privacy }: { name: string | null; privacy: PrivacyInfo | null }) {
  return (
    <div className="space-y-2 rounded-lg bg-muted/60 p-3 text-sm">
      <dl className="space-y-1.5" data-testid="consent-points">
        {consentPoints(name, privacy).map((point) => (
          <div key={point.label}>
            <dt className="inline font-medium">{point.label}: </dt>
            <dd className="inline text-muted-foreground">{point.text}</dd>
          </div>
        ))}
      </dl>
      <PrivacyLink newTab>Citește pagina de confidențialitate</PrivacyLink>
    </div>
  )
}

export function PrivacyLink({ children = 'Confidențialitate', newTab = false }: { children?: string; newTab?: boolean }) {
  return (
    <Link
      to="/confidentialitate"
      target={newTab ? '_blank' : undefined}
      className="text-primary underline underline-offset-4"
    >
      {children}
    </Link>
  )
}

/** A tick with its sentence, big enough for a thumb. Never ticked in advance: an agreement is something one does. */
export function Tick({ checked, onChange, children, disabled }: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: React.ReactNode
  disabled?: boolean
}) {
  return (
    <label className="flex items-start gap-2.5 py-1 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  )
}
