import { type ConsentAnsweredBy, type PrivacyInfo, type StudentConsent } from '@/lib/api'
import { formatDay } from '@/lib/format'

/** Is any function on here that sends a pupil's own work to an AI provider? Only then is the separate tick shown. */
export function asksAboutAi(privacy: PrivacyInfo | null): boolean {
  return privacy !== null && (privacy.aiQuestions || privacy.aiPhotos)
}

/** What goes to the AI provider here, as one sentence for the tick; `whose`: "tale" for the student, "lui Ana" for a parent. */
export function aiSentence(privacy: PrivacyInfo, whose: string): string {
  const what = [
    privacy.aiQuestions ? `întrebările ${whose} din căsuța „Nu înțeleg…”` : null,
    privacy.aiPhotos ? `pozele rezolvărilor ${whose}, ca profesorul să primească o propunere de punctaj` : null,
  ].filter((part) => part !== null)
  return `Google (Gemini) poate citi ${what.join(' și ')}. Numele contului nu pleacă din aplicație.`
}

/**
 * What is kept, why, who sees it: the few lines everyone reads before agreeing. `name` is the child's when a parent reads
 * them ("copilul" on the paper form, which is the same for everybody), null for the student. The first line names who
 * answers for the data: an agreement counts only when that is known.
 */
export function consentPoints(name: string | null, privacy: PrivacyInfo | null): { label: string; text: string }[] {
  const whose = name === null ? 'tău' : name === 'copilul' ? 'copilului' : `lui ${name}`
  const contact = privacy?.contact ? ` (${privacy.contact})` : ''
  return [
    ...(privacy?.operator ? [{ label: 'Cine răspunde de date', text: `${privacy.operator}${contact}.` }] : []),
    {
      label: 'Ce păstrăm',
      text: `numele și emailul ${whose}, clasa, testele cu răspunsurile, pozele rezolvărilor, notele și mesajele cu profesorul.`,
    },
    { label: 'De ce', text: 'ca să se poată da teste și teme, iar profesorul să le corecteze.' },
    {
      label: 'Cine le vede',
      text: name === null
        ? 'tu, profesorii clasei, administratorul aplicației și părintele legat de contul tău.'
        : `${name}, profesorii clasei, administratorul aplicației și părintele care își face cont.`,
    },
    { label: 'Ce nu facem', text: 'nu avem reclame și nu vindem datele nimănui.' },
    { label: 'Până când', text: 'cât există contul. Îți poți retrage acordul oricând și poți cere ștergerea datelor.' },
  ]
}

/** "de un părinte, din email, pe 23 dec. 2026": who answered and when, after "Acord dat" or "Răspuns dat". */
export function answeredText(by: ConsentAnsweredBy | null, at: string | null): string {
  const who = {
    STUDENT: 'de elev, care a spus că are 16 ani împliniți',
    PARENT_EMAIL: 'de un părinte, din email',
    PARENT_ACCOUNT: 'de părinte, din contul lui',
    PAPER: 'pe hârtie, notat de profesor',
  }
  return `${by === null ? '' : `${who[by]}, `}pe ${formatDay(at)}`
}

/** What the teacher has to confirm: who says they answered, and from where. */
export function toConfirmText(consent: StudentConsent): string {
  return consent.answeredBy === 'STUDENT'
    ? `Spune că are 16 ani împliniți, pe ${formatDay(consent.answeredAt)}`
    : `${consent.parentName ?? 'Un părinte'} a răspuns de la ${consent.parentEmail ?? 'o adresă ștearsă între timp'}, pe ${formatDay(consent.answeredAt)}`
}

/** Where a student's agreement stands, in the teacher's words. */
export function consentStatus(consent: StudentConsent): string {
  switch (consent.state) {
    case 'NOT_ASKED':
      return 'Elevul nu a răspuns încă'
    case 'WAITING':
      return `Cerere trimisă la ${consent.parentEmail ?? 'un părinte'}, pe ${formatDay(consent.sentAt)}`
    case 'TO_CONFIRM':
      return toConfirmText(consent)
    case 'REFUSED':
      return consent.erasureRequested ? 'Părintele nu e de acord și cere ștergerea datelor' : 'Părintele nu e de acord'
    case 'WITHDRAWN':
      return 'Elevul a retras acordul dat de un părinte'
    case 'GIVEN':
      return `Acord dat ${answeredText(consent.answeredBy, consent.answeredAt)}`
  }
}
