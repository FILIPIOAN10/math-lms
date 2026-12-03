import { beforeEach, describe, expect, it } from 'vitest'
import { chooseTextSize, initTextSize, readTextSize, TEXT_SIZE_KEY } from '@/lib/textSize'

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-text-size')
})

describe('text size', () => {
  it('is normal when nothing or something unknown is saved', () => {
    expect(readTextSize()).toBe('normal')
    localStorage.setItem(TEXT_SIZE_KEY, 'huge')
    expect(readTextSize()).toBe('normal')
  })

  it('a pick is remembered and put on <html>; normal takes it off again', () => {
    chooseTextSize('xlarge')
    expect(readTextSize()).toBe('xlarge')
    expect(document.documentElement.dataset.textSize).toBe('xlarge')
    chooseTextSize('normal')
    expect(localStorage.getItem(TEXT_SIZE_KEY)).toBeNull()
    expect(document.documentElement.hasAttribute('data-text-size')).toBe(false)
  })

  it('at start-up applies the saved size', () => {
    localStorage.setItem(TEXT_SIZE_KEY, 'large')
    initTextSize()
    expect(document.documentElement.dataset.textSize).toBe('large')
  })
})
