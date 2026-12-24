import { Link } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { aiSentence, asksAboutAi, consentPoints } from '@/lib/consent'
import { usePrivacyInfo } from '@/lib/queries'
import { usePageTitle } from '@/lib/usePageTitle'

/** A dotted line to write on. */
function Blank({ className = 'w-48' }: { className?: string }) {
  return <span className={`inline-block border-b border-dotted border-foreground align-baseline ${className}`}>&nbsp;</span>
}

/**
 * The agreement on paper, for parents who come to school rather than answer an email: one A4 page to copy for the class.
 * The teacher then ticks the students on „Elevi și părinți”.
 */
export function PrintConsentFormPage() {
  usePageTitle('Acordul părintelui – formular')
  const info = usePrivacyInfo().data ?? null
  return (
    <div className="print-sheet mx-auto max-w-[210mm] space-y-5 p-4 text-sm leading-relaxed">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link to="/admin/students" className={buttonVariants({ variant: 'outline', size: 'sm' })}>← Înapoi la elevi</Link>
        <Button size="sm" disabled={!info} onClick={() => window.print()}>Tipărește / Salvează ca PDF</Button>
      </div>
      {info && !info.operator && (
        <p role="alert" className="text-destructive print:hidden">
          Numele celui care răspunde de date nu e completat (PRIVACY_OPERATOR): formularul are un loc gol în locul lui.
        </p>
      )}
      <h1 className="text-xl font-bold">Acordul părintelui pentru contul din Math LMS</h1>
      <p>
        Math LMS e aplicația în care elevii își fac testele și temele la matematică. De datele din ea răspunde{' '}
        {info?.operator ? <strong>{info.operator}</strong> : <Blank className="w-64" />}
        {info?.contact ? ` (${info.contact})` : ''}. Sub 16 ani, un elev o poate folosi doar cu acordul unui părinte sau al
        tutorelui legal.
      </p>
      <dl className="space-y-1.5">
        {consentPoints('copilul', null).map((point) => (
          <div key={point.label}>
            <dt className="inline font-semibold">{point.label}: </dt>
            <dd className="inline">{point.text}</dd>
          </div>
        ))}
      </dl>
      <p>Textul întreg: {window.location.origin}/confidentialitate</p>
      <p className="leading-loose">
        Subsemnatul/Subsemnata <Blank className="w-72" />, părinte sau tutore legal al elevului/elevei{' '}
        <Blank className="w-72" />, din clasa <Blank className="w-20" />, care nu a împlinit 16 ani:
      </p>
      <ul className="space-y-3">
        <li>☐ sunt de acord ca elevul să folosească Math LMS și ca aplicația să păstreze datele de mai sus.</li>
        {info && asksAboutAi(info) && (
          <li>☐ (opțional) sunt de acord și cu funcțiile AI. {aiSentence(info, 'elevului')} Aplicația merge la fel și fără AI.</li>
        )}
      </ul>
      <p>Îmi pot retrage acordul oricând, printr-un mesaj către profesor.</p>
      <p className="flex justify-between pt-8">
        <span>Data <Blank className="w-36" /></span>
        <span>Semnătura <Blank className="w-48" /></span>
      </p>
    </div>
  )
}
