import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PhotoPages, type PhotoWriting } from '@/components/PhotoPages'
import type { Stroke } from '@/lib/ink'

const alt = (page: number) => `Poza ${page}`

describe('PhotoPages, as the teacher grades (stacked)', () => {
  it('turns a sideways photo in place, without opening a window over the form', async () => {
    render(<PhotoPages stacked urls={['/p/1']} alt={alt} />)
    const image = screen.getByRole('img', { name: 'Poza 1' })
    expect(image).toHaveStyle({ transform: 'rotate(0deg)' })

    await userEvent.click(screen.getByRole('button', { name: 'Rotește poza 90°' }))

    expect(image).toHaveStyle({ transform: 'rotate(90deg)' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('switches to real size and back', async () => {
    render(<PhotoPages stacked urls={['/p/1']} alt={alt} />)
    const toggle = screen.getByRole('button', { name: '100%' })

    await userEvent.click(toggle)

    expect(screen.getByRole('button', { name: 'Potrivește' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('has a link that opens the photo in a new tab', () => {
    render(<PhotoPages stacked urls={['/p/1']} alt={alt} />)
    const link = screen.getByRole('link', { name: 'Tab nou' })
    expect(link).toHaveAttribute('href', '/p/1')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('each page has its own turn', async () => {
    render(<PhotoPages stacked urls={['/p/1', '/p/2']} alt={alt} />)

    await userEvent.click(screen.getAllByRole('button', { name: 'Rotește poza 90°' })[1])

    expect(screen.getByRole('img', { name: 'Poza 1' })).toHaveStyle({ transform: 'rotate(0deg)' })
    expect(screen.getByRole('img', { name: 'Poza 2' })).toHaveStyle({ transform: 'rotate(90deg)' })
  })

  it('still opens the large viewer on a click on the photo', async () => {
    render(<PhotoPages stacked urls={['/p/1']} alt={alt} />)
    await userEvent.click(screen.getByRole('button', { name: 'Poza 1 — deschide mare' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('PhotoPages as thumbnails', () => {
  it('has no controls', () => {
    render(<PhotoPages urls={['/p/1']} alt={alt} />)
    expect(screen.queryByRole('button', { name: 'Rotește poza 90°' })).not.toBeInTheDocument()
  })
})

describe('„Scrie pe poză”', () => {
  const line = (x: number): Stroke => ({ color: '#dc2626', size: 0.005, points: [[x, 0.5, 0.5]] })
  let save: ReturnType<typeof vi.fn<PhotoWriting['save']>>
  let flushes: Map<number, () => Promise<boolean>>
  const writing = (): PhotoWriting => ({
    save, onStatus: vi.fn(), registerFlush: (i, f) => void (f ? flushes.set(i, f) : flushes.delete(i)),
  })
  const button = (name: string) => screen.getByRole('button', { name })

  beforeEach(() => {
    save = vi.fn<PhotoWriting['save']>().mockResolvedValue(undefined)
    flushes = new Map()
    HTMLCanvasElement.prototype.setPointerCapture = vi.fn()
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never
    HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 200 }) as DOMRect
  })

  it('is offered only where it can be saved', () => {
    render(<PhotoPages stacked urls={['/p/1']} alt={alt} />)
    expect(screen.queryByRole('button', { name: 'Scrie pe poză' })).not.toBeInTheDocument()
  })

  it('a line drawn in green is saved, as fractions of the photo', async () => {
    render(<PhotoPages stacked urls={['/p/1']} alt={alt} writing={writing()} />)
    await userEvent.click(button('Scrie pe poză'))
    fireEvent.load(screen.getByRole('img', { name: 'Poza 1' }))
    await userEvent.click(button('Verde'))
    const canvas = screen.getByTestId('photo-ink')
    fireEvent.pointerDown(canvas, { pointerType: 'mouse', pointerId: 1, button: 0, clientX: 10, clientY: 20 })
    fireEvent.pointerMove(canvas, { pointerType: 'mouse', pointerId: 1, clientX: 50, clientY: 100 })
    fireEvent.pointerUp(canvas, { pointerType: 'mouse', pointerId: 1 })

    expect(await flushes.get(0)!()).toBe(true)
    expect(save).toHaveBeenCalledWith(0, [{ color: '#15803d', size: 0.005, points: [[0.1, 0.1, 0.5], [0.5, 0.5, 0.5]] }])
    expect(await screen.findByText('Salvat ✓')).toBeInTheDocument()
  })

  it('„Înapoi” takes off the last line, also one written earlier; „Șterge tot” all of them', async () => {
    render(<PhotoPages stacked urls={['/p/1']} alt={alt} ink={[[line(0.1), line(0.2), line(0.3)]]} writing={writing()} />)
    await userEvent.click(button('Scrie pe poză'))
    await userEvent.click(button('Înapoi'))
    await flushes.get(0)!()
    expect(save).toHaveBeenLastCalledWith(0, [line(0.1), line(0.2)])

    await userEvent.click(button('Șterge tot'))
    await flushes.get(0)!()
    expect(save).toHaveBeenLastCalledWith(0, [])
    expect(button('Șterge tot')).toBeDisabled()
  })

  it('what is not saved yet leaves with the page', async () => {
    const { unmount } = render(<PhotoPages stacked urls={['/p/1']} alt={alt} ink={[[line(0.1)]]} writing={writing()} />)
    await userEvent.click(button('Scrie pe poză'))
    await userEvent.click(button('Șterge tot'))
    unmount()
    await waitFor(() => expect(save).toHaveBeenCalledWith(0, []))
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('a refused save says why and can be tried again', async () => {
    save.mockRejectedValueOnce(new Error('Ai scris prea mult pe poză.'))
    render(<PhotoPages stacked urls={['/p/1']} alt={alt} ink={[[line(0.1)]]} writing={writing()} />)
    await userEvent.click(button('Scrie pe poză'))
    await userEvent.click(button('Șterge tot'))
    expect(await flushes.get(0)!()).toBe(false)
    expect(await screen.findByText(/Ai scris prea mult/)).toBeInTheDocument()
    await userEvent.click(button('Reîncearcă'))
    expect(await screen.findByText('Salvat ✓')).toBeInTheDocument()
  })

  it('the lines are over the thumbnail and over the large photo, where they cannot be changed', async () => {
    render(<PhotoPages urls={['/p/1', '/p/2']} alt={alt} ink={[[line(0.1)], []]} />)
    for (const image of screen.getAllByRole('img')) fireEvent.load(image)
    expect(screen.getAllByRole('img', { name: 'Ce a scris profesorul pe poză' })).toHaveLength(1)

    await userEvent.click(button('Poza 1 — deschide mare'))
    fireEvent.load(screen.getByTestId('photo-viewer-image'))
    const canvases = screen.getAllByTestId('photo-ink')
    expect(canvases).toHaveLength(2)
    expect(canvases.every((c) => c.classList.contains('pointer-events-none'))).toBe(true)
  })
})
