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
  CreditCard, Repeat, Calendar,
  CalendarPlus, Pause, Play, X, ArrowUpCircle, RefreshCw,
  Ban, Mail, Phone, TrendingUp, FileText, ChevronRight,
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

  // Auto-fetch the payment for this subscription
  const { data: subPayment } = useQuery<Payment | null>({
    queryKey: ['subscription-payment', subId],
    queryFn: async () => {
      const payments = await paymentsApi.listByMember(sub!.member_id, { per_page: 100 })
      const items = (payments as any)?.items ?? (payments as any)?.data ?? []
      const match = items.find((p: any) => p.subscription_id === sub!.id)
      if (!match) return null
      return paymentsApi.getById(match.id) as Promise<Payment>
    },
    enabled: !!sub?.member_id,
  })

  // All subscriptions for this member
  const { data: memberSubsRaw } = useQuery({
    queryKey: ['member-subscriptions', sub?.member_id],
    queryFn: () => subscriptionsApi.getByMember(sub!.member_id),
    enabled: !!sub?.member_id,
  })
  const memberSubs: any[] = (memberSubsRaw as any)?.items ?? (memberSubsRaw as any)?.data ?? (Array.isArray(memberSubsRaw) ? memberSubsRaw : [])

  // All payments for this member
  const { data: memberPaymentsRaw } = useQuery({
    queryKey: ['member-payments', sub?.member_id],
    queryFn: () => paymentsApi.listByMember(sub!.member_id, { per_page: 100 }),
    enabled: !!sub?.member_id,
  })
  const memberPayments: Payment[] = (memberPaymentsRaw as any)?.items ?? (memberPaymentsRaw as any)?.data ?? (Array.isArray(memberPaymentsRaw) ? memberPaymentsRaw : [])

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

  const daysTotal = sub.end_date && sub.start_date
    ? Math.ceil((new Date(sub.end_date).getTime() - new Date(sub.start_date).getTime()) / 86400000)
    : 90
  const progressPct = isCancelled ? 0 : Math.max(0, Math.min(100, (days / daysTotal) * 100))
  const circumference = 2 * Math.PI * 54
  const strokeOffset = circumference - (progressPct / 100) * circumference
  const ringColor = days <= 0 ? '#EF4444' : days <= 7 ? '#F97316' : days <= 30 ? '#F59E0B' : '#059669'

  const statusDotColor =
    isActive    ? 'bg-emerald-500' :
    isPaused    ? 'bg-amber-400'   :
    isCancelled ? 'bg-red-500'     : 'bg-slate-400'

  return (
    <div className="space-y-5">

      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-sm text-slate-400">
        <button onClick={() => navigate('/memberships')} className="hover:text-slate-600 transition-colors">Memberships</button>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-slate-600 font-medium">Subscription #{sub.id}</span>
      </nav>

      {/* ── Header Card ── */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-md">
        <div className="px-7 pt-6 pb-5">

          {/* Top row: identity + actions */}
          <div className="flex items-start justify-between gap-6">

            {/* Avatar + member info */}
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xl font-bold shrink-0 select-none">
                {initials}
              </div>
              <div>
                <h1 className="text-[22px] font-bold text-slate-900 leading-tight tracking-tight">{memberName}</h1>
                <div className="flex items-center gap-4 mt-1 text-sm text-slate-500 flex-wrap">
                  {memberUser?.phone && (
                    <span className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5" /> {memberUser.phone}
                    </span>
                  )}
                  {memberUser?.email && (
                    <span className="flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5" /> {memberUser.email}
                    </span>
                  )}
                  <span className={`inline-block h-2.5 w-2.5 rounded-full ${statusDotColor}`} title={sub.status} />
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-[15px] font-semibold text-slate-700">{sub.plan?.name ?? `Plan #${sub.plan_id}`}</span>
                  <span className="text-xs font-medium bg-slate-100 text-slate-500 px-2 py-0.5 rounded-md">#{sub.id}</span>
                  {hasFreeTime && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-teal-50 text-teal-700 rounded-full px-2.5 py-0.5 border border-teal-100">
                      <CalendarPlus className="h-3 w-3" /> +{freeTimeLabel} free
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Action buttons */}
            {canManage && (
              <div className="flex items-center gap-2 flex-wrap justify-end shrink-0">
                {isExpired && (
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs"
                    onClick={() => navigate(`/memberships/renew?subId=${sub.id}`)}>
                    <RefreshCw className="h-3.5 w-3.5" /> Renew
                  </Button>
                )}
                {isActive && (
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs"
                    onClick={() => navigate(`/memberships/new?member_id=${sub.member_id}&extend_from=${sub.id}`)}>
                    <CalendarPlus className="h-3.5 w-3.5" /> Add Free Time
                  </Button>
                )}
                {(isExpired || isActive) && (
                  <Button size="sm" className="gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                    onClick={() => setUpgradeOpen(true)}>
                    <ArrowUpCircle className="h-3.5 w-3.5" /> Upgrade
                  </Button>
                )}
                {isActive && (sub.pause_count ?? 0) < 2 && (
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs"
                    onClick={() => setPauseOpen(true)}>
                    <Pause className="h-3.5 w-3.5" /> Pause
                  </Button>
                )}
                {isPaused && (
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs"
                    onClick={() => setResumeOpen(true)}>
                    <Play className="h-3.5 w-3.5" /> Resume
                  </Button>
                )}
                {(isActive || isPaused) && (
                  <Button size="sm" variant="outline"
                    className="gap-1.5 text-xs border-red-200 text-red-600 hover:bg-red-50"
                    onClick={() => setCancelOpen(true)}>
                    <X className="h-3.5 w-3.5" /> Cancel
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-4 gap-4 mt-6 pt-5 border-t border-slate-100">
            {[
              { label: 'Start Date', value: formatDate(sub.start_date) },
              { label: 'End Date',   value: formatDate(sub.end_date) },
              { label: 'Days Left',
                value: isCancelled ? '—' : days <= 0 ? 'Expired' : `${days}d`,
                cls: days <= 0 ? 'text-red-500' : days <= 7 ? 'text-orange-500' : days <= 30 ? 'text-amber-500' : 'text-blue-600' },
              { label: 'Amount', value: fmt(sub.final_amount ?? sub.plan?.price_amount, sub.currency) },
            ].map(({ label, value, cls }) => (
              <div key={label} className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wide">{label}</span>
                <span className={`text-lg font-bold tracking-tight ${cls ?? 'text-slate-900'}`}>{value}</span>
              </div>
            ))}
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

        {/* Col 2 — Payment */}
        <Card className="border border-gray-100 shadow-sm rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
            <div className="h-7 w-7 rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
              <CreditCard className="h-4 w-4 text-emerald-600" />
            </div>
            <h3 className="text-sm font-semibold text-gray-900">Payment</h3>
          </div>
          <CardContent className="p-0">
            {/* Member one-liner */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-border/40">
              <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                <span className="text-xs font-bold text-blue-600">{initials}</span>
              </div>
              <button
                onClick={() => navigate(`/members/${sub.member_id}`)}
                className="text-sm font-semibold text-blue-600 hover:text-blue-800 transition-colors">
                {memberName}
              </button>
            </div>

            <InfoRow
              icon={<TrendingUp className="h-3.5 w-3.5" />}
              label="Amount Paid"
              value={
                <span className="flex items-center gap-1.5">
                  {fmt(subPayment?.amount ?? sub.final_amount ?? sub.plan?.price_amount, sub.currency)}
                  {(sub.discount_amount ?? 0) > 0 && (
                    <span className="text-xs text-emerald-600 font-medium line-through text-slate-400">{fmt(sub.original_amount)}</span>
                  )}
                </span>
              }
            />
            <InfoRow icon={<span className="text-xs font-bold text-emerald-600">%</span>} label="Discount"
              value={(sub.discount_amount ?? 0) > 0 ? fmt(sub.discount_amount) : '—'} valueClass={(sub.discount_amount ?? 0) > 0 ? 'text-emerald-600' : 'text-slate-400'} />
            <InfoRow icon={<CreditCard className="h-3.5 w-3.5" />} label="Method"
              value={subPayment?.payment_method ? subPayment.payment_method.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : '—'} />
            <InfoRow icon={<Calendar className="h-3.5 w-3.5" />} label="Paid On"
              value={subPayment?.paid_at ? formatDate(subPayment.paid_at) : '—'} />

            {/* View Invoice */}
            <div className="px-4 py-3 border-t border-border/40">
              <button
                onClick={async () => {
                  if (subPayment) { setInvoicePayment(subPayment); return }
                  try {
                    const payments = await paymentsApi.listByMember(sub.member_id, { per_page: 100 })
                    const items = (payments as any)?.items ?? (payments as any)?.data ?? []
                    const match = items.find((p: any) => p.subscription_id === sub.id)
                    if (match) { const full = await paymentsApi.getById(match.id); setInvoicePayment(full as Payment) }
                    else toast.error('No payment found for this subscription')
                  } catch { toast.error('Failed to load invoice') }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-600 hover:text-teal-800 transition-colors">
                <FileText className="h-3.5 w-3.5" /> View Invoice
              </button>
            </div>

            {/* Cancellation */}
            {sub.cancellation_reason && (
              <>
                <div className="px-4 pt-3 pb-1 border-t border-border/40">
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

        {/* Col 3 — Active Status */}
        <Card className="border border-gray-100 shadow-sm rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
            <span className={`h-3 w-3 rounded-full ${statusDotColor}`} />
            <h3 className="text-sm font-semibold text-gray-900">Status</h3>
          </div>
          <CardContent className="p-6 text-center">
            {/* Circular progress ring */}
            <div className="relative w-[120px] h-[120px] mx-auto mb-4">
              <svg width="120" height="120" viewBox="0 0 120 120" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="60" cy="60" r="54" fill="none" stroke="#F1F5F9" strokeWidth="8" />
                <circle cx="60" cy="60" r="54" fill="none"
                  stroke={ringColor} strokeWidth="8" strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[28px] font-bold text-slate-900 leading-none">
                  {isCancelled ? '—' : days <= 0 ? '0' : days}
                </span>
                <span className="text-xs text-slate-400 font-medium mt-0.5">days left</span>
              </div>
            </div>
            <p className={`text-sm font-semibold mb-5 ${
              isActive ? 'text-emerald-600' : isPaused ? 'text-amber-600' : isCancelled ? 'text-red-600' : 'text-slate-500'
            }`}>
              {sub.status.charAt(0).toUpperCase() + sub.status.slice(1)}
            </p>
            {/* Pause history */}
            <div className="border-t border-slate-100 pt-4 flex items-center justify-between text-sm">
              <span className="text-slate-500 font-medium">Pause History</span>
              <span className="font-semibold text-slate-700">Used {sub.pause_count ?? 0} / 2</span>
            </div>
            {sub.paused_until && (
              <div className="flex items-center justify-between text-sm mt-3 pt-3 border-t border-slate-100">
                <span className="text-slate-500 font-medium">Paused Until</span>
                <span className="font-semibold text-slate-700">{formatDate(sub.paused_until)}</span>
              </div>
            )}
            {sub.pause_reason && (
              <div className="flex items-center justify-between text-sm mt-3 pt-3 border-t border-slate-100">
                <span className="text-slate-500 font-medium">Reason</span>
                <span className="font-semibold text-slate-700">{sub.pause_reason}</span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Membership & Payment history ─────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* Membership history */}
        <Card className="border border-gray-100 rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
            <div className="h-7 w-7 rounded-lg bg-blue-50 flex items-center justify-center shrink-0">
              <Repeat className="h-4 w-4 text-blue-600" />
            </div>
            <h3 className="text-sm font-semibold text-gray-900">Membership History</h3>
            <span className="ml-auto text-xs text-slate-400">{memberSubs.length} record{memberSubs.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60">
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Plan</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Start</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">End</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                </tr>
              </thead>
              <tbody>
                {memberSubs.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-400">No records</td></tr>
                )}
                {memberSubs.map((s: any) => {
                  const isCurrentSub = s.id === subId
                  const statusColor =
                    s.status === 'active'    ? 'bg-emerald-500' :
                    s.status === 'paused'    ? 'bg-amber-400'   :
                    s.status === 'cancelled' ? 'bg-red-500'     : 'bg-slate-400'
                  return (
                    <tr key={s.id}
                      className={cn('border-b border-slate-50 last:border-0 hover:bg-slate-50/50 cursor-pointer transition-colors', isCurrentSub && 'bg-blue-50/40')}
                      onClick={() => !isCurrentSub && navigate(`/memberships/${s.id}`)}>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {s.plan?.name ?? `Plan #${s.plan_id}`}
                        {isCurrentSub && <span className="ml-1.5 text-[10px] font-semibold bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded">Current</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{s.start_date ? formatDate(s.start_date) : '—'}</td>
                      <td className="px-4 py-3 text-slate-500">{s.end_date ? formatDate(s.end_date) : '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block h-2 w-2 rounded-full ${statusColor}`} title={s.status} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Payment history */}
        <Card className="border border-gray-100 rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
            <div className="h-7 w-7 rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
              <CreditCard className="h-4 w-4 text-emerald-600" />
            </div>
            <h3 className="text-sm font-semibold text-gray-900">Payment History</h3>
            <span className="ml-auto text-xs text-slate-400">{memberPayments.length} record{memberPayments.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60">
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Date</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Amount</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Method</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                </tr>
              </thead>
              <tbody>
                {memberPayments.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-400">No records</td></tr>
                )}
                {memberPayments.map((p: Payment) => {
                  const isCurrentPayment = p.subscription_id === subId
                  const statusColor =
                    p.status === 'completed' ? 'bg-emerald-500' :
                    p.status === 'pending'   ? 'bg-amber-400'   :
                    p.status === 'refunded'  ? 'bg-blue-400'    : 'bg-red-500'
                  return (
                    <tr key={p.id}
                      className={cn('border-b border-slate-50 last:border-0 cursor-pointer hover:bg-slate-50/50 transition-colors', isCurrentPayment && 'bg-emerald-50/40')}
                      onClick={() => { setInvoicePayment(p) }}>
                      <td className="px-4 py-3 text-slate-700">{formatDate(p.paid_at)}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{fmt(p.amount, p.currency)}</td>
                      <td className="px-4 py-3 text-slate-500 capitalize">{p.payment_method.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block h-2 w-2 rounded-full ${statusColor}`} title={p.status} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>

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
