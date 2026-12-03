import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PushOptInCard } from '@/components/PushOptInCard'

const api = vi.hoisted(() => ({ listNotifications: vi.fn(), getPushPublicKey: vi.fn() }))
vi.mock('@/lib/api', () => api)
vi.mock('@/lib/push', () => ({ currentPermission: () => 'default', pushSupported: () => true, subscribePush: vi.fn() }))
vi.mock('@/lib/pwa', () => ({ isAppleMobile: () => false, isStandalone: () => false }))

describe('PushOptInCard', () => {
  beforeEach(() => {
    localStorage.clear()
    api.listNotifications.mockReset()
    api.getPushPublicKey.mockReset()
    api.listNotifications.mockResolvedValue([{ id: 1 }])
    api.getPushPublicKey.mockResolvedValue('test-key')
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: vi.fn().mockResolvedValue(undefined) } })
  })

  it('appears after a notification and remembers “Nu acum” for 14 days', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<PushOptInCard />)
    await screen.findByTestId('push-opt-in-card')
    await user.click(screen.getByRole('button', { name: 'Nu acum' }))
    expect(screen.queryByTestId('push-opt-in-card')).not.toBeInTheDocument()
    unmount()
    render(<PushOptInCard />)
    await waitFor(() => expect(api.listNotifications).not.toHaveBeenCalledTimes(2))
    expect(screen.queryByTestId('push-opt-in-card')).not.toBeInTheDocument()
  })
})
