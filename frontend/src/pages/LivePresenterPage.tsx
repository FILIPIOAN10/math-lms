import { useCallback, useEffect, useRef, useState } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { Link, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { ExitTicketGroups } from '@/components/live/ExitTicketGroups'
import { MathContent } from '@/components/MathContent'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/useConfirm'
import {
  endLive,
  getLiveReport,
  getLiveTeacherState,
  liveAction,
  liveEventsUrl,
  type LiveReport,
  type LiveTeacherState,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { followLive } from '@/lib/liveEvents'
import { formatCode, joinUrl, LIVE_COLORS, secondsLeft } from '@/lib/live'
import { cn } from '@/lib/utils'

/**
 * 7.1: the projector. Full screen, large type, strong contrast, no app menu. The lobby shows the code, a QR code and
 * who joined; each question its statement, the countdown and how many answered; the reveal how the answers split and
 * the right one. Keys: Space = show results / next, R = discuss again, Esc = end.
 */
export function LivePresenterPage() {
  const id = Number(useParams().sessionId)
  const [state, setState] = useState<LiveTeacherState | null>(null)
  const [report, setReport] = useState<LiveReport | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  // Whole classes look at this screen: the names of those who did not understand show only when asked for.
  const [namesFor, setNamesFor] = useState<number | null>(null)

  const refresh = useCallback(() => {
    getLiveTeacherState(id)
      .then((s) => {
        setState(s)
        if (s.phase === 'ENDED') getLiveReport(id).then(setReport).catch((e) => setError(errorMessage(e)))
      })
      .catch((e) => setError(errorMessage(e)))
  }, [id])

  useEffect(() => {
    refresh()
    return followLive(liveEventsUrl(id, true), refresh)
  }, [id, refresh])

  useEffect(() => {
    if (!state?.code) return
    QRCode.toDataURL(joinUrl(window.location.origin, state.code), { margin: 1, width: 260 }).then(setQr).catch(() => setQr(null))
  }, [state?.code])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])

  const act = useCallback(async (action: 'next' | 'reveal' | 'reopen' | 'end') => {
    setBusy(true)
    setError(null)
    try {
      if (action === 'end') {
        setReport(await endLive(id))
        refresh()
      } else {
        setState(await liveAction(id, action))
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [id, refresh])

  // When the countdown runs out the server shows the results by itself, after its grace second (a late answer still
  // counts), and the page hears it through followLive; Space still shows them sooner.
  const left = state?.phase === 'QUESTION' ? secondsLeft(state.deadline, now) : null

  const { confirm, dialog } = useConfirm()
  // while the question is open the keys belong to the dialog, not to the session
  const confirming = useRef(false)
  const end = useCallback(async () => {
    if (confirming.current) return
    confirming.current = true
    try {
      const ok = await confirm({
        title: 'Închei testul live?', body: 'Elevii nu mai pot răspunde.', confirmLabel: 'Încheie', destructive: true,
      })
      if (ok) void act('end')
    } finally {
      confirming.current = false
    }
  }, [confirm, act])

  const last = state ? state.index + 1 >= state.total : false
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!state || busy || confirming.current || state.phase === 'ENDED') return
      if (e.key === ' ') {
        e.preventDefault()
        if (state.phase === 'QUESTION') void act('reveal')
        else if (!last) void act('next')
      } else if ((e.key === 'r' || e.key === 'R') && state.phase === 'REVEAL') {
        void act('reopen')
      } else if (e.key === 'Escape') {
        void end()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state, busy, last, act, end])

  if (!state) {
    return <main className="grid min-h-dvh place-items-center bg-neutral-950 text-white">{error ?? <div className="w-80"><LoadingRows rows={3} label="Se încarcă…" /></div>}</main>
  }

  return (
    <main className="flex min-h-dvh flex-col bg-neutral-950 p-6 text-white" data-testid="live-presenter">
      {dialog}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 text-neutral-300">
        <p className="text-lg">{state.quizTitle} · {state.className}</p>
        {state.phase !== 'LOBBY' && state.phase !== 'ENDED' && (
          <p className="text-lg">Întrebarea {state.index + 1} din {state.total}</p>
        )}
      </header>

      {error && <p role="alert" className="mb-4 rounded bg-red-900/60 px-3 py-2">{error}</p>}

      {state.phase === 'LOBBY' && (
        <section className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <p className="text-2xl">Intră pe <b>{window.location.host}/live</b> și scrie codul</p>
          <p className="font-mono text-8xl font-bold tracking-widest" data-testid="live-code">{formatCode(state.code ?? '')}</p>
          {qr && <img src={qr} alt="Cod QR pentru intrare" className="rounded-lg bg-white p-2" width={220} height={220} />}
          <p className="text-2xl" data-testid="live-joined">Au intrat: {state.joined.length}</p>
          <ul className="flex max-w-4xl flex-wrap justify-center gap-2">
            {state.joined.map((name) => <li key={name} className="rounded-full bg-white/10 px-3 py-1 text-lg">{name}</li>)}
          </ul>
        </section>
      )}

      {(state.phase === 'QUESTION' || state.phase === 'REVEAL') && state.question && (
        <section className="flex flex-1 flex-col gap-6">
          <div className="text-3xl leading-snug" data-testid="live-statement">
            <MathContent large>{state.question.statement}</MathContent>
          </div>
          {state.question.type === 'SINGLE_CHOICE' && (
            <ul className="grid gap-3 sm:grid-cols-2">
              {state.question.options.map((o, i) => {
                const counted = state.reveal?.options.find((c) => c.optionId === o.id)
                const share = state.reveal && state.reveal.answered > 0 && counted ? Math.round((100 * counted.count) / state.reveal.answered) : 0
                return (
                  <li key={o.id} className={cn('relative overflow-hidden rounded-xl border-2 p-4 text-2xl',
                    counted?.correct ? 'border-emerald-400' : 'border-white/20')}>
                    {state.reveal && <span className={cn('absolute inset-y-0 left-0 opacity-30', LIVE_COLORS[i % 4].bar)} style={{ width: `${share}%` }} />}
                    <span className="relative flex items-center gap-3">
                      <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg font-bold', LIVE_COLORS[i % 4].chip)} aria-hidden>
                        {LIVE_COLORS[i % 4].shape}
                      </span>
                      <b>{o.letter}.</b> <MathContent inline>{o.text}</MathContent>
                      {state.reveal && <span className="ml-auto font-mono" data-testid={`live-count-${o.letter}`}>{counted?.count ?? 0}</span>}
                      {counted?.correct && <span className="text-emerald-400">✓</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          {state.phase === 'REVEAL' && state.reveal && state.question.type === 'NUMERIC' && (
            <div className="space-y-2 text-2xl" data-testid="live-numeric-reveal">
              <p>Răspunsul corect: <b className="text-emerald-400">{state.reveal.correctValue}</b> ({state.reveal.correct} din {state.reveal.answered})</p>
              {state.reveal.wrongValues.length > 0 && (
                <ul className="space-y-1 text-xl text-neutral-300">
                  {state.reveal.wrongValues.map((w) => <li key={w.value}>{w.count} au scris {w.value}</li>)}
                </ul>
              )}
            </div>
          )}
          <p className="text-2xl" data-testid="live-answered">
            {state.answered}/{state.joined.length} au răspuns
            {left !== null && <span className="ml-4 font-mono">{left} s</span>}
            {state.phase === 'REVEAL' && state.reveal && state.question.type === 'SINGLE_CHOICE' && (
              <span className="ml-4 text-emerald-400">{state.reveal.correct} corecte</span>
            )}
          </p>
          {state.helpNames.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-xl text-amber-300" data-testid="live-help">
              <p role="status">{state.helpNames.length === 1 ? 'Un elev n-a înțeles' : `${roCount(state.helpNames.length, 'elev', 'elevi')} n-au înțeles`}</p>
              {namesFor === state.question.id
                ? <p className="text-white">{state.helpNames.join(', ')}</p>
                : <Button size="sm" variant="outline" className="text-black" onClick={() => setNamesFor(state.question?.id ?? null)}>Arată cine</Button>}
            </div>
          )}
        </section>
      )}

      {state.phase === 'ENDED' && (
        <section className="mx-auto w-full max-w-3xl flex-1 space-y-6" data-testid="live-report">
          <h1 className="text-3xl font-bold">Sesiunea s-a încheiat</h1>
          {report && (
            <>
              {report.exitTicket && <ExitTicketGroups report={report} />}
              <div>
                <h2 className="mb-2 text-xl font-semibold">Pe întrebări</h2>
                <ol className="space-y-1 text-lg">
                  {report.questions.map((q, i) => (
                    <li key={q.itemId} className="flex justify-between gap-3 border-b border-white/10 py-1">
                      <span className="truncate">{i + 1}. <MathContent inline>{q.statement}</MathContent></span>
                      <span className="shrink-0 font-mono">{q.correct}/{q.answered} corecte</span>
                    </li>
                  ))}
                </ol>
              </div>
              <div>
                {!report.exitTicket && (
                  <>
                    <h2 className="mb-2 text-xl font-semibold">Pe elevi</h2>
                    <ul className="grid gap-1 text-lg sm:grid-cols-2">
                      {report.students.map((s) => (
                        <li key={s.studentId} className="flex justify-between gap-3 border-b border-white/10 py-1">
                          <span>{s.name}</span><span className="font-mono">{s.correct}/{report.total}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <p className="mt-3 text-sm text-neutral-400">Răspunsurile fiecărui elev au intrat în istoricul lui ca exersare (contează la „Pe capitole”, nu în catalog).</p>
              </div>
            </>
          )}
          {report?.exitTicket
            ? <Link to={`/admin/classes/${report.classId}`} className="text-lg text-sky-300 underline">Înapoi la clasă</Link>
            : <Link to="/admin/quizzes" className="text-lg text-sky-300 underline">Înapoi la teste</Link>}
        </section>
      )}

      {state.phase !== 'ENDED' && (
        <footer className="mt-6 flex flex-wrap items-center justify-end gap-3">
          {state.phase === 'REVEAL' && state.nextAt != null && (
            <p className="mr-auto text-xl text-neutral-300" data-testid="live-next">Următoarea întrebare în {secondsLeft(state.nextAt, now)} s</p>
          )}
          {state.phase === 'QUESTION' && <Button size="lg" onClick={() => act('reveal')} disabled={busy}>Arată rezultatele (Space)</Button>}
          {state.phase === 'REVEAL' && <Button size="lg" variant="outline" className="text-black" onClick={() => act('reopen')} disabled={busy}>Mai discutăm (R)</Button>}
          {(state.phase === 'LOBBY' || state.phase === 'REVEAL') && !last && (
            <Button size="lg" onClick={() => act('next')} disabled={busy}>{state.phase === 'LOBBY' ? 'Prima întrebare (Space)' : 'Următoarea (Space)'}</Button>
          )}
          <Button size="lg" variant="destructive" onClick={() => void end()} disabled={busy}>Încheie (Esc)</Button>
        </footer>
      )}
    </main>
  )
}
