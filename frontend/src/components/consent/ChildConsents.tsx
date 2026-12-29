import { useState } from 'react'
import { ParentAnswerForm } from '@/components/consent/ParentAnswerForm'
import { PrivacyLink } from '@/components/consent/ConsentPoints'
import { HomeSection } from '@/components/home/HomeBits'
import { LoadFailed } from '@/components/LoadFailed'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { answerForChild, type ChildConsent, type ParentAnswer } from '@/lib/api'
import { formatDay } from '@/lib/format'
import { useChildConsents, usePrivacyInfo } from '@/lib/queries'
import { toast } from '@/lib/toast'

type Asked = { child: ChildConsent; withdraw: boolean }

/** The parent's answer in a dialog, for whichever child they opened it. */
function useAnswerDialog(onAnswered: () => Promise<unknown>) {
  const privacy = usePrivacyInfo().data ?? null
  const [asked, setAsked] = useState<Asked | null>(null)

  async function answer(child: ChildConsent, given: ParentAnswer) {
    await answerForChild(child.studentId, given)
    await onAnswered()
    setAsked(null)
    toast({
      tone: 'success',
      message: given.agree
        ? `Mulțumim! ${child.studentName} poate folosi aplicația.`
        : `Am notat. Contul lui ${child.studentName} e oprit.`,
    })
  }

  const dialog = (
    <Dialog
      open={asked !== null}
      onOpenChange={(open) => { if (!open) setAsked(null) }}
      title={asked ? `Contul lui ${asked.child.studentName}` : ''}
    >
      {asked && (
        <ParentAnswerForm
          studentName={asked.child.studentName}
          answeredBy={asked.child.answeredBy}
          privacy={privacy}
          askName={false}
          startWithNo={asked.withdraw}
          onAnswer={(given) => answer(asked.child, given)}
          onCancel={() => setAsked(null)}
        />
      )}
    </Dialog>
  )
  return { ask: (child: ChildConsent, withdraw = false) => setAsked({ child, withdraw }), dialog }
}

/** The answer a teacher has yet to confirm, in the parent's words. */
const toConfirmWords = (child: ChildConsent) => child.answeredBy === 'STUDENT'
  ? 'A spus că are 16 ani împliniți.'
  : `Cineva a răspuns din email, ca părinte, pe ${formatDay(child.answeredAt)}.`

/** The card's words: a child who waits for an answer, one this parent stopped, one who took the agreement back. */
function cardWords(child: ChildConsent): { title: string; text: string; button: string } {
  switch (child.state) {
    case 'REFUSED':
      return {
        title: `Contul lui ${child.studentName} e oprit`,
        text: `Ai răspuns că nu ești de acord, pe ${formatDay(child.answeredAt)}. Te poți răzgândi oricând.`,
        button: 'M-am răzgândit',
      }
    case 'TO_CONFIRM':
      return {
        title: `Contul lui ${child.studentName} așteaptă confirmarea profesorului`,
        text: `${toConfirmWords(child)} Dacă răspunzi tu de aici, nu mai e nevoie de profesor.`,
        button: 'Răspund eu',
      }
    case 'WITHDRAWN':
      return {
        title: `${child.studentName} a retras acordul pentru cont`,
        text: 'Contul e oprit. Ca să-l folosească din nou, e nevoie iar de acordul tău.',
        button: 'Citește și răspunde',
      }
    default:
      return {
        title: `${child.studentName} are nevoie de acordul tău`,
        text: 'Sub 16 ani, contul merge doar cu acordul unui părinte. Până răspunzi, contul e oprit.',
        button: 'Citește și răspunde',
      }
  }
}

/** On the parent's home, first thing: a child whose account waits for this parent, or was stopped by either of them. */
export function ChildConsentCards() {
  const query = useChildConsents()
  const { ask, dialog } = useAnswerDialog(() => query.refetch())
  const stopped = (query.data ?? []).filter((child) => child.state !== 'GIVEN')
  if (stopped.length === 0) return dialog
  return (
    <>
      {dialog}
      {stopped.map((child) => {
        const words = cardWords(child)
        return (
          <Card key={child.studentId} data-testid="child-consent" className="ring-primary/40">
            <CardContent className="space-y-3 py-4">
              <div>
                <p className="text-lg font-medium">{words.title}</p>
                <p className="text-sm text-muted-foreground">{words.text}</p>
              </div>
              <Button variant={child.state === 'REFUSED' ? 'outline' : 'default'} onClick={() => ask(child)}>{words.button}</Button>
            </CardContent>
          </Card>
        )
      })}
    </>
  )
}

/** Where one child's agreement stands, in the parent's words. */
function childStatus(child: ChildConsent): string {
  if (child.state === 'WITHDRAWN') return 'A retras acordul. Contul e oprit până îl dai din nou.'
  if (child.state === 'TO_CONFIRM') return `${toConfirmWords(child)} Contul se deschide după ce profesorul confirmă sau răspunzi tu.`
  if (child.state !== 'GIVEN') return child.state === 'REFUSED' ? `Nu ești de acord (pe ${formatDay(child.answeredAt)}). Contul e oprit.` : 'Așteaptă răspunsul tău. Contul e oprit.'
  const ai = child.ai ? ' Și pentru funcțiile AI.' : ''
  if (child.answeredBy === 'STUDENT') return `A spus că are 16 ani împliniți și și-a dat singur acordul, pe ${formatDay(child.answeredAt)}.${ai} Dacă nu e așa, răspunde tu.`
  return `Acordul e dat, pe ${formatDay(child.answeredAt)}.${ai}`
}

/** „Contul meu”, for a parent: every child's agreement, to change or take back. */
export function ChildConsentsSection() {
  const query = useChildConsents()
  const { ask, dialog } = useAnswerDialog(() => query.refetch())
  if (query.isError && !query.data) return <LoadFailed message="Acordul pentru copii nu s-a încărcat." onRetry={() => void query.refetch()} />
  if (!query.data || query.data.length === 0) return null
  return (
    <HomeSection title="Acordul pentru conturile copiilor">
      {dialog}
      <Card>
        <CardContent className="space-y-4 py-4 text-sm">
          {query.data.map((child) => (
            <div key={child.studentId} data-testid={`child-consent-${child.studentId}`} className="space-y-2">
              <p><span className="font-medium">{child.studentName}.</span> <span className="text-muted-foreground">{childStatus(child)}</span></p>
              <div className="flex flex-wrap gap-2">
                {child.state === 'GIVEN' && child.answeredBy !== 'STUDENT' && (
                  <Button size="sm" variant="outline" onClick={() => ask(child, true)}>Retrag acordul</Button>
                )}
                <Button size="sm" variant={child.state === 'GIVEN' ? 'ghost' : 'default'} onClick={() => ask(child)}>
                  {child.state !== 'GIVEN' ? 'Răspunde' : child.answeredBy === 'STUDENT' ? 'Răspund eu' : 'Schimbă răspunsul'}
                </Button>
              </div>
            </div>
          ))}
          <PrivacyLink>Ce date păstrăm și cine le vede</PrivacyLink>
        </CardContent>
      </Card>
    </HomeSection>
  )
}
