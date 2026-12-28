import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api/client'
import { MAX_REPORTS, forgetReports, reportClientError, reportUncaughtErrors } from '@/lib/clientErrors'
import { reloadState } from '@/lib/staleBuild'

const fetchMock = vi.fn()

const reports = () => fetchMock.mock.calls.map(([, options]) => JSON.parse(options.body))

beforeEach(() => {
  forgetReports()
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  window.history.replaceState(null, '', '/quizzes/7/take?token=secret')
})

afterEach(() => {
  reloadState.forNewBuild = false
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('reportClientError', () => {
  it('sends what broke and on which page, without the address\'s query', () => {
    reportClientError('RENDER', new TypeError('x is undefined'))

    expect(fetchMock).toHaveBeenCalledWith('/api/public/client-errors', expect.objectContaining({ method: 'POST', keepalive: true }))
    const [report] = reports()
    expect(report).toMatchObject({ kind: 'RENDER', page: '/quizzes/7/take', message: 'TypeError: x is undefined' })
    expect(report.stack).toContain('x is undefined')
  })

  it('keeps to the lengths the server takes', () => {
    const error = new Error('m'.repeat(9000))

    reportClientError('ERROR', error)

    expect(reports()[0].message).toHaveLength(500)
    expect(reports()[0].stack).toHaveLength(4000)
  })

  it('tells the same error once, and stops after a few different ones', () => {
    reportClientError('ERROR', new Error('same'))
    reportClientError('ERROR', new Error('same'))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    for (let i = 0; i < 20; i++) reportClientError('ERROR', new Error(`other ${i}`))
    expect(fetchMock).toHaveBeenCalledTimes(MAX_REPORTS)
  })

  it.each([
    ['an answer of the server', new ApiError(500, '')],
    ['no connection (Chrome)', new TypeError('Failed to fetch')],
    ['no connection (Safari)', new TypeError('Load failed')],
    ['a request given up', new DOMException('The operation was aborted.', 'AbortError')],
    ['a browser\'s own notice', 'ResizeObserver loop completed with undelivered notifications.'],
    ['a browser extension', Object.assign(new Error('boom'), { stack: 'Error: boom\n at chrome-extension://abc/x.js:1:1' })],
  ])('leaves out %s', (_, error) => {
    reportClientError('REJECTION', error)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('tells of a page that fell even when the cause is an answer of the server', () => {
    reportClientError('RENDER', new ApiError(500, ''))

    expect(reports()[0].message).toBe('Error: API error: 500')
  })

  it('tells of a page whose file could not be loaded, but not while the new version is loading', () => {
    const missing = new TypeError('Failed to fetch dynamically imported module: /assets/Take-a1.js')
    reloadState.forNewBuild = true
    reportClientError('REJECTION', missing)
    expect(fetchMock).not.toHaveBeenCalled()

    reloadState.forNewBuild = false
    reportClientError('REJECTION', missing)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('a report that does not leave makes no second error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)

    reportClientError('ERROR', new Error('offline'))
    await new Promise((resolve) => setTimeout(resolve, 10))

    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })
})

describe('reportUncaughtErrors', () => {
  it('hears errors and rejected promises nobody caught, until it is stopped', () => {
    const stop = reportUncaughtErrors()
    const rejection = () => Object.assign(new Event('unhandledrejection'), { reason: new Error('promise') })

    window.dispatchEvent(new ErrorEvent('error', { error: new Error('script'), message: 'script' }))
    window.dispatchEvent(new ErrorEvent('error', { message: 'no object', filename: '/assets/a.js', lineno: 3, colno: 9 }))
    window.dispatchEvent(rejection())

    expect(reports()).toMatchObject([
      { kind: 'ERROR', message: 'Error: script' },
      { kind: 'ERROR', message: 'no object', stack: '/assets/a.js:3:9' },
      { kind: 'REJECTION', message: 'Error: promise' },
    ])

    stop()
    forgetReports()
    window.dispatchEvent(rejection())
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
