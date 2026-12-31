import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { VideoLink } from '@/components/VideoLink'

describe('VideoLink', () => {
  it('loads nothing from YouTube until the button is pressed', async () => {
    const { container } = render(<VideoLink videoId="dQw4w9WgXcQ" />)
    expect(container.querySelector('iframe')).toBeNull()
    expect(container.innerHTML).not.toMatch(/youtube|ytimg/i)

    await userEvent.click(screen.getByRole('button', { name: 'Vezi explicația video' }))
    expect(screen.getByTitle('Explicația video')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('is nothing without a clip', () => {
    const { container } = render(<VideoLink videoId={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
