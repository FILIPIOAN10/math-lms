import { Page } from '@/components/Page'
import { useCallback, useEffect, useRef, useState } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { useParams } from 'react-router-dom'
import { ProgressReportView } from '@/components/reports/ProgressReportView'
import { useConfirm } from '@/components/useConfirm'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  listClassReports,
  previewReport,
  saveReportComment,
  shareReports,
  type ProgressReport,
  type ReportRow,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { currentSemester } from '@/lib/reportPeriod'
import { toast } from '@/lib/toast'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * 7.4 „Rapoarte pentru ședință”: the class's students for a period, each with a comment that saves itself and a
 * preview; „Descarcă toate” prints one page per student, „Trimite părinților” freezes the reports and rings the parents.
 */
export function AdminReportsPage() {
  const classId = Number(useParams().classId)
  const [period, setPeriod] = useState(() => currentSemester(new Date()))
  const [rows, setRows] = useState<ReportRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<{ studentId: number; report: ProgressReport } | null>(null)
  const [sending, setSending] = useState(false)
  const { confirm, dialog } = useConfirm()
  usePageTitle('Rapoarte pentru ședință')

  // only the answer for the class and period now chosen counts
  const latest = useRef(0)
  const reload = useCallback(() => {
    const mine = ++latest.current
    listClassReports(classId, period.from, period.to)
      .then((list) => {
        if (latest.current !== mine) return
        setRows(list)
        setError(null)
      })
      .catch((e) => latest.current === mine && setError(errorMessage(e)))
  }, [classId, period])

  useEffect(() => {
    // another class or period: never show the previous rows while these load
    setRows(null)
    setOpen(null)
    reload()
  }, [reload])

  async function preview(studentId: number) {
    if (open?.studentId === studentId) {
      setOpen(null)
      return
    }
    try {
      setOpen({ studentId, report: await previewReport(classId, studentId, period.from, period.to) })
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function sendAll() {
    if (!(await confirm({
      title: 'Trimiți rapoartele părinților?',
      body: 'Fiecare părinte primește raportul copilului lui, așa cum arată acum. Notificările pleacă imediat și nu se pot anula.',
      confirmLabel: 'Trimite părinților',
    }))) return
    setSending(true)
    try {
      const { sent } = await shareReports(classId, period.from, period.to)
      toast({ message: sent === 1 ? 'Un raport trimis.' : `${sent} rapoarte trimise.`, tone: 'success' })
      reload()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSending(false)
    }
  }

  const printUrl = `/admin/classes/${classId}/rapoarte/tipar?from=${period.from}&to=${period.to}`
  return (
    <Page width="work">
      <h1 className="text-2xl font-semibold">Rapoarte pentru ședință</h1>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="report-from">De la</Label>
          <Input id="report-from" type="date" value={period.from} onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="report-to">Până la</Label>
          <Input id="report-to" type="date" value={period.to} onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))} />
        </div>
        <a href={printUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>Descarcă toate</a>
        <Button onClick={() => void sendAll()} disabled={sending || !rows?.length}>Trimite părinților</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!rows && !error && <LoadingRows rows={4} label="Se încarcă rapoartele…" />}
      {rows && rows.length === 0 && <p className="text-muted-foreground">Clasa nu are elevi.</p>}
      {rows && rows.length > 0 && (
        <ul className="space-y-3" data-testid="report-rows">
          {rows.map((row) => (
            <li key={row.studentId} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{row.name}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {row.sharedAt ? `Trimis ${formatDate(row.sharedAt)}` : 'Netrimis'}
                  <Button size="sm" variant="outline" onClick={() => void preview(row.studentId)}>
                    {open?.studentId === row.studentId ? 'Ascunde' : 'Previzualizează'}
                  </Button>
                </span>
              </div>
              <CommentBox classId={classId} row={row} from={period.from} to={period.to} />
              {open?.studentId === row.studentId && <ProgressReportView report={open.report} className="rounded border p-4" />}
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </Page>
  )
}

/** The teacher's comment for one student: saved by itself a moment after typing stops (and when leaving the box). */
function CommentBox({ classId, row, from, to }: { classId: number; row: ReportRow; from: string; to: string }) {
  const [text, setText] = useState(row.comment ?? '')
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saved = useRef(row.comment ?? '')
  const timer = useRef<number | undefined>(undefined)

  const save = useCallback(async (value: string) => {
    if (value === saved.current) return
    setState('saving')
    try {
      await saveReportComment(classId, row.studentId, from, to, value)
      saved.current = value
      setState('saved')
    } catch {
      setState('error')
    }
  }, [classId, row.studentId, from, to])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <div className="space-y-1">
      <Label htmlFor={`comment-${row.studentId}`} className="text-xs">Comentariul profesorului</Label>
      <textarea id={`comment-${row.studentId}`} className="min-h-16 w-full rounded-md border bg-background p-2 text-sm" maxLength={2000}
        value={text}
        onChange={(e) => {
          const value = e.target.value
          setText(value)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => void save(value), 800)
        }}
        onBlur={() => {
          window.clearTimeout(timer.current)
          void save(text)
        }} />
      <p className="text-xs text-muted-foreground" aria-live="polite" data-testid={`comment-state-${row.studentId}`}>
        {state === 'saving' ? 'Se salvează…' : state === 'saved' ? 'Salvat' : state === 'error' ? 'Nu s-a salvat. Încearcă din nou.' : ''}
      </p>
    </div>
  )
}
