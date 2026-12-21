import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { captureInstallPrompt, isAppleMobile, isStandalone, promptInstall, resetInstallStateForTests, useInstallState } from '@/lib/pwa'

function installEvent(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
  event.prompt = vi.fn().mockResolvedValue(undefined)
  event.userChoice = Promise.resolve({ outcome })
  return event
}

describe('pwa', () => {
  const target = new EventTarget() as unknown as Window
  captureInstallPrompt(target)
  afterEach(() => resetInstallStateForTests())

  it('without the browser\'s prompt, installing is not possible here', async () => {
    const { result } = renderHook(() => useInstallState())
    expect(result.current).toBe('unsupported')
    expect(await promptInstall()).toBe(false)
  })

  it('keeps the prompt (no mini-infobar) and shows it once; accepted means installed', async () => {
    const { result } = renderHook(() => useInstallState())
    const event = installEvent('accepted')
    act(() => { target.dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(true)
    expect(result.current).toBe('available')

    let accepted = false
    await act(async () => { accepted = await promptInstall() })
    expect(accepted).toBe(true)
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(result.current).toBe('installed')
    expect(await promptInstall()).toBe(false) // a prompt is used only once
  })

  it('a dismissed prompt is gone but nothing is installed', async () => {
    const { result } = renderHook(() => useInstallState())
    act(() => { target.dispatchEvent(installEvent('dismissed')) })
    await act(async () => { expect(await promptInstall()).toBe(false) })
    expect(result.current).toBe('unsupported')
  })

  it('installed from the browser menu is heard too', () => {
    const { result } = renderHook(() => useInstallState())
    act(() => { target.dispatchEvent(new Event('appinstalled')) })
    expect(result.current).toBe('installed')
  })

  it('tells an iPhone or an iPad (that says it is a Mac) from a Mac', () => {
    expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', maxTouchPoints: 5 } as Navigator)).toBe(true)
    expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', maxTouchPoints: 5 } as Navigator)).toBe(true)
    expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', maxTouchPoints: 0 } as Navigator)).toBe(false)
    expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (Linux; Android 15)', maxTouchPoints: 5 } as Navigator)).toBe(false)
  })

  it('knows when it runs as the installed app', () => {
    const win = (standaloneQuery: boolean, iosStandalone?: boolean) => ({
      matchMedia: () => ({ matches: standaloneQuery }), navigator: { standalone: iosStandalone },
    }) as unknown as Window
    expect(isStandalone(win(true))).toBe(true)
    expect(isStandalone(win(false, true))).toBe(true)
    expect(isStandalone(win(false))).toBe(false)
  })
})
