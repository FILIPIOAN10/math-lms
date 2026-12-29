import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ShowMore } from '@/components/ShowMore'

afterEach(() => vi.unstubAllGlobals())

describe('ShowMore', () => {
  it('asks for one more by itself when it comes near the screen, and again while it is still near', () => {
    const observers: { near: () => void; disconnect: ReturnType<typeof vi.fn> }[] = []
    vi.stubGlobal('IntersectionObserver', class {
      disconnect = vi.fn()
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        observers.push({ near: () => callback([{ isIntersecting: true }]), disconnect: this.disconnect })
      }
      observe() {}
    })
    const onMore = vi.fn()
    const { rerender } = render(<ShowMore remaining={3} onMore={onMore} />)
    act(() => observers[0].near())
    expect(onMore).toHaveBeenCalledExactlyOnceWith(1)

    rerender(<ShowMore remaining={2} onMore={onMore} />)
    expect(observers[0].disconnect).toHaveBeenCalled()
    expect(observers).toHaveLength(2) // a new watch, which tells at once whether it is still near
    rerender(<ShowMore remaining={0} onMore={onMore} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('gives ten at a press', async () => {
    const onMore = vi.fn()
    render(<ShowMore remaining={30} onMore={onMore} />)
    await userEvent.click(screen.getByRole('button', { name: 'Arată încă (mai sunt 30)' }))
    expect(onMore).toHaveBeenCalledExactlyOnceWith(10)
  })
})
