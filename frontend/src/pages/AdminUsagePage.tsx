import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { ErrorState } from '@/components/ErrorState'
import { JournalTabs } from '@/components/JournalTabs'
import { LoadingCards } from '@/components/LoadingCards'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import type { PageUsage } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { selectClass } from '@/lib/formClasses'
import { useUsage } from '@/lib/queries'
import { roleLabel } from '@/lib/roles'
import { usePageTitle } from '@/lib/usePageTitle'

const PERIODS = [7, 30, 90]

const role = (row: PageUsage) => (row.role === 'NONE' ? 'Cont neaprobat' : roleLabel(row.role))

/**
 * What the app is used for (V130): the pages opened, by role, and how many of the tests started were handed in. Only
 * numbers: the server keeps no trace of who.
 */
export function AdminUsagePage() {
  usePageTitle('Folosire')
  const [days, setDays] = useState(30)
  const query = useUsage(days)
  const usage = query.data

  return (
    <Page width="work">
      <PageHeader
        title="Folosire"
        description="Ce pagini se deschid și câte teste se predau. Doar numărători pe zi și pe rol, fără nume."
        breadcrumbs={[{ label: 'Acasă', to: '/' }, { label: 'Folosire' }]}
      />
      <JournalTabs current="usage" />

      <div className="space-y-1">
        <Label htmlFor="usage-days">Perioada</Label>
        <select id="usage-days" className={selectClass} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {PERIODS.map((n) => <option key={n} value={n}>Ultimele {roCount(n, 'zi', 'zile')}</option>)}
        </select>
      </div>

      {query.isError && !usage && <ErrorState message={errorMessage(query.error)} />}
      {query.isPending && <LoadingCards />}

      {usage && (
        <>
          <Card>
            <CardContent className="py-2">
              <dl className="divide-y text-sm">
                {[
                  ['Teste începute / predate', `${usage.testsStarted} / ${usage.testsSubmitted}`],
                  ['Ieșiri din test fără predare', usage.testsLeft],
                  ['Poze greu de citit', usage.photosRejected],
                  ['Tur sărit', usage.toursSkipped],
                  ['Deschideri „Nu înțeleg…”', usage.tutorOpened],
                  ['Răspunsuri la „Ai înțeles?”', usage.lessonChecks],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 py-2">
                    <dt>{label}</dt>
                    <dd className="font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-2">
              {usage.pages.length === 0 ? (
                <p className="py-2 text-sm text-muted-foreground">Nicio pagină deschisă în perioada aleasă.</p>
              ) : (
                <DataTable label="Paginile cele mai deschise">
                  <thead>
                    <tr>
                      <Th>Pagina</Th>
                      <Th>Rol</Th>
                      <Th numeric>Deschideri</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.pages.map((row) => (
                      <Tr key={`${row.role} ${row.page}`}>
                        <Td>{row.page}</Td>
                        <Td>{role(row)}</Td>
                        <Td numeric>{row.count}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </Page>
  )
}
