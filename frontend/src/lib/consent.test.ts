import { describe, expect, it } from 'vitest'
import type { PrivacyInfo, StudentConsent } from '@/lib/api'
import { aiSentence, answeredText, asksAboutAi, consentPoints, consentStatus } from '@/lib/consent'

const privacy = (over: Partial<PrivacyInfo> = {}): PrivacyInfo => ({
  operator: 'Școala 1', contact: 'date@scoala.ro', version: '2026-12-23', aiQuestions: false, aiPhotos: false, ...over,
})

const consent = (over: Partial<StudentConsent> = {}): StudentConsent => ({
  studentId: 1, state: 'NOT_ASKED', parentEmail: null, sentAt: null, answeredBy: null, answeredAt: null,
  parentName: null, ai: false, erasureRequested: false, ...over,
})

describe('the words of the agreement', () => {
  it('asks about AI only where a function that reads pupils’ work is on', () => {
    expect(asksAboutAi(null)).toBe(false)
    expect(asksAboutAi(privacy())).toBe(false)
    expect(asksAboutAi(privacy({ aiQuestions: true }))).toBe(true)
    expect(asksAboutAi(privacy({ aiPhotos: true }))).toBe(true)
  })

  it('says exactly what the AI may read here, and nothing that is off', () => {
    expect(aiSentence(privacy({ aiQuestions: true }), 'tale'))
      .toBe('Google (Gemini) poate citi întrebările tale din căsuța „Nu înțeleg…”. Numele contului nu pleacă din aplicație.')
    expect(aiSentence(privacy({ aiQuestions: true, aiPhotos: true }), 'lui Ana'))
      .toBe('Google (Gemini) poate citi întrebările lui Ana din căsuța „Nu înțeleg…” și pozele rezolvărilor lui Ana,'
        + ' ca profesorul să primească o propunere de punctaj. Numele contului nu pleacă din aplicație.')
  })

  it('speaks to the student about their data, to a parent about the child’s, and on paper about any child', () => {
    const own = consentPoints(null, null).map((point) => point.text).join(' ')
    expect(own).toContain('emailul tău')
    const parents = consentPoints('Ana Pop', null).map((point) => point.text).join(' ')
    expect(parents).toContain('emailul lui Ana Pop')
    expect(parents).not.toContain('tău')
    const paper = consentPoints('copilul', null).map((point) => point.text).join(' ')
    expect(paper).toContain('emailul copilului')
    expect(paper).not.toContain('lui copilul')
  })

  it('names first who answers for the data, and leaves the line out when nobody is named', () => {
    expect(consentPoints(null, privacy())[0]).toEqual({ label: 'Cine răspunde de date', text: 'Școala 1 (date@scoala.ro).' })
    expect(consentPoints(null, privacy({ contact: '' }))[0].text).toBe('Școala 1.')
    expect(consentPoints(null, privacy({ operator: '', contact: '' }))[0].label).toBe('Ce păstrăm')
  })

  it('tells the teacher where each student stands', () => {
    expect(consentStatus(consent())).toBe('Elevul nu a răspuns încă')
    expect(consentStatus(consent({ state: 'WAITING', parentEmail: 'mama@x.ro', sentAt: '2026-12-20T10:00:00Z' })))
      .toMatch(/Cerere trimisă la mama@x\.ro, pe 20 dec/)
    expect(consentStatus(consent({ state: 'TO_CONFIRM', answeredBy: 'STUDENT', answeredAt: '2026-12-21T10:00:00Z' })))
      .toMatch(/^Spune că are 16 ani împliniți, pe 21 dec/)
    expect(consentStatus(consent({
      state: 'TO_CONFIRM', answeredBy: 'PARENT_EMAIL', parentName: 'Maria Pop', parentEmail: 'mama@x.ro', answeredAt: '2026-12-21T10:00:00Z',
    }))).toMatch(/^Maria Pop a răspuns de la mama@x\.ro, pe 21 dec/)
    expect(consentStatus(consent({ state: 'REFUSED' }))).toBe('Părintele nu e de acord')
    expect(consentStatus(consent({ state: 'REFUSED', erasureRequested: true }))).toContain('cere ștergerea datelor')
    expect(consentStatus(consent({ state: 'WITHDRAWN', answeredBy: 'PARENT_EMAIL', answeredAt: '2026-12-21T10:00:00Z' })))
      .toBe('Elevul a retras acordul dat de un părinte')
    expect(consentStatus(consent({ state: 'GIVEN', answeredBy: 'PAPER', answeredAt: '2026-12-21T10:00:00Z' })))
      .toMatch(/Acord dat pe hârtie, notat de profesor, pe 21 dec/)
  })

  it('has words for everyone who can answer', () => {
    for (const by of ['STUDENT', 'PARENT_EMAIL', 'PARENT_ACCOUNT', 'PAPER'] as const) {
      expect(answeredText(by, '2026-12-21T10:00:00Z')).not.toMatch(/undefined|null/)
    }
    expect(answeredText(null, '2026-12-21T10:00:00Z')).toMatch(/^pe 21 dec/)
  })
})
