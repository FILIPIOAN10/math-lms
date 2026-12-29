import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PhotoViewer } from '@/components/PhotoViewer'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

/** Opened on `start`, moving between pages as its parents do. */
function Opened({ urls, start = 0, onClose = () => undefined }: { urls: string[]; start?: number; onClose?: () => void }) {
  const [index, setIndex] = useState<number | null>(start)
  return (
    <PhotoViewer
      urls={urls}
      alt={(page) => `Rezolvarea, pagina ${page}`}
      index={index}
      onIndexChange={setIndex}
      onClose={() => { setIndex(null); onClose() }}
    />
  )
}

const three = ['/p/1', '/p/2', '/p/3']
const photo = () => screen.getByTestId('photo-viewer-image')
const button = (name: string) => screen.getByRole('button', { name })

describe('PhotoViewer', () => {
  it('goes page to page with the buttons and stops at both ends', async () => {
    render(<Opened urls={three} />)
    expect(screen.getByRole('dialog', { name: 'Pagina 1 din 3' })).toBeInTheDocument()
    expect(button('Pagina anterioară')).toBeDisabled()

    await userEvent.click(button('Pagina următoare'))
    await userEvent.click(button('Pagina următoare'))

    expect(screen.getByRole('dialog', { name: 'Pagina 3 din 3' })).toBeInTheDocument()
    expect(photo()).toHaveAttribute('src', '/p/3')
    expect(photo()).toHaveAttribute('alt', 'Rezolvarea, pagina 3')
    expect(button('Pagina următoare')).toBeDisabled()
    await userEvent.click(button('Pagina anterioară'))
    expect(photo()).toHaveAttribute('src', '/p/2')
  })

  it('goes page to page with the arrow keys, also after the last page, and never past the ends', async () => {
    render(<Opened urls={three} start={1} />)
    // the focus moves into the dialog, which keeps the arrow keys for itself
    await waitFor(() => expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement))

    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    expect(photo()).toHaveAttribute('src', '/p/3')

    await userEvent.keyboard('{ArrowLeft}')
    await userEvent.keyboard('{ArrowLeft}')
    await userEvent.keyboard('{ArrowLeft}')
    expect(photo()).toHaveAttribute('src', '/p/1')
  })

  it('turns a page a quarter at a time, with the button or R, all the way round', async () => {
    render(<Opened urls={['/p/1']} />)
    expect(photo()).toHaveStyle({ transform: 'rotate(0deg)' })

    await userEvent.click(button('Rotește 90°'))
    expect(photo()).toHaveStyle({ transform: 'rotate(90deg)' })
    expect(photo().style.maxWidth).toBe('72vh') // sideways: fits by its height
    await userEvent.keyboard('r')
    expect(photo()).toHaveStyle({ transform: 'rotate(180deg)' })
    expect(photo().style.maxWidth).toBe('100%')
    await userEvent.keyboard('R')
    expect(photo()).toHaveStyle({ transform: 'rotate(270deg)' })
    await userEvent.click(button('Rotește 90°'))
    expect(photo()).toHaveStyle({ transform: 'rotate(0deg)' })
  })

  it('keeps the turn of each page while going back and forth', async () => {
    render(<Opened urls={three} />)
    await userEvent.click(button('Rotește 90°'))

    await userEvent.click(button('Pagina următoare'))
    expect(photo()).toHaveStyle({ transform: 'rotate(0deg)' })
    await userEvent.click(button('Pagina anterioară'))
    expect(photo()).toHaveStyle({ transform: 'rotate(90deg)' })
  })

  it('opens another set of photos unturned', async () => {
    const props = { alt: (page: number) => `Poza ${page}`, index: 0, onIndexChange: () => undefined, onClose: () => undefined }
    const { rerender } = render(<PhotoViewer {...props} urls={['/m/1']} />)
    await userEvent.click(button('Rotește 90°'))

    rerender(<PhotoViewer {...props} urls={['/m/2']} />) // the picture of another message

    expect(photo()).toHaveAttribute('src', '/m/2')
    expect(photo()).toHaveStyle({ transform: 'rotate(0deg)' })
  })

  it('shows the real size and fits the screen again', async () => {
    render(<Opened urls={['/p/1']} />)
    expect(photo().style.maxHeight).toBe('72vh')

    await userEvent.click(button('100%'))
    expect(photo().style.maxHeight).toBe('')
    expect(button('Potrivește')).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(button('Potrivește'))
    expect(photo().style.maxHeight).toBe('72vh')
    expect(button('100%')).toHaveAttribute('aria-pressed', 'false')
  })

  it('opens the page on screen in a new tab', async () => {
    render(<Opened urls={three} />)
    await userEvent.click(button('Pagina următoare'))
    const link = screen.getByRole('link', { name: 'Tab nou' })
    expect(link).toHaveAttribute('href', '/p/2')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('offers no page buttons for a single photo, and closes', async () => {
    const onClose = vi.fn()
    render(<Opened urls={['/p/1']} onClose={onClose} />)
    expect(screen.queryByRole('button', { name: 'Pagina următoare' })).not.toBeInTheDocument()

    await userEvent.click(button('Închide'))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('photo-viewer-image')).not.toBeInTheDocument()
  })

  it('shows nothing and listens to no key while closed', async () => {
    const onIndexChange = vi.fn()
    render(<PhotoViewer urls={three} alt={(page) => `Poza ${page}`} index={null} onIndexChange={onIndexChange} onClose={() => undefined} />)
    await userEvent.keyboard('{ArrowRight}')
    expect(onIndexChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
