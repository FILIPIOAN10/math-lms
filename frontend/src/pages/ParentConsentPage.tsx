import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ParentAnswerForm } from '@/components/consent/ParentAnswerForm'
import { PrivacyLink } from '@/components/consent/ConsentPoints'
import { LoadingRows } from '@/components/LoadingCards'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ApiError, answerParentRequest, viewParentRequest, type ParentAnswer, type ParentRequest } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { usePrivacyInfo } from '@/lib/queries'
import { usePageTitle } from '@/lib/usePageTitle'

const NO_CODE = 'Linkul nu e întreg. Deschide-l exact cum a venit în email.'

/** Where the parent's answer stands, with the way to change it: one press to take it back, as the law asks. */
function Answered({ request, onChange, onWithdraw }: { request: ParentRequest; onChange: () => void; onWithdraw: () => void }) {
  const toConfirm = request.state === 'TO_CONFIRM'
  const agreed = request.state === 'GIVEN' || toConfirm
  return (
    <div className="space-y-3" data-testid="parent-answered">
      <p role="status" className="text-sm">
        {agreed ? '✓ Acordul e dat' : 'Răspunsul e: nu sunt de acord'} (pe {formatDate(request.answeredAt)}).{' '}
        {toConfirm
          ? `Contul lui ${request.studentName} se deschide după ce profesorul confirmă că ai răspuns tu. Dacă te întreabă, spune-i.`
          : agreed ? `${request.studentName} poate folosi aplicația.` : `Contul lui ${request.studentName} e oprit.`}
        {agreed && request.ai && ' Acordul e și pentru funcțiile AI.'}
      </p>
      <p className="text-sm text-muted-foreground">Păstrează emailul: din el îți poți schimba răspunsul oricând.</p>
      <div className="flex flex-wrap gap-2">
        {agreed && <Button variant="outline" onClick={onWithdraw}>Retrag acordul</Button>}
        <Button variant={agreed ? 'ghost' : 'default'} onClick={onChange}>
          {agreed ? 'Schimbă răspunsul' : 'M-am răzgândit'}
        </Button>
      </div>
    </div>
  )
}

/**
 * `/acord-parinte#…` (V127), from the email a parent gets when a student under 16 opens an account: no sign-in, the code
 * after "#" names the child. Opening it changes nothing (mail scanners open links too); the buttons do.
 */
export function ParentConsentPage() {
  usePageTitle('Acordul părintelui')
  const code = useLocation().hash.slice(1)
  const privacy = usePrivacyInfo().data ?? null
  const [request, setRequest] = useState<ParentRequest | null>(null)
  const [problem, setProblem] = useState<{ text: string; dead: boolean } | null>(code ? null : { text: NO_CODE, dead: true })
  const [tries, setTries] = useState(0)
  /** The form over an answer already given: to change it, or straight to taking it back. */
  const [open, setOpen] = useState<'change' | 'withdraw' | null>(null)

  useEffect(() => {
    if (!code) return
    let cancelled = false
    viewParentRequest(code)
      .then((r) => { if (!cancelled) setRequest(r) })
      .catch((e) => {
        if (!cancelled) setProblem({ text: errorMessage(e), dead: e instanceof ApiError && e.status === 410 })
      })
    return () => { cancelled = true }
  }, [code, tries])

  async function answer(given: ParentAnswer, parentName: string) {
    if (!code) return
    setRequest(await answerParentRequest(code, parentName, given))
    setOpen(null)
  }

  const waiting = request !== null && (request.state === 'WAITING' || request.state === 'WITHDRAWN' || request.state === 'NOT_ASKED')
  const classes = request && request.classes.length > 0 ? ` din ${request.classes.join(', ')}` : ''

  return (
    <main className="flex min-h-screen items-center justify-center paper-grid p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-2xl">
            <h1>{problem ? 'Linkul nu merge' : request ? `Contul lui ${request.studentName}` : 'Acordul părintelui'}</h1>
          </CardTitle>
          <CardDescription>
            {request
              ? `${request.studentName}${classes} are cont în Math LMS, aplicația de teste și teme la matematică a profesorului. Sub 16 ani, contul merge doar cu acordul unui părinte.`
              : 'Math LMS: teste și teme la matematică'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {problem && (
            <>
              <p role="alert" className="text-sm text-destructive">{problem.text}</p>
              {!problem.dead && (
                <Button variant="outline" onClick={() => { setProblem(null); setTries((n) => n + 1) }}>Încearcă din nou</Button>
              )}
            </>
          )}
          {!request && !problem && <LoadingRows rows={3} label="Se deschide cererea…" />}
          {request?.state === 'WITHDRAWN' && (
            <p className="text-sm">
              {request.studentName} a retras acordul, așa că acum contul e oprit. Ca să-l folosească din nou, e nevoie iar
              de acordul tău.
            </p>
          )}
          {request && (waiting || open) && (
            <ParentAnswerForm
              key={open ?? 'first'}
              studentName={request.studentName}
              answeredBy={request.answeredBy}
              privacy={privacy}
              askName
              startWithNo={open === 'withdraw'}
              onAnswer={answer}
              onCancel={open ? () => setOpen(null) : undefined}
            />
          )}
          {request && !waiting && !open && (
            <Answered request={request} onChange={() => setOpen('change')} onWithdraw={() => setOpen('withdraw')} />
          )}
          <p className="border-t pt-3 text-sm text-muted-foreground">
            Întrebări despre date? Vezi <PrivacyLink newTab>pagina de confidențialitate</PrivacyLink>.
          </p>
        </CardContent>
      </Card>
    </main>
  )
}
