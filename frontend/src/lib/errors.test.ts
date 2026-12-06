import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { PdfProcessingError } from '@/lib/pdfPages'
import { CONNECTION_MESSAGE, errorKind, errorMessage, kindOfMessage, NOT_FOUND_MESSAGE, TOO_LARGE_MESSAGE } from '@/lib/errors'

describe('errorMessage', () => {
  it("shows the server's Romanian sentence as is", () => {
    expect(errorMessage(new ApiError(409, 'Quiz-ul este deja dat ca temă acestei clase — modifică termenul')))
      .toBe('Quiz-ul este deja dat ca temă acestei clase — modifică termenul')
  })

  it('turns a technical "not found" into a plain sentence', () => {
    expect(errorMessage(new ApiError(404, 'No SchoolClass with id 2'))).toBe(NOT_FOUND_MESSAGE)
    expect(errorMessage(new ApiError(404, ''))).toBe(NOT_FOUND_MESSAGE)
  })

  it('keeps a "not found" already written for people', () => {
    expect(errorMessage(new ApiError(404, 'Nu există elevul 4.'))).toBe('Nu există elevul 4.')
  })

  it('F8: explains the two-step sign-in gate instead of showing its code', () => {
    const message = errorMessage(new ApiError(403, 'TWO_FACTOR_SETUP_REQUIRED'))
    expect(message).not.toContain('TWO_FACTOR')
    expect(message).toMatch(/autentificarea în doi pași/)
    expect(message).toMatch(/Contul meu/)
  })

  it('says an upload was too big instead of showing the proxy page', () => {
    const nginx = '<html> <head><title>413 Request Entity Too Large</title></head> <body></body> </html>'
    expect(errorMessage(new ApiError(413, nginx))).toBe(TOO_LARGE_MESSAGE)
    expect(errorMessage(new ApiError(413, '{"status":413}'))).toBe(TOO_LARGE_MESSAGE)
  })

  it('never shows an HTML page as if it were a sentence', () => {
    expect(errorMessage(new ApiError(400, '<html><body>Bad Request</body></html>'))).toBe('Operația a eșuat. Reîncearcă.')
  })

  it('hides JSON and anything unexpected behind a generic line', () => {
    expect(errorMessage(new ApiError(400, '{"status":400}'))).toBe('Operația a eșuat. Reîncearcă.')
  })

  it("shows the app's own sentence when the browser itself failed (a photo it could not open), never a generic line", () => {
    expect(errorMessage(new Error('Imaginea nu poate fi deschisă. Salveaz-o ca JPG sau PNG și încearcă din nou.')))
      .toBe('Imaginea nu poate fi deschisă. Salveaz-o ca JPG sau PNG și încearcă din nou.')
  })

  it('shows why a PDF could not be read (too big, too many pages), not a generic line', () => {
    expect(errorMessage(new PdfProcessingError('PDF-ul trebuie să aibă cel mult 30 MB.')))
      .toBe('PDF-ul trebuie să aibă cel mult 30 MB.')
  })

  it("still hides the browser's own technical errors", () => {
    expect(errorMessage(new DOMException('The operation is insecure.', 'SecurityError'))).toBe('Operația a eșuat. Reîncearcă.')
    expect(errorMessage(new RangeError('Invalid array length'))).toBe('Operația a eșuat. Reîncearcă.')
  })

  it('says it plainly when the server could not be reached', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toBe(CONNECTION_MESSAGE)
  })

  it.each([502, 503, 504])('says the same for a %i, never showing the proxy\'s own page', (status) => {
    const page = '<html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center></body></html>'
    expect(errorMessage(new ApiError(status, page))).toBe(CONNECTION_MESSAGE)
    expect(errorMessage(new ApiError(status, ''))).toBe(CONNECTION_MESSAGE)
  })

  it('keeps a sentence the server wrote itself on a 503', () => {
    expect(errorMessage(new ApiError(503, 'Tutorul nu răspunde acum.'))).toBe('Tutorul nu răspunde acum.')
  })
})

describe('errorKind', () => {
  it('no answer is offline, 403 forbidden, 404 not found, the rest a server error', () => {
    expect(errorKind(new TypeError('Failed to fetch'))).toBe('offline')
    expect(errorKind(new ApiError(0, ''))).toBe('offline')
    expect(errorKind(new ApiError(502, '<html>bad gateway</html>'))).toBe('offline')
    expect(errorKind(new ApiError(403, 'Nu ai acces.'))).toBe('forbidden')
    expect(errorKind(new ApiError(404, 'No Quiz with id 5'))).toBe('notFound')
    expect(errorKind(new ApiError(500, ''))).toBe('server')
  })

  it('reads the kind back from the words errorMessage wrote', () => {
    expect(kindOfMessage(CONNECTION_MESSAGE)).toBe('offline')
    expect(kindOfMessage(NOT_FOUND_MESSAGE)).toBe('notFound')
    expect(kindOfMessage('Testul nu s-a încărcat.')).toBe('server')
  })
})
