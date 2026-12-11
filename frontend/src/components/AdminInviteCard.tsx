import { useState } from 'react'
import { CopyLinkField } from '@/components/CopyLinkField'
import { useConfirm } from '@/components/useConfirm'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { HelpTip } from '@/components/HelpTip'
import { createAdminInvite, revokeInviteLink, type InviteLink } from '@/lib/api'
import { useAdminInvites, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'

/** ADMIN only: single-use teacher links (24 h, approval still needed), with copy and a confirmed revoke. */
export function AdminInviteCard() {
  const { confirm, dialog } = useConfirm()
  const linksQuery = useAdminInvites()
  const links = linksQuery.data ?? []
  const refresh = useRefresh()
  const fetchLinks = () => refresh(queryKeys.users.invites())
  const [loading, setLoading] = useState(false)
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (linksQuery.error && !linksQuery.isFetching ? errorMessage(linksQuery.error) : null)

  async function handleGenerate() {
    setError(null)
    setLoading(true)
    try {
      await createAdminInvite()
      await fetchLinks()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  async function handleRevoke(link: InviteLink) {
    const yes = await confirm({
      title: 'Revoci linkul?',
      body: `Era valabil până la ${formatDate(link.expiresAt)}. După revocare nimeni nu se mai poate înregistra prin el.`,
      confirmLabel: 'Revocă',
      destructive: true,
    })
    if (!yes) return
    setError(null)
    try {
      await revokeInviteLink(link.id)
      await fetchLinks()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Card>
      {dialog}
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          Invitații pentru profesori
          <HelpTip label="Despre invitațiile pentru profesori">
            Profesorul invitat vede și schimbă, după aprobare, doar clasele și testele lui. Rolul de administrator îl dai tu,
            la aprobare. Din motive de securitate, linkul are <strong>o singură utilizare</strong>, expiră în{' '}
            <strong>24 de ore</strong>, iar contul creat necesită <strong>aprobare manuală</strong>.
          </HelpTip>
        </CardTitle>
        <CardDescription>Un link de o singură folosință, valabil 24 de ore.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-end gap-4">
          <Button disabled={loading} onClick={handleGenerate}>
            {loading ? 'Se generează…' : 'Generează link sigur'}
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {links.length > 0 && (
          <div className="space-y-4 pt-4 border-t border-border">
            <Label>Linkuri active:</Label>
            {links.map((link) => (
              <div key={link.id} className="space-y-2 p-3 bg-muted/50 rounded-lg">
                <CopyLinkField
                  id={`admin-invite-${link.id}`}
                  label={`Link pentru profesor (expiră ${formatDate(link.expiresAt)})`}
                  url={link.url}
                />
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <div className="flex flex-col">
                    <span>Folosit: {link.uses} din {link.maxUses}</span>
                    <span className="text-xs">Expiră: {formatDate(link.expiresAt)}</span>
                  </div>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => void handleRevoke(link)}
                  >
                    Revocă
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}