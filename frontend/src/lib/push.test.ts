import { beforeEach, describe, expect, it, vi } from 'vitest'
import { currentPermission, decodeVapidKey, pushSupported } from '@/lib/push'

describe('push helpers', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('reports unsupported when PushManager is not present', () => {
    expect(pushSupported({ serviceWorker: {} } as Navigator, {} as Window)).toBe(false)
  })

  it('reads the current permission and decodes base64url keys', () => {
    expect(currentPermission()).toBe(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
    expect([...decodeVapidKey('AQID')]).toEqual([1, 2, 3])
  })
})
