import { describe, expect, it } from 'vitest'
import { paperUrl, printPageUrl, sectionHeadings, SPACE_MM } from '@/lib/paperPrint'

describe('paperPrint', () => {
  it('the print page carries its options in the query, trimmed, and leaves out what is empty', () => {
    expect(printPageUrl(5, { space: 'm', qr: true, school: '  Școala nr. 3 ', date: '2026-12-21', barem: true }))
      .toBe('/admin/tipar/5?spatiu=m&qr=1&scoala=%C8%98coala+nr.+3&data=2026-12-21&barem=1')
    expect(printPageUrl(5, { space: 's', qr: false, school: '   ', date: '' })).toBe('/admin/tipar/5?spatiu=s&qr=0')
  })

  it('the QR code opens the variant of the paper', () => {
    expect(paperUrl('https://x.ro', 'tok', 'B')).toBe('https://x.ro/p/tok/B')
  })

  it('the answer space grows from small to large', () => {
    expect(SPACE_MM.s).toBeLessThan(SPACE_MM.m)
    expect(SPACE_MM.m).toBeLessThan(SPACE_MM.l)
  })

  it('a section heading only where the section changes', () => {
    expect(sectionHeadings([
      { section: 'SUBIECTUL I' }, { section: 'SUBIECTUL I' }, { section: null }, { section: 'SUBIECTUL II' }, { section: 'SUBIECTUL II' },
    ])).toEqual(['SUBIECTUL I', null, null, 'SUBIECTUL II', null])
  })
})
