import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useValidatedForm } from '@/hooks/useValidatedForm'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { ArrowLeft, Tag, Percent, CalendarDays, Users, Layers, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { promoCodesApi } from '@/api/promo-codes.api'
import { QUERY_KEYS } from '@/lib/constants'
import { usePlans } from './usePlans'

// Blank means "no limit" or "use the default", so it is kept apart from a number
const optionalCount = z.preprocess(
  v => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().int().min(1, 'Enter 1 or more, or leave blank').nullable(),
)

const schema = z.object({
  code:                 z.string().min(1, 'Code is required'),
  discount_type:        z.enum(['percentage', 'fixed_amount', 'free_month', 'bogo']),
  discount_value:       z.coerce.number().min(0, 'Value must be ≥ 0'),
  max_uses:             optionalCount,
  max_uses_per_member:  optionalCount,
  valid_from:           z.string().optional(),
  valid_until:          z.string().optional(),
  applicable_plans:     z.array(z.string()).optional().default([]),
}).superRefine((v, ctx) => {
  const problem = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
  if (v.discount_type === 'percentage' && (v.discount_value <= 0 || v.discount_value > 100)) problem('discount_value', 'Enter a percentage from 1 to 100')
  if (v.discount_type === 'fixed_amount' && v.discount_value <= 0) problem('discount_value', 'Enter an amount above 0')
  if (v.valid_from && v.valid_until && v.valid_until < v.valid_from) problem('valid_until', 'Cannot be before Valid From')
})

type FormValues = z.infer<typeof schema>

interface SavedPromo {
  code: string
  discount_type: FormValues['discount_type']
  discount_value: number
  max_uses?: number
  max_uses_per_member?: number
  valid_from?: string
  valid_until?: string
  applicable_plans?: string[]
}

function SectionHead({ icon: Icon, title, description }: { icon: React.ElementType; title: string; description?: string }) {
  return (
    <div className="flex items-center gap-3 mb-5">
      <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-purple-50 border border-purple-200 text-purple-600">
        <Icon className="w-4 h-4" />
      </div>
      <div>
        <p className="text-sm font-semibold text-slate-700 leading-none">{title}</p>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
    </div>
  )
}

function Field({ label, required, hint, children, error }: {
  label: string; required?: boolean; hint?: string; children: React.ReactNode; error?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
        {label}{required && <span className="text-destructive ml-0.5">*</span>}
      </Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function generateCode(): string {
  const words = ['SAVE', 'GET', 'DEAL', 'FIT', 'GYM', 'OFFER', 'WIN']
  const word = words[Math.floor(Math.random() * words.length)]
  const num = Math.floor(Math.random() * 90 + 10)
  return `${word}${num}`
}

export default function PromoCodeFormPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)

  const { data, isLoading, isLoadingError } = useQuery({
    queryKey: [...QUERY_KEYS.promoCodes, id],
    queryFn: () => promoCodesApi.getById(Number(id)),
    enabled: isEdit,
  })
  const promo = data as SavedPromo | undefined

  const { register, handleSubmit, watch, setValue, formState: { errors } } = useValidatedForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: '',
      discount_type: 'percentage',
      discount_value: 0,
      max_uses: null,
      max_uses_per_member: null,
      valid_from: '',
      valid_until: '',
      applicable_plans: [],
    },
    values: promo ? {
      code:                promo.code,
      discount_type:       promo.discount_type,
      discount_value:      promo.discount_value,
      max_uses:            promo.max_uses ?? null,
      max_uses_per_member: promo.max_uses_per_member ?? null,
      // The server sends a full timestamp; a date box takes only the date
      valid_from:          promo.valid_from?.slice(0, 10) ?? '',
      valid_until:         promo.valid_until?.slice(0, 10) ?? '',
      applicable_plans:    promo.applicable_plans ?? [],
    } : undefined,
  })

  const applicablePlans  = watch('applicable_plans') ?? []
  const discountType     = watch('discount_type')
  const discountValue    = watch('discount_value')

  // Plans on sale, plus any already chosen, so a choice never becomes invisible
  const plans = usePlans().filter(p => p.is_active || applicablePlans.includes(String(p.id)))
  const togglePlan = (planId: string, on: boolean) =>
    setValue('applicable_plans', on ? [...applicablePlans, planId] : applicablePlans.filter(p => p !== planId))

  const activeMutation = useMutation({
    mutationFn: (data: FormValues) => isEdit
      // The code and its discount are fixed once created. 0 and '' remove a limit or date.
      ? promoCodesApi.update(Number(id), {
          max_uses: data.max_uses ?? 0,
          max_uses_per_member: data.max_uses_per_member ?? 1,
          valid_from: data.valid_from ?? '',
          valid_until: data.valid_until ?? '',
          applicable_plans: data.applicable_plans,
        })
      : promoCodesApi.create({ ...data, code: data.code.toUpperCase() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUERY_KEYS.promoCodes })
      toast.success(isEdit ? 'Promo code updated' : 'Promo code created')
      navigate('/promo-codes')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to save promo code'),
  })

  if (isEdit && isLoading) return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-96 w-full" />
    </div>
  )

  if (isEdit && isLoadingError) return (
    <div className="space-y-4">
      <p className="text-sm text-destructive">Could not load this promo code.</p>
      <Button variant="outline" onClick={() => navigate('/promo-codes')}>Back to promo codes</Button>
    </div>
  )

  return (
    <div className="flex flex-col">

      {/* ── Header ── */}
      <div className="shrink-0 -mx-6 -mt-6 px-8 pt-8 pb-6"
        style={{ background: 'linear-gradient(to bottom, #f5f3ff 0%, #ede9fe 35%, #f8f7ff 60%, rgba(255,255,255,0) 100%)' }}>
        <button onClick={() => navigate('/promo-codes')}
          className="mb-3 flex items-center gap-1 text-sm font-medium text-purple-500 hover:text-purple-700 transition-colors">
          <ArrowLeft className="h-4 w-4" /> Promo Codes
        </button>
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-purple-500 flex items-center justify-center text-white shadow-sm">
            <Tag className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-[1.75rem] font-semibold tracking-wide text-[#1a1a2e] leading-tight">
              {isEdit ? 'Edit Promo Code' : 'New Promo Code'}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5 tracking-wide">
              {isEdit ? 'Update promotional discount code details' : 'Create a discount code for plans and memberships'}
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit(v => activeMutation.mutate(v))} className="space-y-4 mt-6">

        {/* ── Code & Discount ── */}
        <div className="bg-card border rounded-xl px-6 pt-6 pb-7">
          <SectionHead icon={Percent} title="Code & Discount" description="The promo code and discount it applies" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="col-span-2">
              <Field label="Promo Code" required error={errors.code?.message}
                hint={isEdit
                  ? 'The code and discount cannot be changed. To change them, deactivate this and create a new code.'
                  : 'Will be stored in uppercase — e.g. SAVE20, FIT50'}>
                <div className="flex gap-2">
                  <Input {...register('code')}
                    disabled={isEdit}
                    placeholder="e.g. SAVE20"
                    className="uppercase font-mono tracking-widest"
                    onChange={e => setValue('code', e.target.value.toUpperCase(), { shouldValidate: true })} />
                  {!isEdit && (
                    <button type="button" title="Generate random code"
                      onClick={() => setValue('code', generateCode(), { shouldValidate: true })}
                      className="shrink-0 h-9 w-9 rounded-md border border-input bg-background flex items-center justify-center text-muted-foreground hover:text-purple-600 hover:border-purple-300 transition-colors">
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </Field>
            </div>
            <Field label="Discount Type" required>
              <select className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                disabled={isEdit} {...register('discount_type')}>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed_amount">Fixed (₹)</option>
                {/* Not offered for new codes, but a saved one may be of these kinds */}
                {promo?.discount_type === 'free_month' && <option value="free_month">Free month</option>}
                {promo?.discount_type === 'bogo' && <option value="bogo">Buy one, get one</option>}
              </select>
            </Field>
            <Field label={discountType === 'percentage' ? 'Discount (%)' : 'Discount (₹)'}
              required error={errors.discount_value?.message}>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-medium">
                  {discountType === 'percentage' ? '%' : '₹'}
                </span>
                <Input type="number" min="0" step="0.01" className="pl-7"
                  disabled={isEdit} {...register('discount_value')} placeholder="0" />
              </div>
              {discountType === 'percentage' && Number(discountValue) > 0 && Number(discountValue) <= 100 && (
                <p className="text-xs text-purple-600 font-medium mt-1">{discountValue}% off the plan price</p>
              )}
            </Field>
          </div>
        </div>

        {/* ── Usage Limits ── */}
        <div className="bg-card border rounded-xl px-6 pt-6 pb-7">
          <SectionHead icon={Users} title="Usage Limits" description="How many times can this code be used?" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="col-span-1">
              <Field label="Total Max Uses" hint="Leave blank for unlimited" error={errors.max_uses?.message}>
                <Input type="number" min="1" {...register('max_uses')} placeholder="Unlimited" />
              </Field>
            </div>
            <div className="col-span-1">
              <Field label="Max Uses Per Member" hint="Leave blank for once per member" error={errors.max_uses_per_member?.message}>
                <Input type="number" min="1" {...register('max_uses_per_member')} placeholder="1" />
              </Field>
            </div>
          </div>
        </div>

        {/* ── Validity Period ── */}
        <div className="bg-card border rounded-xl px-6 pt-6 pb-7">
          <SectionHead icon={CalendarDays} title="Validity Period" description="When is this promo code active?" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="Valid From" hint="Leave blank to start immediately">
              <Input type="date" {...register('valid_from')} />
            </Field>
            <Field label="Valid Until" hint="Leave blank for no expiry" error={errors.valid_until?.message}>
              <Input type="date" {...register('valid_until')} />
            </Field>
          </div>
        </div>

        {/* ── Applicable Plans ── */}
        <div className="bg-card border rounded-xl px-6 pt-6 pb-7">
          <SectionHead icon={Layers} title="Applicable Plans"
            description="Restrict to specific plans, or leave empty to apply to all plans" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-2">
            {plans.map(plan => (
              <label key={plan.id} className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="h-4 w-4 accent-purple-600"
                  checked={applicablePlans.includes(String(plan.id))}
                  onChange={e => togglePlan(String(plan.id), e.target.checked)} />
                {plan.name}
              </label>
            ))}
          </div>
          {applicablePlans.length === 0 && (
            <p className="text-xs text-muted-foreground mt-2">No restrictions — applies to all plans</p>
          )}
          {applicablePlans.length > 0 && (
            <p className="text-xs text-muted-foreground mt-2">
              Restricted to {applicablePlans.length} plan{applicablePlans.length > 1 ? 's' : ''}
            </p>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="flex justify-end gap-3 py-2">
          <Button type="button" variant="outline" onClick={() => navigate('/promo-codes')}>Cancel</Button>
          <Button type="submit" disabled={activeMutation.isPending}
            className="bg-purple-600 hover:bg-purple-700 text-white min-w-36">
            {activeMutation.isPending ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Code'}
          </Button>
        </div>
      </form>
    </div>
  )
}
