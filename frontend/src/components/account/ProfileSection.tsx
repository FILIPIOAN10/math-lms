import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import type { Account } from '@/lib/api'
import { roleLabel } from '@/lib/roles'

function signInMethods(account: Account): string {
  if (account.hasPassword && account.googleLinked) return 'Email și parolă, Google'
  if (account.googleLinked) return 'Google'
  return 'Email și parolă'
}

export function ProfileSection({ account }: { account: Account }) {
  return (
    <HomeSection title="Profil">
      <Card>
        <CardContent className="grid gap-x-6 gap-y-2 py-4 text-sm sm:grid-cols-[auto_1fr]">
          <span className="text-muted-foreground">Nume</span>
          <span className="font-medium">{account.fullName}</span>
          <span className="text-muted-foreground">Email</span>
          <span className="break-all">{account.email}</span>
          <span className="text-muted-foreground">Rol</span>
          <span>{roleLabel(account.role)}</span>
          <span className="text-muted-foreground">Conectare</span>
          <span>{signInMethods(account)}</span>
        </CardContent>
      </Card>
    </HomeSection>
  )
}
