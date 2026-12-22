import { describe, expect, it } from 'vitest'
import { isPasswordTooLong } from './password'

describe('isPasswordTooLong', () => {
  it.each([
    ['72 plain letters', 'a'.repeat(72)],
    ['36 letters with a diacritic', 'ș'.repeat(36)],
    ['nothing', ''],
  ])('takes %s', (_, password) => {
    expect(isPasswordTooLong(password)).toBe(false)
  })

  it.each([
    ['73 plain letters', 'a'.repeat(73)],
    ['40 letters with a diacritic: 80 bytes', 'ș'.repeat(40)],
    ['19 emoji: 76 bytes', '🙂'.repeat(19)],
  ])('refuses %s, as the server does', (_, password) => {
    expect(isPasswordTooLong(password)).toBe(true)
  })
})
