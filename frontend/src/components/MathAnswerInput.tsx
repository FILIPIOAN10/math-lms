import { useEffect, useRef, useState } from 'react'

/** What the component needs from a MathLive field (a fake one in the tests). */
export interface MathFieldLike extends HTMLElement {
  value: string
  disabled?: boolean
  mathVirtualKeyboardPolicy?: string
  smartFence?: boolean
}

export type MathFieldFactory = () => MathFieldLike

/** Grade 8, not a whole calculator: the keys the guide asks for, the digits and a way to move and delete. */
const KEYBOARD_ROWS = [
  ['7', '8', '9', '\\frac{#@}{#?}', '\\sqrt{#0}', '#@^{2}', '#@^{#?}'],
  ['4', '5', '6', '\\pi', '\\cdot', '(', ')'],
  ['1', '2', '3', '\\le', '\\ge', '-', '+'],
  ['0', '{,}', '[left]', '[right]', '[backspace]'],
]

let loaded: Promise<MathFieldFactory> | null = null

/**
 * MathLive, fetched the first time a student opens the math keyboard (it is big, and most answers are plain numbers).
 * Its fonts come from our own /mathlive/fonts (the CSP allows no other), no sounds, and only our keys. A failed fetch
 * (the network dropped) is not kept: the next "fx" tries again.
 */
export function loadMathLive(): Promise<MathFieldFactory> {
  loaded ??= import('mathlive')
    .then(({ MathfieldElement }) => {
      MathfieldElement.fontsDirectory = '/mathlive/fonts'
      MathfieldElement.soundsDirectory = null
      const keyboard = window.mathVirtualKeyboard
      if (keyboard) {
        keyboard.layouts = [{ label: 'Mate', rows: KEYBOARD_ROWS }]
      }
      return () => new MathfieldElement() as unknown as MathFieldLike
    })
    .catch((e: unknown) => {
      loaded = null
      throw e
    })
  return loaded
}

/**
 * 3.2: a formula box. The student sees the fraction, the root, the power drawn, not code; on a phone the keyboard above
 * has those keys. `value` and `onChange` are LaTeX (the server reads \frac{3}{4} as 3/4).
 */
export function MathAnswerInput({ id, label, value, disabled, onChange, onCommit, onUnavailable, load = loadMathLive }: {
  id: string
  label: string
  value: string
  disabled?: boolean
  onChange: (latex: string) => void
  onCommit?: () => void
  /** MathLive could not be loaded: the caller shows another box instead (without it, this one says so). */
  onUnavailable?: () => void
  /** Injected in tests. */
  load?: () => Promise<MathFieldFactory>
}) {
  const host = useRef<HTMLDivElement>(null)
  const field = useRef<MathFieldLike | null>(null)
  const handlers = useRef({ onChange, onCommit, onUnavailable })
  handlers.current = { onChange, onCommit, onUnavailable }
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    load()
      .then((create) => {
        if (cancelled || !host.current) return
        const element = create()
        element.id = id
        element.setAttribute('aria-label', label)
        element.setAttribute('data-testid', 'math-answer')
        element.mathVirtualKeyboardPolicy = 'auto'
        element.smartFence = true
        element.value = value
        element.className = 'block w-full min-w-44 rounded-md border border-input bg-background px-2 py-1.5 text-lg'
        element.addEventListener('input', () => handlers.current.onChange(element.value))
        element.addEventListener('change', () => handlers.current.onCommit?.())
        element.addEventListener('focusout', () => handlers.current.onCommit?.())
        host.current.replaceChildren(element)
        field.current = element
      })
      .catch(() => {
        if (cancelled) return
        if (handlers.current.onUnavailable) handlers.current.onUnavailable()
        else setFailed(true)
      })
    return () => {
      cancelled = true
      field.current?.remove()
      field.current = null
    }
    // The field is made once; value and disabled are kept in step below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, id])

  useEffect(() => {
    if (field.current && field.current.value !== value) field.current.value = value
  }, [value])

  useEffect(() => {
    if (field.current) field.current.disabled = disabled ?? false
  }, [disabled])

  if (failed) {
    return <p role="alert" className="text-sm text-destructive">Tastatura matematică nu s-a putut încărca. Scrie răspunsul în căsuța obișnuită.</p>
  }
  return <div ref={host} className="w-full sm:w-72"><span className="text-sm text-muted-foreground">Se încarcă tastatura…</span></div>
}
