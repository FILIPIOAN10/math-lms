import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StartedAttemptDto } from '@/lib/api'
import { ONE_PER_SCREEN_KEY } from '@/lib/onePerScreen'
import { headingId, useQuestionNavigation } from '@/lib/useQuestionNavigation'

const attempt = (attemptId: number) => ({ attemptId } as StartedAttemptDto)

describe('useQuestionNavigation', () => {
  afterEach(() => localStorage.clear())

  it('"Revin la ea" marks are kept per attempt on this device', () => {
    const first = renderHook(() => useQuestionNavigation(attempt(71)))
    act(() => first.result.current.toggleFlag(3))
    expect([...first.result.current.flagged]).toEqual([3])
    first.unmount()

    const again = renderHook(() => useQuestionNavigation(attempt(71)))
    expect([...again.result.current.flagged]).toEqual([3])
    act(() => again.result.current.toggleFlag(3))
    expect(again.result.current.flagged.size).toBe(0)

    const other = renderHook(() => useQuestionNavigation(attempt(72)))
    expect(other.result.current.flagged.size).toBe(0)
  })

  it('without an attempt nothing can be marked', () => {
    const { result } = renderHook(() => useQuestionNavigation(null))
    act(() => result.current.toggleFlag(3))
    expect(result.current.flagged.size).toBe(0)
  })

  it('goToItem focuses the question\'s heading and makes it the current one', () => {
    function Page() {
      const nav = useQuestionNavigation(attempt(73))
      return (
        <>
          <h2 id={headingId(1)} tabIndex={-1}>Întrebarea 1</h2>
          <h2 id={headingId(2)} tabIndex={-1}>Întrebarea 2</h2>
          <button onClick={() => nav.goToItem(2)}>du-te</button>
          <output data-testid="current">{String(nav.currentItem)}</output>
        </>
      )
    }
    render(<Page />)
    fireEvent.click(screen.getByText('du-te'))
    expect(screen.getByTestId('current')).toHaveTextContent('2')
    expect(document.activeElement).toBe(screen.getByText('Întrebarea 2'))
  })

  it('goToItem to a question not on the page does nothing', () => {
    const { result } = renderHook(() => useQuestionNavigation(attempt(74)))
    act(() => result.current.goToItem(99))
    expect(result.current.currentItem).toBeNull()
  })

  it('one per screen is remembered on this device and the focus goes to the first question', () => {
    function Page() {
      const nav = useQuestionNavigation(attempt(75))
      return (
        <>
          <h2 id={headingId(1)} tabIndex={-1}>Întrebarea 1</h2>
          <button onClick={() => nav.switchOnePerScreen(1)}>comută</button>
          <output data-testid="mode">{String(nav.onePerScreen)}</output>
        </>
      )
    }
    render(<Page />)
    fireEvent.click(screen.getByText('comută'))
    expect(screen.getByTestId('mode')).toHaveTextContent('true')
    expect(localStorage.getItem(ONE_PER_SCREEN_KEY)).not.toBeNull()
    expect(document.activeElement).toBe(screen.getByText('Întrebarea 1'))
  })

  it('a sideways swipe steps through the questions only in one-per-screen', () => {
    const step = vi.fn()
    const { result } = renderHook(() => useQuestionNavigation(attempt(76)))
    expect(result.current.swipeHandlers(step)).toEqual({})

    act(() => result.current.switchOnePerScreen(1))
    const handlers = result.current.swipeHandlers(step) as Required<ReturnType<typeof result.current.swipeHandlers>>
    const container = document.createElement('div')
    const touch = (x: number, y: number) => ({ clientX: x, clientY: y })
    handlers.onTouchStart!({ touches: [touch(300, 100)], target: container, currentTarget: container } as never)
    handlers.onTouchEnd!({ changedTouches: [touch(100, 105)] } as never)
    expect(step).toHaveBeenCalledWith(1)

    handlers.onTouchStart!({ touches: [touch(100, 100)], target: container, currentTarget: container } as never)
    handlers.onTouchEnd!({ changedTouches: [touch(300, 100)] } as never)
    expect(step).toHaveBeenLastCalledWith(-1)

    step.mockClear()
    handlers.onTouchStart!({ touches: [touch(100, 100)], target: container, currentTarget: container } as never)
    handlers.onTouchEnd!({ changedTouches: [touch(105, 300)] } as never) // a scroll down, not a swipe
    expect(step).not.toHaveBeenCalled()
  })
})
