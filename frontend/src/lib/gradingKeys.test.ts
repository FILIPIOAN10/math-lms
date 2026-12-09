import { describe, expect, it } from 'vitest'
import { activePicker, givePoints, gradingKey, isTypingTarget, neighbourPaper, stepPicker } from '@/lib/gradingKeys'

const press = (key: string, over: Partial<KeyboardEvent> = {}, target: EventTarget | null = document.body) =>
  ({ key, ctrlKey: false, metaKey: false, altKey: false, target, ...over }) as KeyboardEvent

describe('gradingKey', () => {
  it('reads N, P, C and ?, in either case', () => {
    expect(gradingKey(press('n'), false)).toBe('next')
    expect(gradingKey(press('P'), false)).toBe('prev')
    expect(gradingKey(press('c'), false)).toBe('comment')
    expect(gradingKey(press('?'), false)).toBe('help')
    expect(gradingKey(press('x'), false)).toBeNull()
  })

  it('stays out of the way of typing, browser shortcuts and open dialogs', () => {
    const textarea = document.createElement('textarea')
    expect(gradingKey(press('n', {}, textarea), false)).toBeNull()
    expect(gradingKey(press('c', { ctrlKey: true }), false)).toBeNull()
    expect(gradingKey(press('p', { metaKey: true }), false)).toBeNull()
    expect(gradingKey(press('n'), true)).toBeNull()
  })

  it('counts text boxes as typing, buttons and radios not', () => {
    const text = document.createElement('input')
    const radio = document.createElement('input')
    radio.type = 'radio'
    expect(isTypingTarget(text)).toBe(true)
    expect(isTypingTarget(radio)).toBe(false)
    expect(isTypingTarget(document.createElement('button'))).toBe(false)
  })
})

describe('digits, J / K and Enter', () => {
  it('a digit is points; in a text box or with Ctrl it is nothing; one the picker handled is nothing', () => {
    expect(gradingKey(press('3'), false)).toEqual({ kind: 'points', value: 3 })
    expect(gradingKey(press('3', {}, document.createElement('textarea')), false)).toBeNull()
    expect(gradingKey(press('3', { ctrlKey: true }), false)).toBeNull()
    expect(gradingKey({ ...press('3'), defaultPrevented: true }, false)).toBeNull()
  })

  it('J / K move between questions; Enter finishes only when no button has the focus', () => {
    expect(gradingKey(press('j'), false)).toBe('itemNext')
    expect(gradingKey(press('K'), false)).toBe('itemPrev')
    expect(gradingKey(press('Enter'), false)).toBe('finish')
    expect(gradingKey(press('Enter', {}, document.createElement('button')), false)).toBeNull()
  })

  it('Enter held down finishes once: its repeats would finalise the next paper unseen', () => {
    expect(gradingKey(press('Enter', { repeat: true }), false)).toBeNull()
  })
})

/** Two questions worth 2 p and 3 p, as PointsPicker draws them; `picked` = the first one's points. */
function page(picked: number | null = null): { root: HTMLElement; clicks: string[] } {
  const root = document.createElement('div')
  const clicks: string[] = []
  ;[2, 3].forEach((max, q) => {
    const group = document.createElement('span')
    group.setAttribute('data-points-picker', '')
    for (let n = 0; n <= max; n++) {
      const b = document.createElement('button')
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-checked', String(q === 0 && picked === n))
      b.tabIndex = n === 0 ? 0 : -1
      b.addEventListener('click', () => clicks.push(`q${q}=${n}`))
      group.append(b)
    }
    root.append(group)
  })
  document.body.append(root)
  return { root, clicks }
}

describe('the active question', () => {
  it('is the focused one, else the first without points', () => {
    const { root } = page(1)
    const [first, second] = root.querySelectorAll<HTMLElement>('[data-points-picker]')
    expect(activePicker(root, null)).toBe(second)
    expect(activePicker(root, first.querySelector('button'))).toBe(first)
    root.remove()
  })

  it('a digit presses that button; above the question\'s points it is refused', () => {
    const { root, clicks } = page()
    const first = activePicker(root, null)!
    expect(givePoints(root, first, 3)).toBe('too-high')
    expect(givePoints(root, first, 2)).toBe('given')
    expect(clicks).toEqual(['q0=2'])
    root.remove()
  })

  it('J goes to the next question\'s button', () => {
    const { root } = page()
    const [first, second] = root.querySelectorAll<HTMLElement>('[data-points-picker]')
    expect(stepPicker(root, first.querySelector('button'), 1)).toBe(true)
    expect(second.contains(document.activeElement)).toBe(true)
    expect(stepPicker(root, document.activeElement, 1)).toBe(false)
    root.remove()
  })
})

describe('neighbourPaper', () => {
  it('finds the next and the previous paper, none past the ends', () => {
    expect(neighbourPaper([4, 7, 9], 7, 1)).toBe(9)
    expect(neighbourPaper([4, 7, 9], 7, -1)).toBe(4)
    expect(neighbourPaper([4, 7, 9], 9, 1)).toBeNull()
    expect(neighbourPaper([4, 7, 9], 3, 1)).toBeNull()
  })
})
