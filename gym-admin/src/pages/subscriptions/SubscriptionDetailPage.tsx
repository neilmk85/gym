import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ConfirmModal } from '@/components/shared/ConfirmModal'
import { FormDrawer } from '@/components/shared/FormDrawer'
import { subscriptionsApi } from '@/api/subscriptions.api'
import { plansApi } from '@/api/plans.api'
import { paymentsApi } from '@/api/payments.api'
import { formatDate, formatCurrency, cn } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'
import type { Subscription } from '@/types/subscription.types'
import type { Plan } from '@/types/plan.types'
import type { Payment } from '@/types/payment.types'
import { InvoiceModal } from '@/components/shared/InvoiceModal'
import {
  Home, ChevronRight, CreditCard, Repeat, Calendar,
  CalendarPlus, Pause, Play, X, ArrowUpCircle, RefreshCw,
  Ban, Mail, Phone, TrendingUp, FileText,
} from 'lucide-react'

// ─── Schemas ─────────────────────────────────────────────────────────────────

const pauseSchema = z.object({
  days:       z.coerce.number().min(1, 'Enter at least 1 day').max(365, 'Max 365 days'),
  start_date: z.string().min(1, 'Start date is required'),
  reason:     z.string().optional(),
})
const cancelSchema = z.object({
  reason:        z.string().min(1, 'Reason is required'),
  feedback:      z.string().optional(),
  refund_amount: z.coerce.number().min(0).optional(),
})
type PauseValues  = z.infer<typeof pauseSchema>
type CancelValues = z.infer<typeof cancelSchema>

// ─── Helpers ─────────────────────────────────────────────────────────────────

function daysLeft(endDate?: string) {
  if (!endDate) return 0
  return Math.ceil((new Date(endDate).getTime() - Date.now()) / 86400000)
}

function fmt(amount?: number, currency = 'INR') {
  if (amount == null) return '—'
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
}

type SubExtra = Subscription & {
  original_amount?: number
  discount_amount?: number
  final_amount?: number
  currency?: string
  next_renewal_date?: string
  pause_count?: number
  paused_until?: string
  pause_reason?: string
  cancellation_reason?: string
  cancellation_feedback?: string
  free_months_added?: number
  free_days_added?: number
  member?: { user?: { first_name?: string; last_name?: string; email?: string; phone?: string } }
}

// ─── InfoRow ─────────────────────────────────────────────────────────────────

