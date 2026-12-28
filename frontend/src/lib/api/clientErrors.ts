import { send } from './client'

/** RENDER: the page fell and the error screen shows; the other two may pass unnoticed by the person. */
export type ClientErrorKind = 'RENDER' | 'ERROR' | 'REJECTION'

export interface ClientErrorReport {
  kind: ClientErrorKind
  page: string
  message: string
  stack: string
}

/**
 * Tells the server about an error in this browser. Through `send`, not `apiFetch`: a report must not sign anyone in
 * again, nor make pages reload their data. `keepalive`: it still leaves when the person closes the broken page.
 */
export async function sendClientError(report: ClientErrorReport): Promise<void> {
  await send('/public/client-errors', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    keepalive: true,
  })
}
