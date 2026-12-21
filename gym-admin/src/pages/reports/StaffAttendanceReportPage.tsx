import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { staffAttendanceApi, type AttendanceSummaryRow } from '@/api/staff-attendance.api'
import { staffApi } from '@/api/staff.api'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Download, Users, CheckCircle2, XCircle, Clock, TrendingUp, Calendar } from 'lucide-react'
import * as XLSX from 'xlsx'
import { toast } from 'sonner'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line,
} from 'recharts'

// ─── Helpers ─────────────────────────────────────────────────────────────────

type StaffType = 'all' | 'trainer' | 'staff'
type Preset = 'this_month' | 'last_month' | 'this_quarter' | 'last_quarter' | 'custom'

function fmtDate(d: Date) { return d.toISOString().slice(0, 10) }

function presetRange(p: Preset): { from: string; to: string } {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth(), q = Math.floor(m / 3)
  switch (p) {
    case 'this_month':  return { from: fmtDate(new Date(y, m, 1)),         to: fmtDate(new Date(y, m + 1, 0))     }
    case 'last_month':  return { from: fmtDate(new Date(y, m - 1, 1)),     to: fmtDate(new Date(y, m, 0))         }
    case 'this_quarter':return { from: fmtDate(new Date(y, q * 3, 1)),     to: fmtDate(new Date(y, q * 3 + 3, 0)) }
    case 'last_quarter':return { from: fmtDate(new Date(y, (q-1)*3, 1)),   to: fmtDate(new Date(y, q * 3, 0))    }
    default:            return { from: fmtDate(new Date(y, m, 1)),         to: fmtDate(new Date(y, m + 1, 0))     }
  }
}

function fmtCurrency(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n)
}

