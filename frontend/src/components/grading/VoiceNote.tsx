import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { deleteVoiceNote, saveVoiceNote, voiceNoteUrl } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { SaveStatus } from '@/lib/useAutosave'

const MAX_SECONDS = 60
/** Chrome, Edge and Firefox record WebM, Safari MP4: the two kinds the server takes. A minute at this rate is ~0.5 MB. */
const KINDS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
const BITS_PER_SECOND = 64_000

function recordableKind(): string | null {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null
  return KINDS.find((kind) => MediaRecorder.isTypeSupported(kind)) ?? null
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/**
 * The teacher's spoken comment on one answer. Stopping (or a minute gone by) sends the recording at once; one that could
 * not be sent stays here, to listen to and send again. Leaving the paper first stops and sends what is being recorded.
 */
export function VoiceNote({ attemptId, itemId, recorded, readOnly = false, onChange, registerFlush, onStatus }: {
  attemptId: number
  itemId: number
  /** The answer has a recording on the server. */
  recorded: boolean
  readOnly?: boolean
  onChange: (recorded: boolean) => void
  registerFlush?: (flush: (() => Promise<boolean>) | null) => void
  onStatus?: (status: SaveStatus) => void
}) {
  const [kind] = useState(recordableKind)
  const [seconds, setSeconds] = useState<number | null>(null) // null = not recording
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** A recording the server does not have yet, with its address for the player. */
  const [unsent, setUnsent] = useState<{ blob: Blob; url: string } | null>(null)
  /** Another recording lives under the same address: the player must ask again. */
  const [version, setVersion] = useState(0)
  const [askDelete, setAskDelete] = useState(false)

  const recorder = useRef<MediaRecorder | null>(null)
  const keep = useRef(true)
  const gone = useRef(false)
  /** What flush() waits for: the recording being stopped or sent. */
  const pending = useRef<Promise<boolean> | null>(null)
  const held = useRef<Blob | null>(null)

  const latest = useRef({ onChange, registerFlush, onStatus })
  useLayoutEffect(() => {
    latest.current = { onChange, registerFlush, onStatus }
  })

  useEffect(() => () => { if (unsent) URL.revokeObjectURL(unsent.url) }, [unsent])

  const status: SaveStatus = seconds !== null ? 'dirty' : sending ? 'saving' : unsent ? 'error' : 'idle'
  useEffect(() => { latest.current.onStatus?.(status) }, [status])

  const send = useCallback(async (blob: Blob): Promise<boolean> => {
    held.current = blob
    setSending(true)
    setError(null)
    try {
      await saveVoiceNote(attemptId, itemId, blob)
      held.current = null
      setUnsent(null)
      setVersion((v) => v + 1)
      latest.current.onChange(true)
      return true
    } catch (e) {
      if (!gone.current) setUnsent({ blob, url: URL.createObjectURL(blob) })
      setError(`Înregistrarea nu s-a salvat: ${errorMessage(e)}`)
      return false
    } finally {
      setSending(false)
    }
  }, [attemptId, itemId])

  const stop = useCallback((keepIt: boolean) => {
    if (recorder.current?.state !== 'recording') return
    keep.current = keepIt
    recorder.current.stop()
  }, [])

  const flush = useCallback(async (): Promise<boolean> => {
    stop(true)
    if (pending.current) return pending.current
    return held.current ? send(held.current) : true
  }, [send, stop])
  useEffect(() => {
    gone.current = false
    latest.current.registerFlush?.(flush)
    return () => {
      gone.current = true
      stop(true)
      latest.current.registerFlush?.(null)
    }
  }, [flush, stop])

  const recording = seconds !== null
  useEffect(() => {
    if (!recording) return
    const started = Date.now()
    const timer = setInterval(() => {
      const passed = Math.floor((Date.now() - started) / 1000)
      setSeconds(Math.min(passed, MAX_SECONDS))
      if (passed >= MAX_SECONDS) stop(true)
    }, 250)
    return () => clearInterval(timer)
  }, [recording, stop])

  async function start() {
    setError(null)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      const refused = e instanceof DOMException && e.name === 'NotAllowedError'
      setError(refused
        ? 'Browserul nu are voie să folosească microfonul. Permite-l din setările site-ului, lângă adresa paginii.'
        : 'Nu am găsit un microfon pe acest dispozitiv.')
      return
    }
    if (gone.current) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    const made = new MediaRecorder(stream, { mimeType: kind!, audioBitsPerSecond: BITS_PER_SECOND })
    const chunks: Blob[] = []
    keep.current = true
    recorder.current = made
    const done = new Promise<boolean>((resolve) => {
      made.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
      made.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        setSeconds(null)
        resolve(keep.current && chunks.length > 0 ? send(new Blob(chunks, { type: made.mimeType })) : held.current === null)
      }
    })
    pending.current = done
    void done.finally(() => { if (pending.current === done) pending.current = null })
    made.start()
    setSeconds(0)
  }

  function discard() {
    held.current = null
    setUnsent(null)
    setError(null)
  }

  async function remove() {
    setAskDelete(false)
    setError(null)
    try {
      await deleteVoiceNote(attemptId, itemId)
      onChange(false)
    } catch (e) {
      setError(`Înregistrarea nu s-a șters: ${errorMessage(e)}`)
    }
  }

  if (!recorded && !unsent && (readOnly || kind === null)) return null
  const src = unsent?.url ?? (recorded ? `${voiceNoteUrl(attemptId, itemId)}?v=${version}` : null)

  return (
    <div className="space-y-2" data-testid="voice-note">
      {!recording && src && (
        <>
          <p className="text-sm font-medium">Comentariu vocal</p>
          <audio key={src} controls preload="none" src={src} className="w-full max-w-md" aria-label="Comentariul vocal" />
        </>
      )}
      {recording && (
        <div className="flex flex-wrap items-center gap-2">
          <span role="timer" className="font-mono text-sm tabular-nums">
            {clock(seconds)} / {clock(MAX_SECONDS)}
          </span>
          <Button type="button" size="sm" onClick={() => stop(true)}><Square aria-hidden /> Oprește și salvează</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => stop(false)}>Renunță</Button>
        </div>
      )}
      {!recording && !readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          {unsent && (
            <Button type="button" size="sm" disabled={sending} onClick={() => void send(unsent.blob)}>Încearcă din nou</Button>
          )}
          {unsent && (
            <Button type="button" size="sm" variant="ghost" disabled={sending} onClick={discard}>Renunță la ea</Button>
          )}
          {kind !== null && (
            <Button type="button" size="sm" variant="outline" disabled={sending} onClick={() => void start()}>
              <Mic aria-hidden /> {src ? 'Înregistrează din nou' : 'Înregistrează un comentariu'}
            </Button>
          )}
          {recorded && !unsent && (
            <Button type="button" size="sm" variant="ghost" disabled={sending} onClick={() => setAskDelete(true)}>
              Șterge înregistrarea
            </Button>
          )}
          {sending && <span role="status" className="text-sm text-muted-foreground">Se salvează…</span>}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <ConfirmDialog open={askDelete} title="Ștergi comentariul vocal?" confirmLabel="Șterge" destructive
                     onConfirm={() => void remove()} onCancel={() => setAskDelete(false)}>
        Elevul nu-l va mai auzi. Comentariul scris și punctele rămân.
      </ConfirmDialog>
    </div>
  )
}
