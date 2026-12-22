import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { subscriptionsApi } from '@/api/subscriptions.api'
import { plansApi } from '@/api/plans.api'
import { billingApi } from '@/api/billing.api'
import type { Plan } from '@/types/plan.types'
import { ArrowLeft, TrendingUp, Search, CheckCircle2, ChevronRight } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

function formatDate(d: string | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function fmtCurrency(n: number) {
  return '₹' + n.toLocaleString('en-IN')
}

function durationLabel(days: number) {
  const mo = Math.round(days / 30)
  if (mo === 12) return '12 Months / 1 Year'
  return `${mo} ${mo === 1 ? 'Month' : 'Months'}`
}

function StepDot({ n, active, done }: { n: number; active: boolean; done: boolean }) {
  if (done) return <div className="w-5 h-5 rounded-full bg-[#007a99] flex items-center justify-center"><CheckCircle2 className="h-3 w-3 text-white" /></div>
  if (active) return <div className="w-5 h-5 rounded-full border-2 border-[#007a99] flex items-center justify-center text-[10px] font-bold text-[#007a99]">{n}</div>
  return <div className="w-5 h-5 rounded-full border-2 border-gray-300 flex items-center justify-center text-[10px] font-bold text-gray-400">{n}</div>
}

export default function MembershipUpgradePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const subId = Number(params.get('subId'))

  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null)
  const [planPickerOpen, setPlanPickerOpen] = useState(false)
  const [planSearch, setPlanSearch] = useState('')
  const [confirmed, setConfirmed] = useState(false)

  const { data: sub, isLoading: subLoading } = useQuery({
    queryKey: ['subscription', subId],
    queryFn: () => subscriptionsApi.getById(subId),
    enabled: !!subId,
  })

  const { data: allPlans = [] } = useQuery({
    queryKey: ['plans', 'active'],
    queryFn: () => plansApi.list(true),
  })

  const currentPrice = sub?.plan?.price_amount ?? 0
  const eligiblePlans: Plan[] = allPlans.filter(
    (p) => p.is_active && p.id !== sub?.plan_id && p.price_amount > currentPrice
  )
  const selectedPlan = eligiblePlans.find((p) => p.id === selectedPlanId) ?? null

  const { data: quote, isLoading: quoteLoading } = useQuery({
    queryKey: ['upgrade-quote', subId, selectedPlanId],
    queryFn: () => billingApi.getUpgradeQuote(subId, selectedPlanId!),
    enabled: !!selectedPlanId && !!subId,
  })

  const mutation = useMutation({
    mutationFn: () => subscriptionsApi.upgrade(subId, selectedPlanId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subscriptions'] })
      queryClient.invalidateQueries({ queryKey: ['subscription', subId] })
      setConfirmed(true)
      toast.success('Plan upgraded successfully!')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to upgrade plan'),
  })

  const memberName = [sub?.member?.first_name, sub?.member?.last_name].filter(Boolean).join(' ') || `Member #${sub?.member_id}`

  if (subLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[#00B4D8] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!sub) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <p className="text-gray-500">Subscription not found.</p>
      </div>
    )
  }

  if (confirmed) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
            <CheckCircle2 className="h-8 w-8 text-green-600" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Upgrade Successful!</h2>
          <p className="text-sm text-gray-500">{memberName} is now on <strong>{selectedPlan?.name}</strong></p>
          <button onClick={() => navigate('/memberships')} className="mt-4 px-6 py-2 rounded-lg bg-[#007a99] text-white text-sm font-medium hover:bg-[#006080]">
            Back to Memberships
          </button>
        </div>
      </div>
    )
  }

  const steps = [
    { label: 'Select Plan', done: !!selectedPlanId },
    { label: 'Review', done: false },
  ]

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {/* Header */}
      <div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-6 py-4 flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-gray-900 dark:hover:text-gray-100">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-3 min-w-0">
          <TrendingUp className="h-5 w-5 text-[#007a99] flex-shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100 whitespace-nowrap">Upgrade Membership</h1>
              <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400 font-medium">
                <span className="font-semibold text-gray-800 dark:text-gray-200">{memberName}</span>
                <span className="text-gray-300">·</span>
                <span>ID {sub.member_id}</span>
                <span className="text-gray-300">·</span>
                <span>Current: {sub.plan?.name}</span>
                <span className="text-gray-300">·</span>
                <span>Expires {formatDate(sub.end_date as string)}</span>
              </div>
            </div>
          </div>
        </div>
        <div className="ml-auto hidden md:flex items-center gap-2">
          {steps.map((s, i) => (
            <div key={s.label} className="flex items-center gap-2">
              {i > 0 && <ChevronRight className="h-3 w-3 text-gray-300" />}
              <div className="flex items-center gap-1.5">
                <StepDot n={i + 1} active={i === steps.findIndex(x => !x.done)} done={s.done} />
                <span className="text-xs text-gray-500">{s.label}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="max-w-6xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6">

        {/* LEFT */}
        <div className="space-y-5">

          {/* Plan selection */}
          <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 bg-gray-100 dark:bg-gray-800/70">
              <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-cyan-100 dark:bg-indigo-900/40 text-[#007a99] text-xs flex items-center justify-center font-bold">1</span>
                Select Upgrade Plan
              </h2>
            </div>
            <div className="p-5 space-y-4">
              {/* Current plan */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-wide font-medium mb-0.5">Current Plan</p>
                  <p className="font-semibold text-sm text-gray-900 dark:text-gray-100">{sub.plan?.name ?? `Plan #${sub.plan_id}`}</p>
                  <p className="text-xs text-gray-500">{durationLabel(sub.plan?.billing_period_days ?? 0)} · expires {formatDate(sub.end_date as string)}</p>
                </div>
                <span className="text-lg font-bold text-gray-700 dark:text-gray-300">{fmtCurrency(currentPrice)}</span>
              </div>

              {/* Pick new plan */}
              <button
                type="button"
                onClick={() => setPlanPickerOpen(true)}
                className={`w-full p-3 rounded-lg border-2 text-left transition-all ${selectedPlanId
                  ? 'border-[#1D9BF0] bg-white dark:bg-gray-800'
                  : 'border-dashed border-gray-300 dark:border-gray-700 hover:border-[#1D9BF0]'}`}
              >
                {selectedPlan ? (
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-400 mb-0.5">Upgrading to</p>
                      <p className="font-semibold text-gray-900 dark:text-gray-100">{selectedPlan.name}</p>
                      <p className="text-sm font-semibold text-gray-600 dark:text-gray-400">{durationLabel(selectedPlan.billing_period_days)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-[#007a99]">{fmtCurrency(selectedPlan.price_amount)}</p>
                      <p className="text-xs text-emerald-600 font-medium">+{fmtCurrency(selectedPlan.price_amount - currentPrice)}</p>
                      <button type="button" onClick={e => { e.stopPropagation(); setPlanPickerOpen(true) }} className="text-xs text-[#007a99] underline mt-1">Change</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-gray-400">
                    <TrendingUp className="h-4 w-4" />
                    <span className="text-sm">Click to select an upgrade plan</span>
                  </div>
                )}
              </button>

              {eligiblePlans.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-2">No higher-tier plans available for upgrade.</p>
              )}
            </div>
          </section>

          {/* Proration summary */}
          {selectedPlan && (
            <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 bg-gray-100 dark:bg-gray-800/70">
                <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-cyan-100 dark:bg-indigo-900/40 text-[#007a99] text-xs flex items-center justify-center font-bold">2</span>
                  Upgrade Summary
                </h2>
              </div>
              <div className="p-5 space-y-3">
                {quoteLoading ? (
                  <div className="flex justify-center py-4">
                    <div className="w-6 h-6 border-4 border-[#00B4D8] border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : quote ? (
                  <>
                    <div className="flex justify-between text-sm py-2 border-b border-gray-100 dark:border-gray-800">
                      <span className="text-gray-500">Days remaining on current plan</span>
                      <span className="font-medium">{quote.days_remaining} days</span>
                    </div>
                    <div className="flex justify-between text-sm py-2 border-b border-gray-100 dark:border-gray-800">
                      <span className="text-gray-500">Prorated credit</span>
                      <span className="font-medium text-green-600">−{fmtCurrency(quote.prorated_credit)}</span>
                    </div>
                    <div className="flex justify-between text-sm py-2 border-b border-gray-100 dark:border-gray-800">
                      <span className="text-gray-500">New plan charge ({selectedPlan.name})</span>
                      <span className="font-medium">{fmtCurrency(quote.new_plan_charge)}</span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="font-semibold text-gray-900 dark:text-gray-100">Amount Due</span>
                      <span className="font-bold text-xl text-[#007a99]">{fmtCurrency(quote.amount_due)}</span>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-gray-400 text-center py-2">Calculating upgrade cost…</p>
                )}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT SUMMARY */}
        <div className="space-y-4">
          <div className="rounded-xl bg-[#007a99] text-white overflow-hidden">
            <div className="px-5 py-4 flex items-center gap-3 border-b border-white/20">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
                <TrendingUp className="h-5 w-5 text-white" />
              </div>
              <span className="font-bold text-white text-base">Upgrade Summary</span>
            </div>
            <div className="p-5 space-y-3 text-sm">
              {selectedPlan ? (
                <>
                  <div className="flex justify-between"><span className="text-white/70">New Plan</span><span className="font-semibold">{selectedPlan.name}</span></div>
                  <div className="flex justify-between"><span className="text-white/70">Duration</span><span className="font-semibold">{durationLabel(selectedPlan.billing_period_days)}</span></div>
                  <div className="flex justify-between"><span className="text-white/70">Plan Price</span><span className="font-semibold">{fmtCurrency(selectedPlan.price_amount)}</span></div>
                  {quote && !quoteLoading && (
                    <>
                      <div className="flex justify-between"><span className="text-white/70">Credit Applied</span><span className="font-semibold text-green-300">−{fmtCurrency(quote.prorated_credit)}</span></div>
                      <div className="border-t border-white/20 pt-3 flex justify-between">
                        <span className="text-white font-semibold">Amount Due</span>
                        <span className="text-xl font-bold">{fmtCurrency(quote.amount_due)}</span>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <p className="text-white/60 text-center py-2">Select a plan to see summary</p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={!selectedPlanId || mutation.isPending || quoteLoading}
            onClick={() => mutation.mutate()}
            className="w-full py-3 rounded-xl bg-[#007a99] text-white font-semibold text-sm hover:bg-[#006080] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            {mutation.isPending ? (
              <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Upgrading…</>
            ) : (
              <><TrendingUp className="h-4 w-4" /> Confirm Upgrade</>
            )}
          </button>
        </div>
      </div>

      {/* Plan picker modal */}
      <Dialog open={planPickerOpen} onOpenChange={v => { if (!v) setPlanPickerOpen(false) }}>
        <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Select Upgrade Plan</DialogTitle>
          </DialogHeader>
          <div className="relative mb-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              type="text"
              value={planSearch}
              onChange={e => setPlanSearch(e.target.value)}
              placeholder="Search plans…"
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:outline-none focus:ring-2 focus:ring-[#00B4D8]"
              autoFocus
            />
          </div>
          <div className="overflow-y-auto space-y-2 pr-1">
            {eligiblePlans.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-6">No upgrade plans available.</p>
            )}
            {eligiblePlans
              .filter(p => p.name.toLowerCase().includes(planSearch.toLowerCase()))
              .map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => { setSelectedPlanId(p.id); setPlanPickerOpen(false); setPlanSearch('') }}
                  className={`w-full p-3 rounded-lg border-2 text-left transition-all flex items-center justify-between ${selectedPlanId === p.id
                    ? 'border-[#1D9BF0] bg-cyan-50 dark:bg-indigo-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-[#1D9BF0] hover:bg-cyan-50/50'}`}
                >
                  <div>
                    <div className="font-medium text-sm text-gray-900 dark:text-gray-100">{p.name}</div>
                    <div className="text-sm font-semibold text-gray-600 dark:text-gray-400 mt-0.5">
                      {durationLabel(p.billing_period_days)}
                      {p.type !== 'standard' && <span className="ml-1.5 text-xs font-normal capitalize text-[#00B4D8]">({p.type})</span>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-[#007a99]">{fmtCurrency(p.price_amount)}</div>
                    <div className="text-xs text-emerald-600 font-medium">+{fmtCurrency(p.price_amount - currentPrice)}</div>
                    {selectedPlanId === p.id && <CheckCircle2 className="h-4 w-4 text-[#1D9BF0] ml-auto mt-1" />}
                  </div>
                </button>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
