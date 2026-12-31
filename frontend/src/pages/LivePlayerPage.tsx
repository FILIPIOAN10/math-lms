import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { MathContent } from '@/components/MathContent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  answerLive,
  askLiveHelp,
  getLiveStudentState,
  joinLive,
  liveEventsUrl,
  type LiveStudentState,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { followLive } from '@/lib/liveEvents'
import { LIVE_COLORS, secondsLeft } from '@/lib/live'
import { cn } from '@/lib/utils'

/** 7.1 `/live`: the code from the projector (or filled in by its QR code), then the session. */
export function LiveJoinPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [code, setCode] = useState(() => (params.get('cod') ?? '').replace(/[^0-9]/g, '').slice(0, 6))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { sessionId } = await joinLive(code)
      navigate(`/live/${sessionId}`, { replace: true })
    } catch (err) {
      const message = errorMessage(err)
      setError(/404|nu există/i.test(message) ? 'Cod greșit sau sesiune a altei clase.' : message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-bold">Intră în sesiunea live</h1>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Label htmlFor="live-code">Codul de pe tablă</Label>
        <Input id="live-code" inputMode="numeric" autoComplete="off" maxLength={6} value={code}
               className="h-14 text-center font-mono text-3xl tracking-widest"
               onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" disabled={busy || code.length !== 6}>Intră</Button>
      </form>
      <Link to="/" className="text-sm text-muted-foreground underline">Înapoi acasă</Link>
    </main>
  )
}

/**
 * 7.1 `/live/:sessionId`: the phone. Big buttons in four colours with a shape each (told apart without colour too),
 * or a box for a number; then „Răspuns trimis ✓”, and after the reveal whether it was right. One answer per question.
 */
export function LivePlayerPage() {
  const id = Number(useParams().sessionId)
  const [state, setState] = useState<LiveStudentState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const refresh = useCallback(() => {
    getLiveStudentState(id).then(setState).catch((e) => setError(errorMessage(e)))
  }, [id])

  useEffect(() => {
    refresh()
    return followLive(liveEventsUrl(id, false), refresh)
  }, [id, refresh])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])

  async function send(answer: { optionId?: number; value?: string }) {
    if (!state?.question) return
    setSending(true)
    setError(null)
    try {
      await answerLive(id, { itemId: state.question.id, ...answer })
      refresh()
    } catch (e) {
      setError(errorMessage(e))
      refresh()
    } finally {
      setSending(false)
    }
  }

  async function help(on: boolean) {
    setSending(true)
    setError(null)
    try {
      await askLiveHelp(id, on)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      refresh()
      setSending(false)
    }
  }

  if (!state) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        {error ? <div className="space-y-3"><p>{error}</p><Link to="/live" className="underline">Introdu codul din nou</Link></div> : <div className="w-64"><LoadingRows rows={3} label="Se încarcă…" /></div>}
      </main>
    )
  }

  const q = state.question
  const answered = state.myAnswer != null
  const left = state.phase === 'QUESTION' ? secondsLeft(state.deadline, now) : null
  const closed = left === 0
  const nextIn = state.phase === 'REVEAL' ? secondsLeft(state.nextAt, now) : null

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 p-4" data-testid="live-player">
      <p className="text-sm text-muted-foreground">
        {state.quizTitle}
        {q && <> · întrebarea {state.index + 1} din {state.total}</>}
        {left !== null && <span className="ml-2 font-mono font-semibold text-foreground">{left} s</span>}
      </p>

      {state.phase === 'LOBBY' && <p className="mt-20 text-center text-xl">Ai intrat. Așteaptă prima întrebare…</p>}
      {state.phase === 'ENDED' && (
        <div className="mt-20 space-y-3 text-center">
          <p className="text-xl">Sesiunea s-a încheiat. Mulțumim!</p>
          <Link to="/" className="underline">Înapoi acasă</Link>
        </div>
      )}

      {q && (state.phase === 'QUESTION' || state.phase === 'REVEAL') && (
        <>
          <div className="text-lg"><MathContent>{q.statement}</MathContent></div>
          {q.type === 'SINGLE_CHOICE' ? (
            <div className="grid grid-cols-2 gap-3">
              {q.options.map((o, i) => {
                const mine = state.myAnswer?.optionId === o.id
                const right = state.correctOptionId === o.id
                return (
                  <button key={o.id} type="button" disabled={answered || sending || closed || state.phase !== 'QUESTION'}
                          onClick={() => send({ optionId: o.id })}
                          className={cn('flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl p-3 text-white disabled:opacity-60',
                            LIVE_COLORS[i % 4].button, mine && 'opacity-100 ring-4 ring-foreground disabled:opacity-100',
                            right && 'ring-4 ring-emerald-400 disabled:opacity-100')}>
                    <span className="text-2xl" aria-hidden>{LIVE_COLORS[i % 4].shape}</span>
                    <span className="text-lg font-bold">{o.letter}</span>
                    {/* read as "A 3", not "A3"; a space between flex items is not drawn */}{' '}
                    <span className="text-sm"><MathContent inline>{o.text}</MathContent></span>
                  </button>
                )
              })}
            </div>
          ) : (
            <NumberAnswer key={q.id} given={state.myAnswer?.value} disabled={answered || sending || closed || state.phase !== 'QUESTION'}
                          onSend={(value) => send({ value })} />
          )}

          <div className="text-center text-lg" role="status" data-testid="live-feedback">
            {state.phase === 'QUESTION' && answered && 'Răspuns trimis ✓'}
            {state.phase === 'QUESTION' && !answered && closed && 'Timpul a expirat.'}
            {state.phase === 'REVEAL' && state.myAnswer?.correct === true && <b className="text-success-foreground">Corect!</b>}
            {state.phase === 'REVEAL' && state.myAnswer?.correct === false && (
              <span>Răspunsul corect era {q.type === 'NUMERIC' ? state.correctValue : q.options.find((o) => o.id === state.correctOptionId)?.letter}.</span>
            )}
            {state.phase === 'REVEAL' && !answered && 'Nu ai răspuns la această întrebare.'}
          </div>
          <div className="flex flex-col items-center gap-1" data-testid="live-help">
            <Button variant={state.needsHelp ? 'secondary' : 'outline'} aria-pressed={state.needsHelp} disabled={sending}
                    onClick={() => void help(!state.needsHelp)}>Nu am înțeles</Button>
            {state.needsHelp && <p role="status" className="text-sm text-muted-foreground">Profesorul vede. Apasă din nou când ai înțeles.</p>}
          </div>
          {nextIn !== null && <p className="text-center text-sm text-muted-foreground" data-testid="live-next">Următoarea întrebare în {nextIn} s</p>}
        </>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </main>
  )
}

/** The box for a number question; a new question gets a fresh, empty box (its key). */
function NumberAnswer({ given, disabled, onSend }: { given?: string; disabled: boolean; onSend: (value: string) => void }) {
  const [value, setValue] = useState('')
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); onSend(value) }}>
      <Input aria-label="Răspunsul tău" inputMode="decimal" autoComplete="off" value={given ?? value} disabled={disabled}
             placeholder="ex. 3/4 sau 0,75" className="h-12 text-xl" onChange={(e) => setValue(e.target.value)} />
      <Button type="submit" size="lg" disabled={disabled || value.trim() === ''}>Trimite</Button>
    </form>
  )
}
