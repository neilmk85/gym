import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ConfirmModal } from '@/components/shared/ConfirmModal'
import { subscriptionsApi } from '@/api/subscriptions.api'
import { plansApi } from '@/api/plans.api'
import { paymentsApi } from '@/api/payments.api'
import { formatDate } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'
import type { Subscription } from '@/types/subscription.types'
import type { Payment } from '@/types/payment.types'
import { InvoiceModal } from '@/components/shared/InvoiceModal'
import {
  Home, ChevronRight, CreditCard, Repeat, Calendar,
  CalendarPlus, Pause, Play, X, ArrowUpCircle, RefreshCw,
  Ban, Mail, Phone, TrendingUp, FileText,
} from 'lucide-react'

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
  const role = useAuthStore(s => s.user?.role)
  const canManage = role === 'owner' || role === 'manager' || role === 'reception'

  const [resumeOpen, setResumeOpen]   = useState(false)
  const [invoicePayment, setInvoicePayment] = useState<Payment | null>(null)

  const { data: sub, isLoading } = useQuery<SubExtra>({
    queryKey: ['subscription', subId],
    queryFn: () => subscriptionsApi.getById(subId) as Promise<SubExtra>,
    enabled: !!subId,
  })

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
  const memberName = sub.member?.user
    ? `${sub.member.user.first_name} ${sub.member.user.last_name}`
    : `Member #${sub.member_id}`
  const initials = sub.member?.user
    ? `${sub.member.user.first_name?.[0] ?? ''}${sub.member.user.last_name?.[0] ?? ''}`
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
      <div className="rounded-2xl border border-gray-200 shadow-sm overflow-hidden bg-white">

        {/* Hero banner */}
        <div className="h-28 relative overflow-hidden"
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
          <div className="absolute top-3 right-3 flex items-center gap-2">
            {canManage && isExpired && (
              <>
                <Button size="sm"
                  className="bg-white/20 hover:bg-white/30 text-white border border-white/30 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                  onClick={() => navigate(`/memberships/renew?subId=${sub.id}`)}>
                  <RefreshCw className="h-3.5 w-3.5" /> Renew
                </Button>
                <Button size="sm"
                  className="bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border border-emerald-400/40 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                  onClick={() => navigate(`/memberships/new?member_id=${sub.member_id}&upgrade_from=${sub.id}`)}>
                  <ArrowUpCircle className="h-3.5 w-3.5" /> Upgrade
                </Button>
              </>
            )}
            {canManage && isActive && (
              <>
                <Button size="sm"
                  className="bg-white/20 hover:bg-white/30 text-white border border-white/30 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                  onClick={() => navigate(`/memberships/new?member_id=${sub.member_id}&extend_from=${sub.id}`)}>
                  <CalendarPlus className="h-3.5 w-3.5" /> Add Free Time
                </Button>
                <Button size="sm"
                  className="bg-white/20 hover:bg-white/30 text-white border border-white/30 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                  onClick={() => navigate(`/memberships/transfer`)}>
                  <Repeat className="h-3.5 w-3.5" /> Transfer
                </Button>
              </>
            )}
            {canManage && isPaused && (
              <Button size="sm"
                className="bg-white/20 hover:bg-white/30 text-white border border-white/30 gap-1.5 backdrop-blur-sm shadow-none text-xs"
                onClick={() => setResumeOpen(true)}>
                <Play className="h-3.5 w-3.5" /> Resume
              </Button>
            )}
          </div>

          {/* Member contact — bottom center */}
          <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-4 text-white text-sm font-medium whitespace-nowrap">
            {sub.member?.user?.phone && (
              <span className="flex items-center gap-2 text-white/80">
                <Phone className="h-3.5 w-3.5 opacity-80" /> {sub.member.user.phone}
              </span>
            )}
            {sub.member?.user?.email && (
              <>
                <span className="opacity-30 select-none">·</span>
                <span className="flex items-center gap-2 text-white/80">
                  <Mail className="h-3.5 w-3.5 opacity-80" /> {sub.member.user.email}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Body — initials avatar + name + stats */}
        <div className="px-6 pb-5">
          {/* Avatar */}
          <div className="-mt-10 mb-4">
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
            {sub.member?.user?.email && (
              <InfoRow icon={<Mail className="h-3.5 w-3.5" />} label="Email" value={
                <span className="truncate max-w-[160px] block">{sub.member.user.email}</span>
              } />
            )}
            {sub.member?.user?.phone && (
              <InfoRow icon={<Phone className="h-3.5 w-3.5" />} label="Phone" value={sub.member.user.phone} />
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
