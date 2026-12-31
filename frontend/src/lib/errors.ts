/** What the user sees instead of a technical "not found" from the server ("No SchoolClass with id 2"). */
export const NOT_FOUND_MESSAGE = 'Nu am găsit ce cauți — poate a fost șters sau nu ai acces la el.'

/** The request never got an answer: said as it is, not as "the operation failed". */
export const CONNECTION_MESSAGE = 'Nu ne putem conecta la server. Verifică internetul.'

/** 413 from the proxy (its own HTML page) or from Spring (JSON): the upload is over the server's limit. */
export const TOO_LARGE_MESSAGE = 'Fișierele trimise sunt prea mari pentru server. Trimite mai puține pagini odată.'

/** F8: the staff gate answers with a code, not a sentence (TwoFactorEnrolmentGate.SETUP_REQUIRED). */
const TWO_FACTOR_SETUP_MESSAGE =
  'Activează întâi autentificarea în doi pași din Contul meu — până atunci paginile de profesor nu se deschid.'

/**
 * Turns a failed API call into a line for the UI. The *ExceptionHandler classes answer with a plain-text body,
 * usually a Romanian sentence written for the user, shown as is. Two kinds are not: Spring's own errors (e.g. a
 * too-large upload) come back as JSON, and "not found" answers are English and technical ("No Quiz with id 5") -
 * those become a plain sentence instead, as does the code of the F8 two-step sign-in gate.
 */
export function errorMessage(e: unknown): string {
  const { body, status } = (e ?? {}) as { body?: string; status?: number }
  // What fetch throws with no answer at all, and what the proxy answers when the backend is down: its own HTML page
  // would otherwise pass for a sentence meant for the user. The backend's own 503 is a sentence ("the tutor is not
  // reachable") and stays one.
  const gateway = status === 502 || status === 503 || status === 504
  if (e instanceof TypeError || (gateway && (!body || body.trimStart().startsWith('<')))) {
    return CONNECTION_MESSAGE
  }
  if (status === 413) {
    return TOO_LARGE_MESSAGE
  }
  if (status === 404 && (!body || /^No\b/.test(body))) {
    return NOT_FOUND_MESSAGE
  }
  if (body === 'TWO_FACTOR_SETUP_REQUIRED') {
    return TWO_FACTOR_SETUP_MESSAGE
  }
  // A page of HTML (a proxy's error page) is never a sentence for the user, however short.
  if (body && body.length > 0 && body.length < 600 && !body.startsWith('{') && !body.trimStart().startsWith('<')) {
    return body
  }
  // A failure in the browser before any request (lib/image, lib/inkDraft: „Imaginea nu poate fi deschisă…”) is thrown
  // as a plain Error with a sentence for the user: shown as is, like lib/pdfPages' PdfProcessingError („PDF-ul trebuie
  // să aibă cel mult 30 MB.”). The browser's own (DOMException, RangeError, …) are not.
  const ours = e instanceof Error && (e.constructor === Error || e.name === 'PdfProcessingError')
  if (status === undefined && ours && e.message && e.message.length < 300) {
    return e.message
  }
  return 'Operația a eșuat. Reîncearcă.'
}

/** The request got no answer at all (no internet, a cut connection), as opposed to a refusal or a server's error. */
export function isNoAnswer(e: unknown): boolean {
  return e instanceof TypeError || (e as { status?: number } | null)?.status === 0
}

/** What kind of failure a page shows (components/ErrorState): each has its own picture, words and way forward. */
export type ErrorKind = 'offline' | 'forbidden' | 'notFound' | 'server'

/** The kind of a failed API call, by what came back: nothing at all → offline, 403, 404, anything else → server. */
export function errorKind(e: unknown): ErrorKind {
  const { body, status } = (e ?? {}) as { body?: string; status?: number }
  const gateway = status === 502 || status === 503 || status === 504
  if (isNoAnswer(e) || (gateway && (!body || body.trimStart().startsWith('<')))) return 'offline'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'notFound'
  return 'server'
}

/**
 * The kind behind a message a page already turned into words (most pages keep only `errorMessage(e)`): the two
 * sentences errorMessage writes itself say which; a browser that knows it is offline is offline whatever the words.
 */
export function kindOfMessage(message: string): ErrorKind {
  if (message === CONNECTION_MESSAGE || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'offline'
  if (message === NOT_FOUND_MESSAGE) return 'notFound'
  return 'server'
}
