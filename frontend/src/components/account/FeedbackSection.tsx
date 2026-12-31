import { useState } from 'react'
import { FeedbackDialog } from '@/components/FeedbackDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

/** The way to „Spune-ne ce nu merge” on a phone, where the account's menu does not exist. */
export function FeedbackSection() {
  const [open, setOpen] = useState(false)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ceva nu merge?</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">Scrie-i administratorului ce s-a întâmplat și pe ce pagină.</p>
        <Button variant="outline" onClick={() => setOpen(true)}>Spune-ne ce nu merge</Button>
        <FeedbackDialog open={open} onClose={() => setOpen(false)} page="/account" />
      </CardContent>
    </Card>
  )
}
