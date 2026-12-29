import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { Page } from '@/components/Page'
import { useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConsentsToConfirmCard, MissingConsentsCard, StudentConsentDialog } from '@/components/consent/StudentConsents'
import { CopyLinkField } from '@/components/CopyLinkField'
import { FilterBar, FilterSelect, NoMatches } from '@/components/FilterBar'
import { HelpTip } from '@/components/HelpTip'
import { InviteLinkCard } from '@/components/InviteLinkCard'
import { AdminInviteCard } from '@/components/AdminInviteCard'
import { PageHeader } from '@/components/PageHeader'
import { PendingAccountsCard } from '@/components/PendingAccountsCard'
import { RowMenu } from '@/components/RowMenu'
import { useConfirm } from '@/components/useConfirm'
import { useAuth } from '@/context/AuthContext'
import {
  createParentInvite,
  linkParent,
  removeStudent,
  type AdminUserSummary,
  type InviteLink,
  type StudentListRow,
} from '@/lib/api'
import { useActiveUsers, useRefresh, useStudentConsents, useStudentRows } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { selectClass } from '@/lib/formClasses'
import { formatDate, initials, roCount } from '@/lib/format'
import { FILTER_FROM, matchesQuery } from '@/lib/search'
import { formatGrade, GRADE_TEXT, gradeBand, romanianGrade } from '@/lib/grades'
import { cn } from '@/lib/utils'
import { LoadingCards } from '@/components/LoadingCards'

/** A student's latest grade in its colour, or a dash before the first one. */
function LastGrade({ row }: { row: StudentListRow | undefined }) {
  const grade = row?.lastScore != null && row.lastMaxScore != null ? romanianGrade(row.lastScore, row.lastMaxScore) : null
  if (grade === null) return <span className="text-muted-foreground">—</span>
  return <span className={cn('font-semibold tabular-nums', GRADE_TEXT[gradeBand(grade)])}>{formatGrade(grade)}</span>
}

/**
 * T6 "Elevi și părinți": everything about people in one place — accounts waiting for approval and students whose account
 * waits for the agreement (each only while someone waits), every student with their parent (invite or link one; the name
 * opens the student's page), and the general invite link. New students join through "Invită elevi" on a class, so they need nothing here. A TEACHER sees only the
 * students of their own classes and can invite their parents; approving accounts, linking existing parents and the
 * invite links for other roles stay with the admins.
 */