function InfoRow({ icon, label, value, valueClass }: {
  icon: React.ReactNode; label: string; value: React.ReactNode; valueClass?: string
}) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-border/40 last:border-0 px-4">
      <div className="flex items-center gap-2.5 text-muted-foreground min-w-0">
        <span className="shrink-0 text-muted-foreground/60">{icon}</span>
        <span className="text-sm">{label}</span>
      </div>
      <span className={`text-sm font-semibold ml-4 shrink-0 ${valueClass ?? 'text-foreground'}`}>{value}</span>
    </div>
  )
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function SubscriptionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const subId = Number(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { hasRole } = useAuthStore()
  const canManage = hasRole(['owner', 'manager', 'reception'])

  const [resumeOpen, setResumeOpen]     = useState(false)
  const [pauseOpen, setPauseOpen]       = useState(false)
  const [cancelOpen, setCancelOpen]     = useState(false)
  const [upgradeOpen, setUpgradeOpen]   = useState(false)
  const [invoicePayment, setInvoicePayment] = useState<Payment | null>(null)

  const { data: sub, isLoading } = useQuery<SubExtra>({
    queryKey: ['subscription', subId],
    queryFn: () => subscriptionsApi.getById(subId) as Promise<SubExtra>,
    enabled: !!subId,
  })

  // Fetch member separately — the subscription endpoint may not nest member.user
  const { data: memberData } = useQuery({
    queryKey: ['member', sub?.member_id],
    queryFn: () => import('@/api/members.api').then(m => m.membersApi.getById(sub!.member_id)),
    enabled: !!sub?.member_id && !sub?.member?.user?.first_name,
  })
  const memberUser = (sub?.member?.user?.first_name
    ? sub.member.user
    : (memberData as any)?.user) as { first_name?: string; last_name?: string; email?: string; phone?: string } | undefined

  const { data: plansData } = useQuery({
    queryKey: ['plans'],
    queryFn: () => plansApi.list({ per_page: 100 }),
  })
  const plans = (plansData as any)?.items ?? (plansData as any)?.data ?? []

  const autoRenewMutation = useMutation({
    mutationFn: (val: boolean) => subscriptionsApi.setAutoRenew(subId, val),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['subscription', subId] }); toast.success('Auto-renew updated') },
    onError: () => toast.error('Failed to update'),
  })

  const resumeMutation = useMutation({
    mutationFn: () => subscriptionsApi.resume(subId),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['subscription', subId] }); toast.success('Membership resumed'); setResumeOpen(false) },
    onError: () => toast.error('Failed to resume'),
  })

  if (isLoading || !sub) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-48 w-full rounded-2xl" />
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-48 w-full rounded-xl" />)}
        </div>
      </div>
    )
  }

  const isActive    = sub.status === 'active'
  const isPaused    = sub.status === 'paused'
  const isCancelled = sub.status === 'cancelled'
  const isExpired   = !isActive && !isPaused && !isCancelled

  const days = daysLeft(sub.end_date)
  const memberName = memberUser?.first_name
    ? `${memberUser.first_name} ${memberUser.last_name}`
    : `Member #${sub.member_id}`
  const initials = memberUser?.first_name
    ? `${memberUser.first_name[0] ?? ''}${memberUser.last_name?.[0] ?? ''}`
    : '?'

  const hasFreeTime = (sub.free_months_added ?? 0) > 0 || (sub.free_days_added ?? 0) > 0
  const freeTimeLabel = [
    (sub.free_months_added ?? 0) > 0 ? `${sub.free_months_added}mo` : '',
    (sub.free_days_added   ?? 0) > 0 ? `${sub.free_days_added}d`   : '',
  ].filter(Boolean).join(' + ')

  const daysColor = days <= 0 ? 'text-red-300' : days <= 7 ? 'text-red-200' : days <= 30 ? 'text-amber-200' : 'text-emerald-200'

  return (
    <div className="space-y-5">

      {/* ── Profile Card ── */}
      <div className="rounded-2xl border border-gray-200 shadow-sm bg-white">

        {/* Hero banner */}
        <div className="h-28 relative overflow-hidden rounded-t-2xl"
          style={{ background: 'linear-gradient(135deg, #042B59 0%, #0553B1 52%, #027DFD 100%)' }}>
          {/* dot texture */}
          <svg className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.07]" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="dots" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.5" fill="white" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#dots)" />
          </svg>
          {/* glow */}
          <div className="absolute inset-0"
            style={{ background: 'radial-gradient(ellipse at 90% 50%, rgba(96,165,250,0.35) 0%, transparent 60%)' }} />

          {/* Breadcrumb */}
          <nav className="absolute top-3.5 left-6 flex items-center gap-1.5 text-xs text-white/70">
            <Home className="h-3 w-3" />
            <ChevronRight className="h-3 w-3 opacity-50" />
            <button onClick={() => navigate('/memberships')} className="hover:text-white transition-colors">Memberships</button>
            <ChevronRight className="h-3 w-3 opacity-50" />
            <span className="text-white font-semibold">Subscription #{sub.id}</span>
          </nav>

          {/* Action buttons — top right */}
          <div className="absolute top-3 right-3 flex items-center gap-1.5 flex-wrap justify-end max-w-[70%]">
            {canManage && isExpired && (
              <Button size="sm"
                className="bg-white/20 hover:bg-white/30 text-white border border-white/30 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                onClick={() => navigate(`/memberships/renew?subId=${sub.id}`)}>
                <RefreshCw className="h-3.5 w-3.5" /> Renew
              </Button>
            )}
            {canManage && isActive && (
              <Button size="sm"
                className="bg-white/20 hover:bg-white/30 text-white border border-white/30 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                onClick={() => navigate(`/memberships/new?member_id=${sub.member_id}&extend_from=${sub.id}`)}>
                <CalendarPlus className="h-3.5 w-3.5" /> Add Free Time
              </Button>
            )}
            {/* Upgrade — expired or active */}
            {canManage && (isExpired || isActive) && (
              <Button size="sm"
                className="bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border border-emerald-400/40 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                onClick={() => setUpgradeOpen(true)}>
                <ArrowUpCircle className="h-3.5 w-3.5" /> Upgrade
              </Button>
            )}
            {/* Pause — active only */}
            {canManage && isActive && (sub.pause_count ?? 0) < 2 && (
              <Button size="sm"
                className="bg-white/20 hover:bg-white/30 text-white border border-white/30 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                onClick={() => setPauseOpen(true)}>
                <Pause className="h-3.5 w-3.5" /> Pause
              </Button>
            )}
            {/* Resume — paused only */}
            {canManage && isPaused && (
              <Button size="sm"
                className="bg-white/20 hover:bg-white/30 text-white border border-white/30 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                onClick={() => setResumeOpen(true)}>
                <Play className="h-3.5 w-3.5" /> Resume
              </Button>
            )}
            {/* Cancel — active or paused */}
            {canManage && (isActive || isPaused) && (
              <Button size="sm"
                className="bg-red-500/20 hover:bg-red-500/30 text-red-100 border border-red-400/40 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                onClick={() => setCancelOpen(true)}>
                <X className="h-3.5 w-3.5" /> Cancel
              </Button>
            )}
          </div>

          {/* Member contact — bottom center */}
          <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-4 text-white text-sm font-medium whitespace-nowrap">
            {memberUser?.first_name && (
              <span className="flex items-center gap-2 text-white font-semibold">
                {memberUser.first_name} {memberUser.last_name}
              </span>
            )}
            {memberUser?.phone && (
              <>
                {memberUser?.first_name && <span className="opacity-30 select-none">·</span>}
                <span className="flex items-center gap-2 text-white/80">
                  <Phone className="h-3.5 w-3.5 opacity-80" /> {memberUser.phone}
                </span>
              </>
            )}
            {memberUser?.email && (
              <>
                <span className="opacity-30 select-none">·</span>
                <span className="flex items-center gap-2 text-white/80">
                  <Mail className="h-3.5 w-3.5 opacity-80" /> {memberUser.email}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Body — initials avatar + name + stats */}
        <div className="px-6 pb-5">
          {/* Avatar */}
          <div className="-mt-10 mb-4 relative z-10">
            <div className="h-20 w-20 rounded-full flex items-center justify-center ring-4 ring-white shadow-md shrink-0"
              style={{ background: 'linear-gradient(135deg, #0553B1 0%, #027DFD 100%)' }}>
              <span className="text-white text-2xl font-bold leading-none select-none">{initials}</span>
            </div>
          </div>

          {/* Name + stats */}
          <div className="flex items-center gap-y-3 flex-wrap">
            {/* Name + badges */}
            <div className="pr-6 border-r border-gray-100 min-w-[180px]">
              <h1 className="text-xl font-bold text-gray-900 leading-tight">{sub.plan?.name ?? `Plan #${sub.plan_id}`}</h1>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className="text-xs text-gray-500 font-medium bg-gray-100 px-2 py-0.5 rounded-md">#{sub.id}</span>
                <StatusBadge status={sub.status} />
                {hasFreeTime && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-teal-50 text-teal-700 rounded-full px-2.5 py-0.5 border border-teal-100">
                    <CalendarPlus className="h-3 w-3" /> +{freeTimeLabel} free
                  </span>
                )}
              </div>
              <button
                onClick={() => navigate(`/members/${sub.member_id}`)}
                className="text-sm text-blue-600 hover:text-blue-800 font-medium mt-1.5 transition-colors">
                {memberName}
              </button>
            </div>

            {/* Stats */}
            <div className="flex-1 flex items-center justify-center divide-x divide-gray-100">
              {[
                { label: 'Start Date', value: formatDate(sub.start_date), sub: 'subscription start' },
                { label: 'End Date',   value: formatDate(sub.end_date),   sub: 'subscription end' },
                { label: 'Days Left',
                  value: isCancelled ? '—' : days <= 0 ? 'Expired' : `${days}d`,
                  sub: isCancelled ? 'terminated' : days <= 0 ? 'expired' : 'remaining',
                  cls: days <= 0 ? 'text-red-500' : days <= 7 ? 'text-orange-500' : days <= 30 ? 'text-amber-500' : 'text-emerald-600' },
                { label: 'Amount', value: fmt(sub.final_amount ?? sub.plan?.price_amount, sub.currency), sub: 'plan price' },
              ].map(({ label, value, sub: subLabel, cls }) => (
                <div key={label} className="px-6 text-center">
                  <p className={`text-lg font-bold ${cls ?? 'text-gray-900'}`}>{value}</p>
                  <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">{label}</p>
                  {subLabel && <p className="text-[10px] text-gray-300">{subLabel}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Detail grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

        {/* Col 1 — Plan & Billing */}
        <Card className="border border-gray-100 shadow-sm rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
            <div className="h-7 w-7 rounded-lg bg-blue-50 flex items-center justify-center shrink-0">
              <CreditCard className="h-4 w-4 text-blue-600" />
            </div>
            <h3 className="text-sm font-semibold text-gray-900">Plan & Billing</h3>
          </div>
          <CardContent className="p-0">
            <InfoRow icon={<CreditCard className="h-3.5 w-3.5" />} label="Plan" value={sub.plan?.name ?? `#${sub.plan_id}`} />
            <InfoRow
              icon={<TrendingUp className="h-3.5 w-3.5" />}
              label="Amount"
              value={
                <span className="flex items-center gap-1.5">
                  {fmt(sub.final_amount ?? sub.plan?.price_amount, sub.currency)}
                  {(sub.discount_amount ?? 0) > 0 && (
                    <span className="text-xs text-emerald-600 font-medium">−{fmt(sub.discount_amount)}</span>
                  )}
                </span>
              }
            />
            <InfoRow
              icon={<Repeat className="h-3.5 w-3.5" />}
              label="Auto-Renew"
              value={
                isActive && canManage ? (
                  <button
                    onClick={() => autoRenewMutation.mutate(!sub.auto_renew)}
                    disabled={autoRenewMutation.isPending}
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full border transition-colors ${
                      sub.auto_renew
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-gray-100 text-gray-500 border-gray-200 hover:bg-gray-200'
                    }`}>
                    {sub.auto_renew ? 'ON' : 'OFF'}
                  </button>
                ) : (
                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                    sub.auto_renew ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'
                  }`}>{sub.auto_renew ? 'ON' : 'OFF'}</span>
                )
              }
            />
            {sub.next_renewal_date && (
              <InfoRow icon={<Calendar className="h-3.5 w-3.5" />} label="Next Renewal" value={formatDate(sub.next_renewal_date)} />
            )}
            {hasFreeTime && (
              <InfoRow icon={<CalendarPlus className="h-3.5 w-3.5" />} label="Free Time" value={freeTimeLabel} valueClass="text-emerald-700" />
            )}
          </CardContent>
        </Card>

        {/* Col 2 — Member */}
        <Card className="border border-gray-100 shadow-sm rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
            <div className="h-7 w-7 rounded-lg bg-sky-50 flex items-center justify-center shrink-0">
              <span className="text-xs font-bold text-sky-600">{initials}</span>
            </div>
            <h3 className="text-sm font-semibold text-gray-900">Member</h3>
          </div>
          <CardContent className="p-0">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-border/40">
              <div className="h-9 w-9 rounded-full bg-sky-100 flex items-center justify-center shrink-0">
                <span className="text-xs font-bold text-sky-600">{initials}</span>
              </div>
              <div className="min-w-0">
                <button
                  onClick={() => navigate(`/members/${sub.member_id}`)}
                  className="text-sm font-semibold text-blue-600 hover:text-blue-800 transition-colors truncate block">
                  {memberName}
                </button>
                <p className="text-xs text-muted-foreground">ID #{sub.member_id}</p>
              </div>
            </div>
            {memberUser?.email && (
              <InfoRow icon={<Mail className="h-3.5 w-3.5" />} label="Email" value={
                <span className="truncate max-w-[160px] block">{memberUser.email}</span>
              } />
            )}
            {memberUser?.phone && (
              <InfoRow icon={<Phone className="h-3.5 w-3.5" />} label="Phone" value={memberUser.phone} />
            )}
            {/* Invoice */}
            <div className="px-4 py-3 border-t border-border/40">
              <button
                onClick={async () => {
                  try {
                    const payments = await paymentsApi.listByMember(sub.member_id, { per_page: 100 })
                    const items = (payments as any)?.items ?? (payments as any)?.data ?? []
                    const match = items.find((p: any) => p.subscription_id === sub.id)
                    if (match) {
                      const full = await paymentsApi.getById(match.id)
                      setInvoicePayment(full as Payment)
                    } else {
                      toast.error('No payment found for this subscription')
                    }
                  } catch { toast.error('Failed to load invoice') }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-600 hover:text-teal-800 transition-colors">
                <FileText className="h-3.5 w-3.5" /> View Invoice
              </button>
            </div>

            {/* Cancellation */}
            {sub.cancellation_reason && (
              <>
                <div className="px-4 pt-3 pb-1">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Cancellation</p>
                </div>
                <InfoRow icon={<X className="h-3.5 w-3.5 text-red-400" />} label="Reason"
                  value={sub.cancellation_reason.replace(/_/g, ' ')} valueClass="text-red-600 capitalize" />
                {sub.cancellation_feedback && (
                  <div className="px-4 py-2.5 text-xs text-muted-foreground bg-red-50/50 border-t border-red-100">
                    {sub.cancellation_feedback}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Col 3 — Status + Pauses */}
        <div className="space-y-4">
          <Card className="border border-gray-100 shadow-sm rounded-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
              <div className="h-7 w-7 rounded-lg bg-gray-50 flex items-center justify-center shrink-0">
                <StatusBadge status={sub.status} />
              </div>
              <h3 className="text-sm font-semibold text-gray-900">Status</h3>
            </div>
            <CardContent className="p-4">
              <div className={`rounded-xl p-4 border ${
                isActive    ? 'bg-emerald-50/80 border-emerald-200' :
                isPaused    ? 'bg-amber-50/80   border-amber-200'  :
                isCancelled ? 'bg-red-50/80     border-red-200'    :
                              'bg-gray-50        border-gray-200'
              }`}>
                <div className="flex items-center justify-between mb-3">
                  <StatusBadge status={sub.status} />
                  {!isCancelled && (
                    <span className={`text-2xl font-black ${
                      days <= 0 ? 'text-red-500' : days <= 7 ? 'text-red-500' :
                      days <= 30 ? 'text-amber-500' : 'text-emerald-600'
                    }`}>
                      {days <= 0 ? 'Exp' : `${days}d`}
                    </span>
                  )}
                </div>
                {!isCancelled && days > 0 && (
                  <div className="h-1.5 rounded-full bg-black/10 overflow-hidden">
                    <div className={`h-full rounded-full ${
                      days <= 7 ? 'bg-red-400' : days <= 30 ? 'bg-amber-400' : 'bg-emerald-500'
                    }`} style={{ width: `${Math.min(100, (days / 365) * 100)}%` }} />
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {sub.pause_count !== undefined && (
            <Card className="border border-gray-100 shadow-sm rounded-2xl overflow-hidden">
              <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
                <div className="h-7 w-7 rounded-lg bg-sky-50 flex items-center justify-center shrink-0">
                  <Pause className="h-4 w-4 text-sky-600" />
                </div>
                <h3 className="text-sm font-semibold text-gray-900">Pause History</h3>
              </div>
              <CardContent className="p-0">
                <InfoRow icon={<Pause className="h-3.5 w-3.5" />} label="Used"
                  value={
                    <span className="flex items-center gap-1.5">
                      <span>{sub.pause_count ?? 0} / 2</span>
                      <span className="flex gap-0.5">
                        {[0, 1].map(i => (
                          <span key={i} className={`h-2 w-3.5 rounded-full inline-block ${i < (sub.pause_count ?? 0) ? 'bg-sky-500' : 'bg-gray-200'}`} />
                        ))}
                      </span>
                    </span>
                  }
                />
                {sub.paused_until && <InfoRow icon={<Calendar className="h-3.5 w-3.5" />} label="Until" value={formatDate(sub.paused_until)} />}
                {sub.pause_reason  && <InfoRow icon={<Ban className="h-3.5 w-3.5" />}      label="Reason" value={sub.pause_reason} />}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Resume confirm */}
      <ConfirmModal
        isOpen={resumeOpen}
        onClose={() => setResumeOpen(false)}
        onConfirm={() => resumeMutation.mutate()}
        title="Resume Membership"
        description={`Resume the paused membership for ${memberName}? It will become active immediately.`}
        confirmLabel="Resume"
        variant="default"
        isLoading={resumeMutation.isPending}
      />

      {/* Pause drawer */}
      <FormDrawer
        isOpen={pauseOpen}
        onClose={() => setPauseOpen(false)}
        title="Pause Membership"
        description={`Pause membership for ${sub?.plan?.name ?? ''}`}
      >
        <PauseForm subId={subId} onClose={() => { setPauseOpen(false); queryClient.invalidateQueries({ queryKey: ['subscription', subId] }) }} />
      </FormDrawer>

      {/* Cancel drawer */}
      <FormDrawer
        isOpen={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel Membership"
        description="This will deactivate the member's membership."
      >
        <CancelForm subId={subId} onClose={() => { setCancelOpen(false); queryClient.invalidateQueries({ queryKey: ['subscription', subId] }) }} />
      </FormDrawer>

      {/* Upgrade modal */}
      <UpgradeModal
        isOpen={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        sub={sub as Subscription}
        plans={plans}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['subscription', subId] })}
      />

      {invoicePayment && (
        <InvoiceModal
          payment={invoicePayment}
          open={!!invoicePayment}
          onClose={() => setInvoicePayment(null)}
        />
      )}
    </div>
  )
}

// ─── Pause Form ───────────────────────────────────────────────────────────────

function PauseForm({ subId, onClose }: { subId: number; onClose: () => void }) {
  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm<PauseValues>({
    resolver: zodResolver(pauseSchema),
    defaultValues: { days: 30, start_date: new Date().toISOString().slice(0, 10) },
  })
  const days = Number(watch('days') ?? 30)

  const mutation = useMutation({
    mutationFn: (d: PauseValues) => subscriptionsApi.pause(subId, d.reason ?? '', d.days, d.start_date),
    onSuccess: () => { toast.success('Subscription paused'); onClose() },
    onError: (err: Error) => toast.error(err.message || 'Failed to pause'),
  })

  return (
    <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-5">
      <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">
        Pausing will extend the subscription end date by the selected duration. Max 2 pauses per subscription.
      </div>
      <div className="space-y-1.5">
        <Label>Pause Duration <span className="text-destructive">*</span></Label>
        <div className="grid grid-cols-3 gap-2">
          {[7, 14, 30].map(d => (
            <button key={d} type="button"
              onClick={() => setValue('days', d)}
              className={cn('rounded-lg border py-2 text-sm font-medium transition-colors',
                days === d ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:border-primary/50'
              )}>
              {d} days
            </button>
          ))}
        </div>
        <Input type="number" min={1} max={365} {...register('days')} className="mt-2" placeholder="Custom days" />
        {errors.days && <p className="text-xs text-destructive">{errors.days.message}</p>}
      </div>
      <div className="space-y-1.5">
        <Label>Pause Start Date <span className="text-destructive">*</span></Label>
        <Input type="date" {...register('start_date')} />
        {errors.start_date && <p className="text-xs text-destructive">{errors.start_date.message}</p>}
      </div>
      <div className="space-y-1.5">
        <Label>Reason <span className="text-muted-foreground text-xs">(optional)</span></Label>
        <Input placeholder="e.g. Travelling, injury" {...register('reason')} />
      </div>
      <div className="flex justify-end gap-3 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>Cancel</Button>
        <Button type="submit" loading={mutation.isPending}>Pause Subscription</Button>
      </div>
    </form>
  )
}

// ─── Cancel Form ──────────────────────────────────────────────────────────────

const CANCEL_REASONS = [
  { value: 'member_request',    label: 'Member Request' },
  { value: 'non_payment',       label: 'Non-Payment' },
  { value: 'relocation',        label: 'Relocation' },
  { value: 'health_issue',      label: 'Health Issue' },
  { value: 'dissatisfied',      label: 'Dissatisfied' },
  { value: 'other',             label: 'Other' },
]

function CancelForm({ subId, onClose }: { subId: number; onClose: () => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<CancelValues>({
    resolver: zodResolver(cancelSchema),
  })
  const mutation = useMutation({
    mutationFn: (d: CancelValues) => subscriptionsApi.cancel(subId, d.reason, d.feedback, d.refund_amount || undefined),
    onSuccess: () => { toast.success('Subscription cancelled'); onClose() },
    onError: (err: Error) => toast.error(err.message || 'Failed to cancel'),
  })
  return (
    <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-5">
      <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
        Cancelling will immediately deactivate this subscription. This action cannot be undone.
      </div>
      <div className="space-y-1.5">
        <Label>Cancellation Reason <span className="text-destructive">*</span></Label>
        <select {...register('reason')} className="w-full border rounded-md px-3 py-2 text-sm bg-background">
          <option value="">— Select reason —</option>
          {CANCEL_REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        {errors.reason && <p className="text-xs text-destructive">{errors.reason.message}</p>}
      </div>
      <div className="space-y-1.5">
        <Label>Feedback <span className="text-muted-foreground text-xs">(optional)</span></Label>
        <Input placeholder="Additional details..." {...register('feedback')} />
      </div>
      <div className="space-y-1.5">
        <Label>Refund Amount <span className="text-muted-foreground text-xs">(optional)</span></Label>
        <Input type="number" min="0" step="1" placeholder="0" {...register('refund_amount')} />
      </div>
      <div className="flex justify-end gap-3 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>Cancel</Button>
        <Button type="submit" variant="destructive" loading={mutation.isPending}>Cancel Subscription</Button>
      </div>
    </form>
  )
}

// ─── Upgrade Modal ────────────────────────────────────────────────────────────

function UpgradeModal({ sub, plans, isOpen, onClose, onSuccess }: {
  sub: Subscription | null; plans: Plan[]; isOpen: boolean; onClose: () => void; onSuccess: () => void
}) {
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null)

  const mutation = useMutation({
    mutationFn: (planId: number) => subscriptionsApi.upgrade(sub!.id, planId),
    onSuccess: () => { toast.success('Subscription upgraded'); onSuccess(); onClose() },
    onError: (err: Error) => toast.error(err.message || 'Failed to upgrade'),
  })

  if (!sub) return null
  const currentPrice = (sub as any).plan?.price_amount ?? 0
  const otherPlans = plans.filter((p: Plan) => p.is_active && p.id !== (sub as any).plan_id && p.price_amount > currentPrice)
  const selectedPlan = otherPlans.find((p: Plan) => p.id === selectedPlanId)

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">Upgrade Plan</DialogTitle>
          <DialogDescription>Switch to a higher-tier plan. Remaining days are credited proportionally.</DialogDescription>
        </DialogHeader>
        <div className="rounded-xl border bg-muted/40 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-0.5">Current Plan</p>
            <p className="font-semibold text-sm">{(sub as any).plan?.name ?? `Plan #${(sub as any).plan_id}`}</p>
          </div>
          <span className="text-lg font-bold text-slate-700">{currentPrice ? formatCurrency(currentPrice) : ''}</span>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-600">Select new plan <span className="text-destructive">*</span></p>
          {otherPlans.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No higher-tier plans available.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5">
              {otherPlans.map((p: Plan) => {
                const isSelected = selectedPlanId === p.id
                const priceDiff = p.price_amount - currentPrice
                return (
                  <button key={p.id} type="button" onClick={() => setSelectedPlanId(p.id)}
                    className={cn('w-full text-left rounded-xl border-2 px-4 py-3 transition-all duration-150',
                      isSelected ? 'border-cyan-500 bg-cyan-50 shadow-md shadow-cyan-100' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    )}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className={cn('w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors',
                          isSelected ? 'border-cyan-500' : 'border-slate-300')}>
                          {isSelected && <div className="w-2 h-2 rounded-full bg-cyan-500" />}
                        </div>
                        <div>
                          <p className="font-semibold text-sm">{p.name}</p>
                          <p className="text-xs text-muted-foreground">{p.billing_period_days} days</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-base">{formatCurrency(p.price_amount)}</p>
                        <p className="text-xs text-emerald-600 font-medium">+{formatCurrency(priceDiff)} upgrade</p>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
        {selectedPlan && (
          <div className="rounded-xl border border-cyan-200 bg-gradient-to-r from-cyan-50 to-teal-50 px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-cyan-700 uppercase tracking-wide">Upgrading to</p>
              <p className="font-bold text-cyan-900">{selectedPlan.name}</p>
            </div>
            <div className="text-right">
              <p className="text-xl font-bold text-cyan-800">{formatCurrency(selectedPlan.price_amount)}</p>
              <p className="text-xs text-cyan-600">{selectedPlan.billing_period_days} days</p>
            </div>
          </div>
        )}
        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>Cancel</Button>
          <Button type="button" disabled={!selectedPlanId || mutation.isPending} loading={mutation.isPending}
            onClick={() => { if (selectedPlanId) mutation.mutate(selectedPlanId) }}>
            Upgrade Plan
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
