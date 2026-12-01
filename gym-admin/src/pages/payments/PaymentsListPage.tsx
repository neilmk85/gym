import { useState, useMemo, useRef, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { EmptyState } from '@/components/shared/EmptyState'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { InvoiceModal } from '@/components/shared/InvoiceModal'
import { paymentsApi } from '@/api/payments.api'
import { QUERY_KEYS } from '@/lib/constants'
import { formatCurrency, formatDate } from '@/lib/utils'
import type { Payment } from '@/types/payment.types'
import { FileText, CreditCard, ChevronDown, Check, CalendarDays } from 'lucide-react'

const PER_PAGE = 20

// ── Date preset helpers ────────────────────────────────────────────────────
function fmt(d: Date) { return d.toISOString().slice(0, 10) }

type PresetKey =
  | 'today' | 'yesterday' | 'this_week' | 'last_week'
  | 'this_month' | 'last_month' | 'last_3_months' | 'last_6_months'
  | 'this_year' | 'all_time' | 'custom'

const PRESET_LABELS: Record<PresetKey, string> = {
  today:         'Today',
  yesterday:     'Yesterday',
  this_week:     'This Week',
  last_week:     'Last Week',
  this_month:    'This Month',
  last_month:    'Last Month',
  last_3_months: 'Last 3 Months',
  last_6_months: 'Last 6 Months',
  this_year:     'This Year',
  all_time:      'All Time',
  custom:        'Custom Range',
}

const PRESET_ORDER: PresetKey[] = [
  'today', 'yesterday', 'this_week', 'last_week',
  'this_month', 'last_month', 'last_3_months', 'last_6_months',
  'this_year', 'all_time', 'custom',
]

function rangeForPreset(key: PresetKey): { from?: string; to?: string } {
  const now  = new Date()
  const y    = now.getFullYear()
  const m    = now.getMonth()
  const d    = now.getDate()
  const dow  = now.getDay() // 0=Sun
  switch (key) {
    case 'today':
      return { from: fmt(now), to: fmt(now) }
    case 'yesterday': {
      const yd = new Date(y, m, d - 1)
      return { from: fmt(yd), to: fmt(yd) }
    }
    case 'this_week': {
      const start = new Date(y, m, d - dow)
      return { from: fmt(start), to: fmt(now) }
    }
    case 'last_week': {
      const start = new Date(y, m, d - dow - 7)
      const end   = new Date(y, m, d - dow - 1)
      return { from: fmt(start), to: fmt(end) }
    }
    case 'this_month':
      return { from: fmt(new Date(y, m, 1)), to: fmt(now) }
    case 'last_month':
      return { from: fmt(new Date(y, m - 1, 1)), to: fmt(new Date(y, m, 0)) }
    case 'last_3_months':
      return { from: fmt(new Date(y, m - 3, 1)), to: fmt(now) }
    case 'last_6_months':
      return { from: fmt(new Date(y, m - 6, 1)), to: fmt(now) }
    case 'this_year':
      return { from: fmt(new Date(y, 0, 1)), to: fmt(now) }
    case 'all_time':
      return {}
    case 'custom':
      return {}
  }
}

// ── Dropdown component ────────────────────────────────────────────────────
function DatePresetDropdown({ value, onChange }: { value: PresetKey; onChange: (k: PresetKey) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 bg-white hover:bg-gray-50 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-200 shadow-sm"
      >
        <CalendarDays className="h-3.5 w-3.5 text-gray-400" />
        <span className="font-medium">{PRESET_LABELS[value]}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute top-full mt-1.5 left-0 z-50 bg-white border border-gray-200 rounded-xl shadow-lg py-1 min-w-[180px]">
          {PRESET_ORDER.map(key => (
            <button
              key={key}
              onClick={() => { onChange(key); setOpen(false) }}
              className="w-full flex items-center justify-between px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <span>{PRESET_LABELS[key]}</span>
              {value === key && <Check className="h-3.5 w-3.5 text-blue-500" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────
export default function PaymentsListPage() {
  const [page, setPage] = useState(1)
  const [invoicePayment, setInvoicePayment] = useState<Payment | null>(null)
  const [preset, setPreset] = useState<PresetKey>('this_month')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo,   setCustomTo]   = useState('')

  const dateFilter = useMemo(() => {
    if (preset === 'custom') return { from: customFrom || undefined, to: customTo || undefined }
    return rangeForPreset(preset)
  }, [preset, customFrom, customTo])

  const { data, isLoading, isError } = useQuery({
    queryKey: [...QUERY_KEYS.payments({ page, per_page: PER_PAGE }), dateFilter],
    queryFn: () => paymentsApi.list({ page, per_page: PER_PAGE, ...dateFilter }),
  })

  const collectedQuery = useQuery({
    queryKey: ['payments', 'collected', dateFilter],
    queryFn: () => paymentsApi.list({ per_page: 1000, status: 'completed', ...dateFilter }),
    staleTime: 30000,
  })

  const statCompleted = useQuery({ queryKey: ['payments','stat','completed'], queryFn: () => paymentsApi.list({ page: 1, per_page: 1, status: 'completed' }), staleTime: 30000 })
  const statPending   = useQuery({ queryKey: ['payments','stat','pending'],   queryFn: () => paymentsApi.list({ page: 1, per_page: 1, status: 'pending' }),   staleTime: 30000 })
  const statFailed    = useQuery({ queryKey: ['payments','stat','failed'],    queryFn: () => paymentsApi.list({ page: 1, per_page: 1, status: 'failed' }),    staleTime: 30000 })

  const tmeta = (d: unknown) => ((d as any)?.meta?.total ?? '…') as number | string

  const payments = (data as { payments?: unknown[] })?.payments
    ?? (data as { items?: unknown[] })?.items
    ?? []
  const meta = (data as { meta?: { total?: number; per_page?: number } })?.meta
  const total = meta?.total ?? 0
  const perPage = meta?.per_page ?? PER_PAGE

  const collectedPayments: Payment[] = (
    (collectedQuery.data as { payments?: Payment[] })?.payments ??
    (collectedQuery.data as { items?: Payment[] })?.items ??
    []
  )
  const totalCollected = collectedPayments.reduce((sum, p) => sum + (p.amount ?? 0), 0)
  const collectedLabel = preset === 'all_time' ? 'Total Collected' : `Collected (${PRESET_LABELS[preset]})`

  const handleViewInvoice = async (id: number) => {
    const payment = await paymentsApi.getById(id)
    setInvoicePayment(payment as Payment)
  }

  const handlePresetChange = (k: PresetKey) => { setPreset(k); setPage(1) }

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="View and manage payment records"
        icon={<CreditCard className="h-5 w-5" />}
        statLayout="inline"
        stats={[
          { label: 'Total',     value: tmeta(data),               sub: 'all payments' },
          { label: 'Completed', value: tmeta(statCompleted.data), sub: 'successful'   },
          { label: 'Pending',   value: tmeta(statPending.data),   sub: 'awaiting'     },
          { label: 'Failed',    value: tmeta(statFailed.data),    sub: 'unsuccessful' },
          {
            label: collectedLabel,
            value: collectedQuery.isLoading ? '…' : formatCurrency(totalCollected),
            sub: 'completed payments',
          },
        ]}
      />

      {/* ── Date filter bar ── */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <DatePresetDropdown value={preset} onChange={handlePresetChange} />

        {preset === 'custom' && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={customFrom}
              onChange={e => { setCustomFrom(e.target.value); setPage(1) }}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
            <span className="text-gray-400 text-sm">to</span>
            <input
              type="date"
              value={customTo}
              onChange={e => { setCustomTo(e.target.value); setPage(1) }}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
          </div>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {isError && (
            <div className="p-6 text-sm text-destructive">Failed to load payments. Please try again.</div>
          )}
          {isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : !isError && payments.length === 0 ? (
            <EmptyState title="No payments found" />
          ) : (
            <div className="rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-sidebar">
                  <tr>
                    <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Payment ID</th>
                    <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Member</th>
                    <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Mobile</th>
                    <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Amount</th>
                    <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Method</th>
                    <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Status</th>
                    <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Date</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {payments.map((payment, idx) => {
                    const p = payment as {
                      id?: number
                      amount?: number
                      payment_method?: string
                      status?: string
                      created_at?: string
                      member?: { user?: { first_name?: string; last_name?: string; phone?: string } }
                    }
                    const memberName = p.member?.user
                      ? `${p.member.user.first_name ?? ''} ${p.member.user.last_name ?? ''}`.trim()
                      : '-'
                    const memberPhone = p.member?.user?.phone ?? '-'
                    return (
                      <tr key={p.id ?? idx} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs">{p.id ?? '-'}</td>
                        <td className="px-4 py-3 font-medium">{memberName}</td>
                        <td className="px-4 py-3 text-muted-foreground">{memberPhone}</td>
                        <td className="px-4 py-3 font-medium">
                          {p.amount !== undefined ? formatCurrency(p.amount) : '-'}
                        </td>
                        <td className="px-4 py-3 capitalize text-muted-foreground">
                          {p.payment_method?.replace(/_/g, ' ') ?? '-'}
                        </td>
                        <td className="px-4 py-3">
                          {p.status ? <StatusBadge status={p.status} /> : '-'}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {p.created_at ? formatDate(p.created_at) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {p.id && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                              onClick={() => handleViewInvoice(p.id!)}
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Invoice
                            </Button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {!isLoading && total > 0 && (
        <div className="flex items-center justify-between mt-4 text-sm text-muted-foreground">
          <span>
            Showing {Math.min((page - 1) * perPage + 1, total)}–{Math.min(page * perPage, total)} of {total}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}>
              Previous
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page * perPage >= total}>
              Next
            </Button>
          </div>
        </div>
      )}

      <InvoiceModal
        payment={invoicePayment}
        open={!!invoicePayment}
        onClose={() => setInvoicePayment(null)}
      />
    </div>
  )
}
