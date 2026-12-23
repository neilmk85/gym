import { useQuery } from '@tanstack/react-query'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { Label } from '@/components/ui/label'

interface Template {
  id: number
  name: string
}

/**
 * Optional dropdown of saved templates for a member's plan. The plan keeps a link
 * to the template, not a copy, so a later edit to the template reaches the member.
 */
export function TemplateSelect({ label, queryKey, load, registration, hint }: {
  label: string
  queryKey: readonly unknown[]
  load: () => Promise<Template[]>
  registration: UseFormRegisterReturn
  hint: string
}) {
  const { data: templates = [], isError } = useQuery({ queryKey, queryFn: load })

  return (
    <div className="space-y-1.5">
      <Label htmlFor={registration.name}>{label}</Label>
      <select id={registration.name} className="w-full border rounded-md px-3 py-2 text-sm bg-background" {...registration}>
        <option value="">No template</option>
        {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {isError
        ? <p className="text-xs text-destructive">Could not load the templates.</p>
        : <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
