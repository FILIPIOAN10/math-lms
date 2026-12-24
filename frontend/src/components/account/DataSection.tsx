import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PrivacyLink } from '@/components/consent/ConsentPoints'
import { HomeSection } from '@/components/home/HomeBits'
import { requestMyData, type ExportOutcome } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { okText } from './Field'

const EXPORT_SAID: Record<ExportOutcome, string> = {
  QUEUED: 'Pregătim arhiva. Când e gata, primești pe email un link de descărcare (merge o singură dată, 7 zile).',
  ALREADY_BUILDING: 'Arhiva se pregătește deja. Primești linkul pe email imediat ce e gata.',
  LINK_RESENT: 'Arhiva e gata: ți-am trimis pe email un link nou de descărcare.',
}

export function DataSection({ email }: { email: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)

  async function ask() {
    setBusy(true)
    setError(null)
    setSaid(null)
    try {
      setSaid(`${EXPORT_SAID[await requestMyData()]} (${email})`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <HomeSection title="Datele tale">
      <Card>
        <CardContent className="space-y-3 py-4 text-sm">
          <p className="text-muted-foreground">
            O arhivă ZIP cu tot ce știe aplicația despre tine: profilul, clasele, testele date cu răspunsurile și notele,
            comentariile profesorului și pozele încărcate. O pregătim în fundal și îți trimitem linkul pe email. Ce date
            păstrăm și de ce: <PrivacyLink>pagina de confidențialitate</PrivacyLink>.
          </p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {said && <p role="status" className={okText}>✓ {said}</p>}
          <Button variant="outline" onClick={ask} disabled={busy}>
            {busy ? 'Se trimite...' : 'Cere datele mele'}
          </Button>
        </CardContent>
      </Card>
    </HomeSection>
  )
}
