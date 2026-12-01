import { useState, useMemo } from 'react'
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
import { FileText, CreditCard, CalendarDays, X } from 'lucide-react'

const PER_PAGE = 20

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}
function firstOfMonthStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}

export default function PaymentsListPage() {
  const [page, setPage] = useState(1)
  const [invoicePayment, setInvoicePayment] = useState<Payment | null>(null)
  const [dateFrom, setDateFrom] = useState(firstOfMonthStr())
  const [dateTo, setDateTo]     = useState(todayStr())

  const dateFilter = useMemo(() => ({
    from: dateFrom || undefined,
    to:   dateTo   || undefined,
  }), [dateFrom, dateTo])

  const { data, isLoading, isError } = useQuery({
    queryKey: [...QUERY_KEYS.payments({ page, per_page: PER_PAGE }), dateFrom, dateTo],
    queryFn: () => paymentsApi.list({ page, per_page: PER_PAGE, ...dateFilter }),
  })

  // Fetch up to 1000 completed payments for the date range to compute total collected
  const collectedQuery = useQuery({
    queryKey: ['payments', 'collected', dateFrom, dateTo],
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

  // Sum collected amounts for the filtered period
  const collectedPayments: Payment[] = (
    (collectedQuery.data as { payments?: Payment[] })?.payments ??
    (collectedQuery.data as { items?: Payment[] })?.items ??
    []
  )
  const totalCollected = collectedPayments.reduce((sum, p) => sum + (p.amount ?? 0), 0)

  const handleViewInvoice = async (id: number) => {
    const payment = await paymentsApi.getById(id)
    setInvoicePayment(payment as Payment)
  }

  const clearDates = () => { setDateFrom(''); setDateTo('') }
  const hasDateFilter = dateFrom || dateTo

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="View and manage payment records"
        icon={<CreditCard className="h-5 w-5" />}
        statLayout="inline"
        stats={[
          { label: 'Total',     value: tmeta(data),               sub: 'all payments'  },
          { label: 'Completed', value: tmeta(statCompleted.data), sub: 'successful'    },
          { label: 'Pending',   value: tmeta(statPending.data),   sub: 'awaiting'      },
          { label: 'Failed',    value: tmeta(statFailed.data),    sub: 'unsuccessful'  },
        ]}
      />

      {/* ── Date filter + collected stat ── */}
      <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
        {/* Date range picker */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-sm text-gray-500">
            <CalendarDays className="h-4 w-4 text-gray-400" />
            <span className="font-medium text-gray-600">Period</span>
          </div>
          <input
            type="date"
            value={dateFrom}
            onChange={e => { setDateFrom(e.target.value); setPage(1) }}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
          <span className="text-gray-400 text-sm">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={e => { setDateTo(e.target.value); setPage(1) }}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
          {hasDateFilter && (
            <button onClick={clearDates} className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 transition-colors">
              <X className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>

        {/* Total collected */}
        <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 rounded-xl px-5 py-2.5">
          <div>
            <p className="text-[11px] text-emerald-600 font-semibold uppercase tracking-wide">
              {hasDateFilter ? 'Collected in period' : 'Total Collected'}
            </p>
            <p className="text-xl font-bold text-emerald-700 leading-tight">
              {collectedQuery.isLoading ? '…' : formatCurrency(totalCollected)}
            </p>
          </div>
        </div>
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
                      member_id?: number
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
            <Button variant="outline" size="sm" onClick={() => setPage((p) => p - 1)} disabled={page === 1}>
              Previous
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPage((p) => p + 1)} disabled={page * perPage >= total}>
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
