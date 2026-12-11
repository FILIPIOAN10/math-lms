import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { approveUser, rejectUser, type PendingUser, type Role } from '@/lib/api'
import { usePendingUsers } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { roleLabel } from '@/lib/roles'
import { selectClass } from '@/lib/formClasses'

const ROLE_OPTIONS: Role[] = ['STUDENT', 'PARENT', 'TEACHER', 'ADMIN']

/**
 * Accounts that confirmed their email and wait for the teacher (they came through a general link or Google; class and
 * parent links skip this). Shown on "Elevi și părinți" only while someone waits. `onApproved` lets the page refresh its
 * list, since an approved student or parent belongs there next.
 */
export function PendingAccountsCard({ onApproved }: { onApproved?: () => void }) {
  const client = useAppQueryClient()
  // the same list as the menu's count and the home page: one answer for all three
  const pendingQuery = usePendingUsers(true)
  const pending = pendingQuery.data ?? null
  const error = pendingQuery.isError && pending === null ? 'Nu am putut încărca conturile în așteptare.' : null
  const [actionError, setActionError] = useState<string | null>(null)
  // Role the teacher picks per row, over the loaded list (defaults to the requested role, else STUDENT).
  const [roleById, setRoleById] = useState<Record<number, Role>>({})
  const roleOf = (id: number): Role =>
    roleById[id] ?? pending?.find((u) => u.id === id)?.requestedRole ?? 'STUDENT'
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set())

  function setBusy(id: number, busy: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (busy) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function decide(id: number, approve: boolean) {
    setActionError(null)
    setBusy(id, true)
    try {
      if (approve) await approveUser(id, roleOf(id))
      else await rejectUser(id)
      // gone from the card, the menu's count and the home page at once
      client.setQueryData<PendingUser[]>(queryKeys.users.pending(), (prev) => prev?.filter((u) => u.id !== id))
      if (approve) onApproved?.()
    } catch {
      setActionError(approve ? 'Aprobarea a eșuat. Reîncearcă.' : 'Respingerea a eșuat. Reîncearcă.')
    } finally {
      setBusy(id, false)
    }
  }

  if (error) return <ErrorState message={error} />
  if (!pending || pending.length === 0) return null

  return (
    <Card data-testid="pending-accounts">
      <CardHeader>
        <CardTitle className="text-xl">Conturi de aprobat ({pending.length})</CardTitle>
        <CardDescription>
          Au venit printr-un link general sau prin Google și și-au confirmat emailul. Alege rolul și aprobă-le.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {actionError && <p className="text-sm text-destructive">{actionError}</p>}
        <DataTable label="Conturi de aprobat">
            <thead>
              <tr>
                <Th>Nume</Th>
                <Th>Email</Th>
                <Th>A cerut</Th>
                <Th>Rol la aprobare</Th>
                <Th>Acțiuni</Th>
              </tr>
            </thead>
            <tbody>
              {pending.map((u) => {
                const busy = busyIds.has(u.id)
                return (
                  <Tr key={u.id}>
                    <Td>{u.fullName}</Td>
                    <Td>{u.email}</Td>
                    <Td className="text-muted-foreground">{u.requestedRole ? roleLabel(u.requestedRole) : '—'}</Td>
                    <Td>
                      <select
                        className={selectClass}
                        aria-label={`Rolul lui ${u.fullName}`}
                        value={roleOf(u.id)}
                        disabled={busy}
                        onChange={(e) => setRoleById((prev) => ({ ...prev, [u.id]: e.target.value as Role }))}
                      >
                        {ROLE_OPTIONS.map((role) => (
                          <option key={role} value={role}>
                            {roleLabel(role)}
                          </option>
                        ))}
                      </select>
                    </Td>
                    <Td>
                      <div className="flex gap-2">
                        <Button size="sm" disabled={busy} onClick={() => decide(u.id, true)}>
                          Aprobă
                        </Button>
                        <Button size="sm" variant="destructive" disabled={busy} onClick={() => decide(u.id, false)}>
                          Respinge
                        </Button>
                      </div>
                    </Td>
                  </Tr>
                )
              })}
            </tbody>
          </DataTable>
      </CardContent>
    </Card>
  )
}