export function AdminStudentsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  // From the query cache (lib/queries): at once on the way back, then refreshed.
  const client = useAppQueryClient()
  const refresh = useRefresh()
  const studentsQuery = useActiveUsers('STUDENT')
  const parentsQuery = useActiveUsers('PARENT', isAdmin)
  const rowsQuery = useStudentRows()
  const students = studentsQuery.data ?? []
  /** A change made here (a parent linked, a student removed) shows at once, before the next refresh. */
  const setStudents = (change: (prev: AdminUserSummary[]) => AdminUserSummary[]) =>
    client.setQueryData<AdminUserSummary[]>(queryKeys.users.active('STUDENT'), (prev) => change(prev ?? []))
  // Classes and latest result per student; the columns stay empty if they could not be loaded.
  const rows: Record<number, StudentListRow> = Object.fromEntries((rowsQuery.data ?? []).map((row) => [row.studentId, row]))
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const parents = isAdmin ? parentsQuery.data ?? [] : []
  const loading = studentsQuery.isPending || (isAdmin && parentsQuery.isPending)
  const peopleFailed = (studentsQuery.error && !studentsQuery.data) || (isAdmin && parentsQuery.error && !parentsQuery.data)
  const error = peopleFailed ? 'Nu am putut încărca elevii și părinții.' : null
  const [actionError, setActionError] = useState<string | null>(null)
  // Parent the admin picked per student row (parent id, or '' for none chosen yet).
  const [selectedParent, setSelectedParent] = useState<Record<number, number | ''>>({})
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set())
  // Students ticked on the left (an admin only), for one delete of several.
  const [selected, setSelected] = useState<Set<number>>(new Set())
  // Rows of linked students whose parent the admin is changing: only these show the parent list again.
  const [editingParent, setEditingParent] = useState<Set<number>>(new Set())
  // "✓ Legat de Maria" under a row just linked, so the click visibly did something.
  const [linkedNotes, setLinkedNotes] = useState<Record<number, string>>({})
  // The parent link minted for a student row in this visit, shown under the row until the page is left.
  const [parentLinks, setParentLinks] = useState<Record<number, InviteLink>>({})
  const { confirm, dialog: confirmDialog } = useConfirm()
  // Empty where the app does not ask for the agreement: then nothing about it shows on the page.
  const consentsQuery = useStudentConsents()
  const consents = new Map((consentsQuery.data ?? []).map((consent) => [consent.studentId, consent]))
  const [consentOf, setConsentOf] = useState<number | null>(null)
  const consentStudent = students.find((s) => s.id === consentOf)
  const openConsent = consentOf === null ? undefined : consents.get(consentOf)
  const hasMenu = isAdmin || consents.size > 0

  // classes + last grade per row: without them the rows still list, but the page says they are missing
  const rowsFailed = rowsQuery.error !== null
  const loadPeople = () => refresh(queryKeys.users.all)

  const classNames = [...new Set(Object.values(rows).flatMap((r) => r.classes))]
    .sort((a, b) => a.localeCompare(b, 'ro', { numeric: true }))
  const filtering = query.trim() !== '' || classFilter !== ''
  const visible = students.filter((s) =>
    matchesQuery(query, s.fullName, s.email, s.parentName) && (classFilter === '' || (rows[s.id]?.classes ?? []).includes(classFilter)))
  const clearFilters = () => {
    setQuery('')
    setClassFilter('')
  }

  function setBusy(id: number, busy: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (busy) {
        next.add(id)
      } else {
        next.delete(id)
      }
      return next
    })
  }

  function setEditing(id: number, editing: boolean) {
    setEditingParent((prev) => {
      const next = new Set(prev)
      if (editing) {
        next.add(id)
      } else {
        next.delete(id)
      }
      return next
    })
    setSelectedParent((prev) => ({ ...prev, [id]: '' }))
    setLinkedNotes((prev) => ({ ...prev, [id]: '' }))
  }

  async function handleLink(studentId: number) {
    const parentId = selectedParent[studentId]
    if (parentId === '' || parentId === undefined) {
      return
    }
    setActionError(null)
    setBusy(studentId, true)
    try {
      await linkParent(studentId, parentId)
      // linkParent returns the student without parent details, so reflect the choice
      // from the parent list we already hold.
      const parent = parents.find((p) => p.id === parentId)
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId
            ? { ...s, parentId, parentName: parent?.fullName ?? s.parentName }
            : s,
        ),
      )
      setEditing(studentId, false)
      setLinkedNotes((prev) => ({ ...prev, [studentId]: `✓ Legat de ${parent?.fullName ?? 'părinte'}` }))
    } catch {
      setActionError('Legarea a eșuat. Reîncearcă.')
    } finally {
      setBusy(studentId, false)
    }
  }

  async function handleParentInvite(studentId: number) {
    setActionError(null)
    setBusy(studentId, true)
    try {
      const link = await createParentInvite(studentId)
      setParentLinks((prev) => ({ ...prev, [studentId]: link }))
    } catch (e) {
      setActionError(errorMessage(e))
    } finally {
      setBusy(studentId, false)
    }
  }

  /** Deletes the ticked students the filters still show, after one question naming them. */
  async function handleRemoveSelected() {
    const chosen = visible.filter((s) => selected.has(s.id))
    if (chosen.length === 0) return
    const yes = await confirm({
      title: `Ștergi ${roCount(chosen.length, 'elev', 'elevi')}?`,
      body: (
        <>
          <ul className="mb-2 list-disc pl-5">{chosen.map((s) => <li key={s.id}>{s.fullName}</li>)}</ul>
          Conturile se închid definitiv: elevii nu se mai pot conecta, ies din clase, iar pozele lor și legătura cu
          părinții se șterg. Notele rămân fără nume, ca mediile și statisticile clasei să nu se schimbe. Nu se poate anula.
        </>
      ),
      confirmLabel: 'Șterge elevii',
      destructive: true,
    })
    if (!yes) return
    setActionError(null)
    const removed: number[] = []
    const failures: string[] = []
    for (const s of chosen) {
      setBusy(s.id, true)
      try {
        await removeStudent(s.id)
        removed.push(s.id)
      } catch (e) {
        failures.push(`${s.fullName}: ${errorMessage(e)}`)
      } finally {
        setBusy(s.id, false)
      }
    }
    setStudents((prev) => prev.filter((s) => !removed.includes(s.id)))
    setSelected(new Set())
    if (removed.length > 0) toast({ tone: 'success', message: `${roCount(removed.length, 'elev șters', 'elevi șterși')}.` })
    if (failures.length > 0) setActionError(failures.join(' · '))
  }

  /** "Șterge elevul", after a yes: it cannot be undone, so the dialog says what goes and what stays. */
  async function handleRemove(student: AdminUserSummary) {
    const yes = await confirm({
      title: `Ștergi elevul ${student.fullName}?`,
      body: 'Contul se închide definitiv: elevul nu se mai poate conecta, iese din clase, iar pozele lui și legătura cu '
        + 'părintele se șterg. Notele rămân fără nume, ca mediile și statisticile clasei să nu se schimbe. '
        + 'Nu se poate anula.',
      confirmLabel: 'Șterge elevul',
      destructive: true,
    })
    if (!yes) return
    setActionError(null)
    setBusy(student.id, true)
    try {
      await removeStudent(student.id)
      setStudents((prev) => prev.filter((s) => s.id !== student.id))
      toast({ tone: 'success', message: `${student.fullName} a fost șters.` })
    } catch (e) {
      setActionError(errorMessage(e))
    } finally {
      setBusy(student.id, false)
    }
  }

  return (
    <>
      {confirmDialog}
      {consentStudent && openConsent && (
        <StudentConsentDialog
          key={consentStudent.id}
          student={consentStudent}
          consent={openConsent}
          onClose={() => setConsentOf(null)}
          onDone={() => consentsQuery.refetch()}
        />
      )}
      <Page width="work">
        <PageHeader
          title="Elevi și părinți"
          description="Elevii noi intră cu „Invită elevi” din Clase."
        />
        {isAdmin && <PendingAccountsCard onApproved={() => void loadPeople()} />}
        {!loading && !error && (
          <>
            <ConsentsToConfirmCard students={students} classesOf={(id) => rows[id]?.classes ?? []} onOpen={setConsentOf} />
            <MissingConsentsCard students={students} classesOf={(id) => rows[id]?.classes ?? []} onOpen={setConsentOf} />
          </>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl">
              Elevii{loading ? '' : ` (${students.length})`}
              <HelpTip label="Despre lista de elevi">
                Numele deschide pagina elevului (teme, note, capitole, recapitulare). <strong>Invită părintele</strong> generează
                un link de o singură folosință, valabil 7 zile: părintele care își face cont prin el e legat automat de elev,
                fără aprobare. Dacă părintele are deja cont, alege-l din listă și apasă <strong>Leagă</strong>.
              </HelpTip>
            </CardTitle>
            <CardDescription>Numele deschide pagina elevului.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading && <LoadingCards />}

            {!loading && error && <ErrorState message={error} />}
            {!loading && !error && rowsFailed && (
              <LoadFailed message="Clasele și ultimele note nu s-au încărcat." onRetry={() => void loadPeople()} />
            )}

            {!loading && !error && students.length === 0 && (
              <p className="text-muted-foreground">
                Niciun elev încă. Deschide <Link to="/admin/content" className="text-primary hover:underline">Clase</Link> și
                apasă „Invită elevi” pe rândul clasei.
              </p>
            )}

            {isAdmin && !loading && !error && students.length > 0 && parents.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Niciun părinte nu are încă un cont. Folosește <strong>Invită părintele</strong> pe rândul elevului.
              </p>
            )}

            {actionError && <p className="text-sm text-destructive">{actionError}</p>}

            {!loading && !error && students.length >= FILTER_FROM && (
              <FilterBar
                label="Caută elev, email sau părinte"
                search={query}
                onSearch={setQuery}
                active={filtering}
                onClear={clearFilters}
                shown={visible.length}
                total={students.length}
              >
                {classNames.length > 0 && (
                  <FilterSelect
                    label="Clasa"
                    value={classFilter}
                    onChange={setClassFilter}
                    options={[{ value: '', label: 'Toate clasele' }, ...classNames.map((name) => ({ value: name, label: name }))]}
                  />
                )}
              </FilterBar>
            )}

            {!loading && !error && students.length > 0 && visible.length === 0 && <NoMatches onClear={clearFilters} />}

            {isAdmin && !loading && !error && visible.length > 0 && (() => {
              const ticked = visible.filter((s) => selected.has(s.id)).length
              const all = ticked === visible.length
              return (
                <div className="flex min-h-9 flex-wrap items-center gap-3 px-4 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={all}
                      onChange={() => setSelected(all ? new Set() : new Set(visible.map((s) => s.id)))}
                    />
                    <span>Selectează toți</span>
                  </label>
                  {ticked > 0 && (
                    <>
                      <span className="text-muted-foreground">{roCount(ticked, 'elev selectat', 'elevi selectați')}</span>
                      <Button size="sm" variant="destructive" onClick={() => void handleRemoveSelected()}>Șterge selectați</Button>
                      <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Deselectează</Button>
                    </>
                  )}
                </div>
              )
            })()}
            {!loading && !error && visible.length > 0 && (
              <DataTable label="Elevi și părinți">
                  <thead>
                    <tr>
                      <Th>Elev</Th>
                      <Th>Clasa</Th>
                      <Th>Ultima notă</Th>
                      <Th>Părinte</Th>
                      {hasMenu && <Th className="w-10"><span className="sr-only">Acțiuni</span></Th>}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((s) => {
                      const busy = busyIds.has(s.id)
                      const choice = selectedParent[s.id] ?? ''
                      // The row's parent controls are open: changing a linked parent, or adding one.
                      const editing = editingParent.has(s.id)
                      // One action per row until it is asked for: a linked student shows the parent's name and
                      // "Schimbă", one without shows "Adaugă părinte" (the list and the invite open behind it). With no
                      // parent account to pick, or for a teacher, the only way is the invite, so that is the button.
                      const canPick = isAdmin && parents.length > 0 && editing
                      const inviteOnly = !isAdmin || parents.length === 0
                      return (
                        <Tr key={s.id}>
                          <Td>
                            <div className="flex items-center gap-2.5">
                              {isAdmin && (
                                <input
                                  type="checkbox"
                                  aria-label={`Selectează ${s.fullName}`}
                                  className="size-4 shrink-0 accent-primary"
                                  checked={selected.has(s.id)}
                                  onChange={() => setSelected((old) => {
                                    const next = new Set(old)
                                    if (next.has(s.id)) next.delete(s.id)
                                    else next.add(s.id)
                                    return next
                                  })}
                                />
                              )}
                              <span
                                aria-hidden="true"
                                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                              >
                                {initials(s.fullName)}
                              </span>
                              <div className="min-w-0">
                                <Link to={`/admin/students/${s.id}`} className="block font-medium hover:underline">
                                  {s.fullName}
                                </Link>
                                <span className="block text-xs text-muted-foreground">{s.email}</span>
                              </div>
                            </div>
                          </Td>
                          <Td data-testid={`student-classes-${s.id}`}>
                            {rows[s.id]?.classes.length ? (
                              <span className="flex flex-wrap gap-1">
                                {rows[s.id].classes.map((name) => (
                                  <span key={name} className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium whitespace-nowrap">
                                    {name}
                                  </span>
                                ))}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </Td>
                          <Td data-testid={`student-grade-${s.id}`}>
                            <LastGrade row={rows[s.id]} />
                          </Td>
                          <Td>
                            {s.parentName && (
                              <div className="mb-1 flex flex-wrap items-center gap-2">
                                <span>{s.parentName}</span>
                                {isAdmin && !editing && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Schimbă părintele lui ${s.fullName}`}
                                    disabled={busy}
                                    onClick={() => setEditing(s.id, true)}
                                  >
                                    Schimbă
                                  </Button>
                                )}
                              </div>
                            )}
                            {linkedNotes[s.id] && (
                              <p role="status" className="mb-1 text-sm text-success-foreground">{linkedNotes[s.id]}</p>
                            )}
                            {s.parentId === null && !editing && (
                              inviteOnly ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  data-testid={`parent-invite-${s.id}`}
                                  disabled={busy}
                                  onClick={() => handleParentInvite(s.id)}
                                >
                                  Invită părintele
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  aria-label={`Adaugă un părinte pentru ${s.fullName}`}
                                  disabled={busy}
                                  onClick={() => setEditing(s.id, true)}
                                >
                                  Adaugă părinte
                                </Button>
                              )
                            )}
                            {canPick && (
                              <div className="flex flex-wrap gap-2">
                                <select
                                  className={selectClass}
                                  aria-label={`Părintele lui ${s.fullName}`}
                                  value={choice}
                                  disabled={busy}
                                  onChange={(e) =>
                                    setSelectedParent((prev) => ({
                                      ...prev,
                                      [s.id]: e.target.value === '' ? '' : Number(e.target.value),
                                    }))
                                  }
                                >
                                  <option value="">Alege un părinte…</option>
                                  {parents.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.fullName} ({p.email})
                                    </option>
                                  ))}
                                </select>
                                <Button
                                  size="sm"
                                  disabled={busy || choice === '' || choice === s.parentId}
                                  onClick={() => handleLink(s.id)}
                                >
                                  Leagă
                                </Button>
                                {s.parentId === null && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    data-testid={`parent-invite-${s.id}`}
                                    disabled={busy}
                                    onClick={() => handleParentInvite(s.id)}
                                  >
                                    Invită părintele
                                  </Button>
                                )}
                                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(s.id, false)}>
                                  Anulează
                                </Button>
                              </div>
                            )}
                            {parentLinks[s.id] && s.parentId === null && (
                              <div className="mt-2 max-w-md space-y-1">
                                <CopyLinkField
                                  key={parentLinks[s.id].url}
                                  id={`parent-invite-url-${s.id}`}
                                  label={`Link pentru părintele lui ${s.fullName}`}
                                  url={parentLinks[s.id].url}
                                />
                                <p className="text-xs text-muted-foreground">
                                  O singură folosință · expiră {formatDate(parentLinks[s.id].expiresAt)} · un link nou
                                  îl anulează pe acesta
                                </p>
                              </div>
                            )}
                          </Td>
                          {hasMenu && (
                            <Td numeric data-testid={`student-menu-${s.id}`}>
                              {(isAdmin || consents.has(s.id)) && (
                                <RowMenu
                                  label={`Mai multe acțiuni pentru ${s.fullName}`}
                                  items={[
                                    ...(consents.has(s.id) ? [{ label: 'Acordul pentru cont', onClick: () => setConsentOf(s.id) }] : []),
                                    ...(isAdmin ? [{ label: 'Șterge elevul', destructive: true, testId: `remove-student-${s.id}`, onClick: () => void handleRemove(s) }] : []),
                                  ]}
                                />
                              )}
                            </Td>
                          )}
                        </Tr>
                      )
                    })}
                  </tbody>
                </DataTable>
            )}
          </CardContent>
        </Card>
        {isAdmin && <AdminInviteCard />}

        {isAdmin && <InviteLinkCard />}
      </Page>
    </>
  )
}
