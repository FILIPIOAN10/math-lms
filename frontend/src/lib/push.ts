import { deleteCurrentPushEndpoint, getPushPublicKey, savePushSubscription } from '@/lib/api'

export function pushSupported(nav: Navigator = navigator, win: Window = window): boolean {
  return 'serviceWorker' in nav && 'PushManager' in win && 'Notification' in win
}

export function currentPermission(): NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

export function decodeVapidKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const raw = atob(padded)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export async function subscribePush(): Promise<void> {
  if (!pushSupported()) throw new Error('Acest browser nu acceptă notificări push.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Permisiunea pentru notificări nu a fost acordată.')
  const registration = await navigator.serviceWorker.ready
  const key = await getPushPublicKey()
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeVapidKey(key),
  })
  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('Browserul nu a returnat cheile pentru notificări.')
  await savePushSubscription({
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  })
}

export async function unsubscribePush(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  const subscription = await registration?.pushManager.getSubscription().catch(() => null)
  if (!subscription) return
  await deleteCurrentPushEndpoint(subscription.endpoint).catch(() => undefined)
  await subscription.unsubscribe().catch(() => false)
}
