import { describe, expect, it } from 'vitest'
import { CALIBRATION_MIN, calibrationLine, guessedRightLine, optionConfidenceLine } from '@/lib/confidence'

describe('calibrationLine', () => {
  it('says nothing until there are enough sure answers', () => {
    expect(calibrationLine(null)).toBeNull()
    expect(calibrationLine(undefined)).toBeNull()
    expect(calibrationLine({ sure: CALIBRATION_MIN - 1, sureCorrect: CALIBRATION_MIN - 1 })).toBeNull()
  })

  it('says how many of the sure answers were right', () => {
    expect(calibrationLine({ sure: 10, sureCorrect: 8 })).toBe('Când ai zis „Știu sigur”, ai avut dreptate la 8 din 10.')
  })
})

describe('optionConfidenceLine', () => {
  it('says nothing when nobody who chose the option said how sure they were', () => {
    expect(optionConfidenceLine({ correct: false, rated: 0, sure: 0, guessed: 0 })).toBeNull()
    expect(optionConfidenceLine({ correct: false })).toBeNull() // statistics cached before V117
  })

  it('counts the sure ones on a wrong option, and calls it a misconception when most were sure', () => {
    expect(optionConfidenceLine({ correct: false, rated: 3, sure: 1, guessed: 2 })).toBe('1 din 3 au zis „Știu sigur”.')
    expect(optionConfidenceLine({ correct: false, rated: 3, sure: 2, guessed: 0 }))
      .toBe('2 din 3 au zis „Știu sigur”: o confuzie de lămurit, nu o ghicire.')
    expect(optionConfidenceLine({ correct: false, rated: 1, sure: 1, guessed: 0 })).toBe('1 din 1 au zis „Știu sigur”.')
  })

  it('counts the guesses on the right option', () => {
    expect(optionConfidenceLine({ correct: true, rated: 4, sure: 1, guessed: 3 })).toBe('3 din 4 au zis „Am ghicit”.')
    expect(optionConfidenceLine({ correct: true, rated: 4, sure: 4, guessed: 0 })).toBeNull()
  })
})

describe('guessedRightLine', () => {
  it('warns that the correct rate says too much', () => {
    expect(guessedRightLine({ guessed: 3, rated: 4 })).toBe(
      'Procentul spune prea mult: 3 din 4 elevi care au răspuns corect și au spus cât de siguri sunt au zis „Am ghicit”.')
  })
})