function fmtHours(h: number) {
  const hrs = Math.floor(h)
  const mins = Math.round((h - hrs) * 60)
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`
}

function pctColor(pct: number) {
  if (pct >= 90) return 'text-emerald-600'
  if (pct >= 75) return 'text-amber-500'
  return 'text-orange-500'
}

function pctBg(pct: number) {
  if (pct >= 90) return 'bg-emerald-500'
  if (pct >= 75) return 'bg-amber-400'
  return 'bg-orange-400'
}

const PRESENT_COLOR = '#16a34a'   // green-600
const ABSENT_COLOR  = '#f59e0b'   // amber-400
const SALARY_BASE   = '#bfdbfe'   // blue-200
const SALARY_EARNED = '#3b82f6'   // blue-500
const DONUT_COLORS  = [PRESENT_COLOR, ABSENT_COLOR]

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffAttendanceReportPage() {
  const [preset, setPreset]       = useState<Preset>('this_month')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo]   = useState('')
  const [staffType, setStaffType] = useState<StaffType>('all')
  const [isDownloading, setIsDownloading] = useState(false)
  const navigate = useNavigate()

  const { from, to } = preset === 'custom'
    ? { from: customFrom, to: customTo }
    : presetRange(preset)

  const canFetch = !!from && !!to

  // Summary rows — fetch trainer type and staff type separately when "all"
  const trainerQ = useQuery({
    queryKey: ['staff-attendance-report', 'trainer', from, to],
    queryFn: () => staffAttendanceApi.attendanceSummary(from, to, 'trainer'),
    enabled: canFetch && (staffType === 'all' || staffType === 'trainer'),
    staleTime: 60000,
  })
  const staffQ = useQuery({
    queryKey: ['staff-attendance-report', 'staff', from, to],
    queryFn: () => staffAttendanceApi.attendanceSummary(from, to, 'staff'),
    enabled: canFetch && (staffType === 'all' || staffType === 'staff'),
    staleTime: 60000,
  })

  // Salary slips — derive month/year from `from`
  const slipMonth = from ? new Date(from).getMonth() + 1 : undefined
  const slipYear  = from ? new Date(from).getFullYear() : undefined
  const slipsQ = useQuery({
    queryKey: ['staff-salary-slips', slipMonth, slipYear],
    queryFn: () => staffAttendanceApi.listSalarySlips(slipMonth, slipYear),
    enabled: canFetch,
    staleTime: 60000,
  })

  // All staff list (for salary baseline)
  const allStaffQ = useQuery({
    queryKey: ['staff', 'all'],
    queryFn: () => staffApi.list({ per_page: 500 } as Parameters<typeof staffApi.list>[0]),
    staleTime: 300000,
  })

  const isLoading = trainerQ.isLoading || staffQ.isLoading

  const rows: AttendanceSummaryRow[] = useMemo(() => {
    const trainerRows = trainerQ.data?.rows ?? []
    const staffRows   = staffQ.data?.rows   ?? []
    if (staffType === 'trainer') return trainerRows
    if (staffType === 'staff')   return staffRows
    return [...trainerRows, ...staffRows]
  }, [trainerQ.data, staffQ.data, staffType])

  const slips = useMemo(() => slipsQ.data ?? [], [slipsQ.data])
  const staffList = useMemo(() => (allStaffQ.data as { data?: ReturnType<typeof Array.prototype.map> })?.data ?? [], [allStaffQ.data])

  // Enrich rows with salary data
  const enriched = useMemo(() => rows.map(row => {
    const slip = slips.find((s: { staff_id: number }) => s.staff_id === row.staff_id)
    const staff = (staffList as Array<{ id: number; salary?: number }>).find(s => s.id === row.staff_id)
    const baseSalary   = slip ? (slip as { base_salary: number }).base_salary   : (staff?.salary ?? 0)
    const earnedSalary = slip ? (slip as { earned_salary: number }).earned_salary : 0
    const deductions   = slip ? (slip as { deductions: number }).deductions     : 0
    const netSalary    = slip ? (slip as { net_salary: number }).net_salary      : 0
    const slipStatus   = slip ? (slip as { status: string }).status              : '—'
    return { ...row, baseSalary, earnedSalary, deductions, netSalary, slipStatus }
  }), [rows, slips, staffList])

  // ── Aggregates for stat chips ──
  const totalStaff    = enriched.length
  const totalPresent  = enriched.reduce((s, r) => s + r.present_days, 0)
  const totalAbsent   = enriched.reduce((s, r) => s + r.absent_days, 0)
  const avgPct        = totalStaff ? Math.round(enriched.reduce((s, r) => s + r.attendance_pct, 0) / totalStaff) : 0
  const totalEarned   = enriched.reduce((s, r) => s + r.earnedSalary, 0)
  const totalBase     = enriched.reduce((s, r) => s + r.baseSalary, 0)

  // ── Chart data ──

  // 1. Bar chart — present vs absent per staff (top 15 by name)
  const barData = enriched.slice(0, 15).map(r => ({
    name: `${r.first_name} ${r.last_name.slice(0, 1)}.`,
    Present: r.present_days,
    Absent:  r.absent_days,
  }))

  // 2. Donut — total days breakdown
  const totalDays = totalPresent + totalAbsent
  const donutData = [
    { name: 'Present', value: totalPresent },
    { name: 'Absent',  value: totalAbsent  },
  ].filter(d => d.value > 0)

  // 3. Salary: earned vs base per staff
  const salaryBar = enriched.filter(r => r.baseSalary > 0).map(r => ({
    name: `${r.first_name} ${r.last_name.slice(0, 1)}.`,
    'Base Salary':   r.baseSalary,
    'Earned Salary': r.earnedSalary || Math.round((r.present_days / Math.max(r.expected_days, 1)) * r.baseSalary),
  }))

  // ── Download ──
  const handleDownload = async () => {
    if (!enriched.length) { toast.error('No data to download'); return }
    setIsDownloading(true)
    try {
      const rows = enriched.map(r => ({
        'Employee ID':    r.employee_id,
        'Name':           `${r.first_name} ${r.last_name}`,
        'Role':           r.role,
        'Working Days':   r.expected_days,
        'Present Days':   r.present_days,
        'Absent Days':    r.absent_days,
        'Hours Worked':   fmtHours(r.hours_worked),
        'Attendance %':   `${r.attendance_pct.toFixed(1)}%`,
        'Base Salary':    r.baseSalary,
        'Earned Salary':  r.earnedSalary || Math.round((r.present_days / Math.max(r.expected_days, 1)) * r.baseSalary),
        'Deductions':     r.deductions,
        'Net Payable':    r.netSalary,
        'Slip Status':    r.slipStatus,
      }))
      const ws = XLSX.utils.json_to_sheet(rows)
      ws['!cols'] = [14, 22, 14, 13, 13, 12, 13, 13, 13, 14, 12, 12, 12].map(w => ({ wch: w }))
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Staff Attendance')
      XLSX.writeFile(wb, `staff-attendance-${from}-to-${to}.xlsx`)
      toast.success('Report downloaded')
    } catch {
      toast.error('Download failed')
    } finally {
      setIsDownloading(false)
    }
  }

  const PRESETS: { id: Preset; label: string }[] = [
    { id: 'this_month',   label: 'This Month'   },
    { id: 'last_month',   label: 'Last Month'   },
    { id: 'this_quarter', label: 'This Quarter' },
    { id: 'last_quarter', label: 'Last Quarter' },
    { id: 'custom',       label: 'Custom'       },
  ]

  return (
    <div>
      <PageHeader
        title="Staff Attendance Report"
        section="Reports"
        subtitle="Attendance, working hours and salary summary for all staff"
        icon={<Users className="h-5 w-5" />}
        statLayout="inline"
        centeredStats
        stats={[
          { label: 'Staff',        value: totalStaff,            sub: 'in period'    },
          { label: 'Avg Attendance', value: `${avgPct}%`,        sub: 'of working days' },
          { label: 'Total Present', value: totalPresent,         sub: 'days'         },
          { label: 'Total Absent',  value: totalAbsent,          sub: 'days'         },
          { label: 'Salary Earned', value: fmtCurrency(totalEarned || totalBase), sub: 'net payable' },
        ]}
        actions={
          <Button
            onClick={handleDownload}
            disabled={isDownloading || !enriched.length}
            className="border-0 text-white"
            style={{ background: 'linear-gradient(135deg, #00b4a0 0%, #007a99 100%)', boxShadow: '0 2px 8px rgba(0,150,180,0.35)' }}
          >
            <Download className="h-4 w-4" />
            Download Report
          </Button>
        }
      />

      {/* ── Filters ── */}
      <div className="flex items-center gap-2 mb-6 flex-wrap">
        {/* Period preset dropdown */}
        <select
          value={preset}
          onChange={e => setPreset(e.target.value as Preset)}
          className="h-8 rounded border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 focus:outline-none focus:ring-1 focus:ring-teal-400 cursor-pointer"
        >
          {PRESETS.map(p => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>

        {/* Custom date inputs */}
        {preset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
              className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-600 focus:outline-none focus:ring-1 focus:ring-teal-400" />
            <span className="text-xs text-slate-300">→</span>
            <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
              className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-600 focus:outline-none focus:ring-1 focus:ring-teal-400" />
          </div>
        )}

        {/* Divider */}
        <div className="h-5 w-px bg-slate-200 mx-1" />

        {/* Staff type filter */}
        <div className="flex rounded border border-slate-200 overflow-hidden bg-white">
          {(['all', 'trainer', 'staff'] as StaffType[]).map(t => (
            <button
              key={t}
              onClick={() => setStaffType(t)}
              className={`px-3 py-1.5 text-xs font-medium transition-colors border-r border-slate-200 last:border-r-0 ${
                staffType === t
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'
              }`}
            >
              {t === 'all' ? 'All Staff' : t === 'trainer' ? 'Trainers' : 'Non-Trainers'}
            </button>
          ))}
        </div>

        {from && to && (
          <span className="text-xs text-slate-400 ml-1 tabular-nums">
            {from} – {to}
          </span>
        )}
      </div>

      {/* ── Charts ── */}
      {!isLoading && enriched.length > 0 && (
        <div className="grid grid-cols-3 gap-4 mb-6">

          {/* Bar: Present vs Absent */}
          <Card className="col-span-2 border-0 shadow-sm bg-white">
            <CardContent className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Attendance — Present vs Absent</p>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={barData} margin={{ top: 0, right: 4, left: -24, bottom: 0 }} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="2 4" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ border: 'none', borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.08)', fontSize: 12 }}
                    cursor={{ fill: '#f8fafc' }}
                  />
                  <Legend iconSize={8} iconType="circle" wrapperStyle={{ fontSize: 12, paddingTop: 8, color: '#64748b' }} />
                  <Bar dataKey="Present" fill={PRESENT_COLOR} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Absent"  fill={ABSENT_COLOR}  radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Donut: overall split */}
          <Card className="border-0 shadow-sm bg-white">
            <CardContent className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Overall Breakdown</p>
              <ResponsiveContainer width="100%" height={140}>
                <PieChart>
                  <Pie data={donutData} cx="50%" cy="50%" innerRadius={42} outerRadius={64}
                    dataKey="value" paddingAngle={3} strokeWidth={0}>
                    {donutData.map((_, i) => (
                      <Cell key={i} fill={DONUT_COLORS[i]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ border: 'none', borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.08)', fontSize: 12 }} formatter={(v) => `${v} days`} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-col gap-2 mt-2">
                {donutData.map((d, i) => (
                  <div key={d.name} className="flex items-center justify-between text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: DONUT_COLORS[i] }} />
                      <span className="text-slate-500">{d.name}</span>
                    </div>
                    <span className="font-semibold tabular-nums">
                      {d.value}d <span className="text-slate-400 font-normal">({totalDays ? Math.round(d.value / totalDays * 100) : 0}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Bar: Salary earned vs base */}
          {salaryBar.length > 0 && (
            <Card className="col-span-3 border-0 shadow-sm bg-white">
              <CardContent className="p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Salary — Base vs Earned</p>
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={salaryBar} margin={{ top: 0, right: 8, left: 20, bottom: 0 }} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="2 4" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={v => `₹${(v/1000).toFixed(0)}k`} />
                    <Tooltip contentStyle={{ border: 'none', borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.08)', fontSize: 12 }} formatter={(v: number) => fmtCurrency(v)} cursor={{ fill: '#f8fafc' }} />
                    <Legend iconSize={8} iconType="circle" wrapperStyle={{ fontSize: 12, paddingTop: 8, color: '#64748b' }} />
                    <Bar dataKey="Base Salary"   fill={SALARY_BASE}   radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Earned Salary" fill={SALARY_EARNED} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ── Table ── */}
      <Card className="border border-slate-100 shadow-sm overflow-hidden">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">{[1,2,3,4,5].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : !canFetch ? (
            <div className="p-12 text-center text-sm text-slate-400">Select a date range to load the report.</div>
          ) : enriched.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-400">No attendance data for this period.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    {[
                      'Employee', 'Role', 'Days', 'Present', 'Absent',
                      'Hours', 'Attendance', 'Base Salary', 'Earned', 'Deductions', 'Net Payable', 'Status',
                    ].map(h => (
                      <th key={h} className="text-left px-4 py-2.5 text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap bg-slate-50/60">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {enriched.map((row, idx) => {
                    const earned = row.earnedSalary || Math.round((row.present_days / Math.max(row.expected_days, 1)) * row.baseSalary)
                    return (
                      <tr
                        key={row.staff_id}
                        onClick={() => {
                          const now = new Date()
                          const m = now.getMonth() + 1
                          const y = now.getFullYear()
                          const tid = row.trainer_id ? `&trainer_id=${row.trainer_id}` : ''
                          navigate(`/reports/staff-attendance/${row.staff_id}?month=${m}&year=${y}${tid}`)
                        }}
                        className={`border-b border-slate-50 hover:bg-teal-50/40 cursor-pointer transition-colors ${idx % 2 === 0 ? '' : 'bg-slate-50/30'}`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{row.first_name} {row.last_name}</div>
                          <div className="text-xs text-slate-400 mt-0.5">{row.employee_id}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 capitalize">{row.role}</span>
                        </td>
                        <td className="px-4 py-3 text-center text-slate-500 tabular-nums">{row.expected_days}</td>
                        <td className="px-4 py-3 text-center tabular-nums">
                          <span className="inline-flex items-center justify-center w-8 h-6 rounded text-xs font-bold bg-emerald-50 text-emerald-700">{row.present_days}</span>
                        </td>
                        <td className="px-4 py-3 text-center tabular-nums">
                          <span className="inline-flex items-center justify-center w-8 h-6 rounded text-xs font-medium bg-amber-50 text-amber-700">{row.absent_days}</span>
                        </td>
                        <td className="px-4 py-3 text-center text-slate-500 tabular-nums">{fmtHours(row.hours_worked)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1 rounded-full bg-slate-100 overflow-hidden min-w-[40px]">
                              <div className={`h-full rounded-full ${pctBg(row.attendance_pct)}`}
                                style={{ width: `${Math.min(100, row.attendance_pct)}%` }} />
                            </div>
                            <span className={`text-xs font-semibold tabular-nums w-9 text-right ${pctColor(row.attendance_pct)}`}>
                              {row.attendance_pct.toFixed(0)}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-500 tabular-nums text-xs">{row.baseSalary ? fmtCurrency(row.baseSalary) : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-xs font-semibold text-blue-600">{earned ? fmtCurrency(earned) : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-400">{row.deductions ? fmtCurrency(row.deductions) : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-xs font-bold text-slate-800">{row.netSalary ? fmtCurrency(row.netSalary) : (earned ? fmtCurrency(earned) : '—')}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                            row.slipStatus === 'paid'      ? 'bg-emerald-50 text-emerald-700' :
                            row.slipStatus === 'finalized' ? 'bg-blue-50 text-blue-700' :
                            row.slipStatus === 'draft'     ? 'bg-amber-50 text-amber-700' :
                                                             'bg-slate-100 text-slate-400'
                          }`}>
                            {row.slipStatus === '—' ? 'No slip' : row.slipStatus}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-700 text-xs uppercase tracking-wide" colSpan={2}>Totals</td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-600 tabular-nums">{enriched.reduce((s,r) => s + r.expected_days, 0)}</td>
                    <td className="px-4 py-3 text-center font-bold text-emerald-700 tabular-nums">{totalPresent}</td>
                    <td className="px-4 py-3 text-center font-semibold text-amber-600 tabular-nums">{totalAbsent}</td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-600 tabular-nums">{fmtHours(enriched.reduce((s,r) => s + r.hours_worked, 0))}</td>
                    <td className="px-4 py-3 font-bold text-slate-700">{avgPct}% avg</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-600 tabular-nums text-xs">{fmtCurrency(totalBase)}</td>
                    <td className="px-4 py-3 text-right font-bold text-blue-600 tabular-nums text-xs">{fmtCurrency(totalEarned)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-400 tabular-nums text-xs">{fmtCurrency(enriched.reduce((s,r) => s + r.deductions, 0))}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-800 tabular-nums text-xs">{fmtCurrency(enriched.reduce((s,r) => s + r.netSalary, 0))}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
