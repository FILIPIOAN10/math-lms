import { useId } from 'react'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/PasswordInput'

export const okText = 'text-sm text-success-foreground'

export function Field({ label, type, ...props }: { label: string } & React.ComponentProps<typeof Input>) {
  const id = useId()
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {type === 'password' ? <PasswordInput id={id} {...props} /> : <Input id={id} type={type} {...props} />}
    </div>
  )
}
