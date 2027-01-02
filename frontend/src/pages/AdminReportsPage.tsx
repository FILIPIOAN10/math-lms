import { ClassTabs } from '@/components/ClassTabs'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { useCallback, useEffect, useRef, useState } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { useParams } from 'react-router-dom'
import { ProgressReportView } from '@/components/reports/ProgressReportView'
import { useConfirm } from '@/components/useConfirm'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  previewReport,
  saveReportComment,
  shareReports,
  type ProgressReport,
  type ReportRow,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useClasses, useClassReports } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { formatDate } from '@/lib/format'
import { currentSemester } from '@/lib/reportPeriod'
import { toast } from '@/lib/toast'

/**
 * 7.4 „Rapoarte pentru ședință”: the class's students for a period, each with a comment that saves itself and a
 * preview; „Descarcă toate” prints one page per student, „Trimite părinților” freezes the reports and rings the parents.
 */
export function AdminReportsPage() {
  const classId = Number(useParams().classId)
  const [period, setPeriod] = useState(() => currentSemester(new Date()))
  // one cache entry per class and period: another period never shows the previous rows while its own load
  const reports = useClassReports(classId, period.from, period.to)
  const rows = reports.data ?? null
  const client = useAppQueryClient()
  const rowsKey = queryKeys.reports.class(classId, period.from, period.to)
  const [actionError, setActionError] = useState<string | null>(null)
  const error = actionError ?? (reports.isError && !rows ? errorMessage(reports.error) : null)
  // the preview open belongs to the class and period it was read for
  const periodKey = `${classId}|${period.from}|${period.to}`
  const [opened, setOpen] = useState<{ key: string; studentId: number; report: ProgressReport } | null>(null)
  const open = opened?.key === periodKey ? opened : null
  const [sending, setSending] = useState(false)
  const { confirm, dialog } = useConfirm()
  const className = useClasses().data?.find((c) => c.id === classId)?.name ?? 'Clasă' // only for the title

  async function preview(studentId: number) {
    if (open?.studentId === studentId) {
      setOpen(null)
      return
    }
    try {
      setOpen({ key: periodKey, studentId, report: await previewReport(classId, studentId, period.from, period.to) })
    } catch (e) {
      setActionError(errorMessage(e))
    }
  }

  // a saved comment goes into the cached rows too: coming back to this period shows it, not the one read before
  const commentSaved = (studentId: number, comment: string) =>
    client.setQueryData<ReportRow[]>(rowsKey, (old) => old?.map((r) => (r.studentId === studentId ? { ...r, comment } : r)))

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
      void client.invalidateQueries({ queryKey: queryKeys.reports.all })
    } catch (e) {
      setActionError(errorMessage(e))
    } finally {
      setSending(false)
    }
  }

  const printUrl = `/admin/classes/${classId}/rapoarte/tipar?from=${period.from}&to=${period.to}`
  return (
    <Page width="work">
      <PageHeader
        title={className}
        documentTitle={`Rapoarte pentru ședință · ${className}`}
        description="Rapoarte pentru ședință: câte unul pentru fiecare elev, cu comentariul tău."
        breadcrumbs={[{ label: 'Clase', to: '/admin/content' }, { label: className }]}
      />
      <ClassTabs classId={classId} current="reports" />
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
            <li key={row.studentId} className="space-y-2 rounded-lg border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{row.name}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {row.sharedAt ? `Trimis ${formatDate(row.sharedAt)}` : 'Netrimis'}
                  {row.parentSeenAt && ` · Văzut de părinte, ${formatDate(row.parentSeenAt)}`}
                  <Button size="sm" variant="outline" onClick={() => void preview(row.studentId)}>
                    {open?.studentId === row.studentId ? 'Ascunde' : 'Previzualizează'}
                  </Button>
                </span>
              </div>
              <CommentBox classId={classId} row={row} from={period.from} to={period.to}
                          onSaved={(comment) => commentSaved(row.studentId, comment)} />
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
function CommentBox({ classId, row, from, to, onSaved }: {
  classId: number
  row: ReportRow
  from: string
  to: string
  onSaved: (comment: string) => void
}) {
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
      onSaved(value)
    } catch {
      setState('error')
    }
  }, [classId, row.studentId, from, to, onSaved])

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
