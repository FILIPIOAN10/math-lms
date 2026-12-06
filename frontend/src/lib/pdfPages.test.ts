import { describe, expect, it } from 'vitest'
import { pdfPageImages } from '@/lib/pdfPages'

const MB = 1024 * 1024

async function firstError(file: File): Promise<string> {
  try {
    for await (const page of pdfPageImages(file, 2000, 0.85, 5)) void page
    return 'no error'
  } catch (e) {
    return (e as Error).message
  }
}

describe('pdfPageImages', () => {
  it('takes a PDF of up to 30 MB and refuses a larger one', async () => {
    const notAPdf = new File([new Uint8Array(30 * MB)], 'mare.pdf', { type: 'application/pdf' })
    expect(await firstError(notAPdf)).toBe('Fișierul nu este un PDF valid.')
    const tooBig = new File([new Uint8Array(30 * MB + 1)], 'prea-mare.pdf', { type: 'application/pdf' })
    expect(await firstError(tooBig)).toBe('PDF-ul trebuie să aibă cel mult 30 MB.')
  })
})
