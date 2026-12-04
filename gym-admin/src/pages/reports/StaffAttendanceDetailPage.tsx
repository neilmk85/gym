import { useState, useMemo } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { staffAttendanceApi } from '@/api/staff-attendance.api'
import { staffApi } from '@/api/staff.api'
import { trainersApi } from '@/api/trainers.api'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Download, ArrowLeft, CalendarCheck2 } from 'lucide-react'
import * as XLSX from 'xlsx'
import { toast } from 'sonner'

// ─── Helpers ─────────────────────────────────────────────────────────────────

const SHIFT_START = '09:00'
const SHIFT_END   = '18:00'

function timeToMins(t?: string): number | null {
  if (!t) return null
  const [h, m] = t.slice(0, 5).split(':').map(Number)
  return h * 60 + m
}

function minsDiff(a: number, b: number) { return a - b }

function fmtMins(mins: number): string {
  const abs = Math.abs(Math.round(mins))
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function fmtHours(h: number): string {
  const hrs = Math.floor(h)
  const mins = Math.round((h - hrs) * 60)
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`
}

function fmtTime(t?: string): string {
  if (!t) return '—'
  return t.slice(0, 5)
}

function getDaysInMonth(month: number, year: number) {
  return new Date(year, month, 0).getDate()
}

function dayName(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', { weekday: 'short' })
}

const STATUS_LABEL: Record<string, string> = {
  present:  'P',
  absent:   'A',
  half_day: 'HD',
  leave:    'L',
  holiday:  'H',
}

const STATUS_STYLE: Record<string, string> = {
  present:  'bg-emerald-50 text-emerald-700',
  absent:   'bg-red-50 text-red-600',
  half_day: 'bg-amber-50 text-amber-700',
  leave:    'bg-blue-50 text-blue-700',
  holiday:  'bg-purple-50 text-purple-700',
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffAttendanceDetailPage() {
  const { staffId } = useParams<{ staffId: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [isDownloading, setIsDownloading] = useState(false)

  const now = new Date()
  const [month, setMonth] = useState(
    searchParams.get('month') ? Number(searchParams.get('month')) : now.getMonth() + 1
  )
  const [year, setYear] = useState(
    searchParams.get('year') ? Number(searchParams.get('year')) : now.getFullYear()
  )

  const id = Number(staffId)
  const trainerId = searchParams.get('trainer_id') ? Number(searchParams.get('trainer_id')) : null
  const isTrainer = trainerId !== null
  const monthStr = `${year}-${String(month).padStart(2, '0')}`

  const staffQ = useQuery({
    queryKey: ['staff', id],
    queryFn: () => staffApi.getById(id),
    enabled: !!id,
  })

  // For trainers: use biometric punches API
  const punchesQ = useQuery({
    queryKey: ['trainer-punches', trainerId, monthStr],
    queryFn: () => trainersApi.getPunches(trainerId!, monthStr),
    enabled: isTrainer,
    staleTime: 30000,
  })

  // For non-trainer staff: use manual attendance records
  const recordsQ = useQuery({
    queryKey: ['staff-attendance-daily', id, month, year],
    queryFn: () => staffAttendanceApi.listByStaff(id, month, year),
    enabled: !isTrainer && !!id,
    staleTime: 30000,
  })

  const slipQ = useQuery({
    queryKey: ['staff-salary-slip', id, month, year],
    queryFn: () => staffAttendanceApi.listSalarySlips(month, year),
    enabled: !!id,
    staleTime: 60000,
  })

  const staff = staffQ.data
  const slip = useMemo(() => {
    const slips = slipQ.data ?? []
    return slips.find((s: { staff_id: number }) => s.staff_id === id) ?? null
  }, [slipQ.data, id])

  const daysInMonth = getDaysInMonth(month, year)
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

  // Normalise punches → unified day entries
  type DayEntry = {
    day: number; dateStr: string; dayName: string; isWeekend: boolean
    checkIn?: string; checkOut?: string; workingHours: number; status: string | null
    punchCount: number; lateBy: number; earlyBy: number
  }

  const days = useMemo((): DayEntry[] => {
    const shiftStart = timeToMins(SHIFT_START)!
    const shiftEnd   = timeToMins(SHIFT_END)!

    return Array.from({ length: daysInMonth }, (_, i) => {
      const day     = i + 1
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      const isWeekend = [0, 6].includes(new Date(year, month - 1, day).getDay())

      if (isTrainer) {
        const punchDay = (punchesQ.data ?? []).find(p => p.date === dateStr)
        if (!punchDay || punchDay.punches.length === 0) {
          return { day, dateStr, dayName: dayName(year, month, day), isWeekend, workingHours: 0, status: null, punchCount: 0, lateBy: 0, earlyBy: 0 }
        }
        const sorted  = [...punchDay.punches].sort((a, b) => a.punched_at.localeCompare(b.punched_at))
        const checkIn  = sorted[0].punched_at.slice(11, 16)   // HH:MM from ISO
        const checkOut = sorted[sorted.length - 1].punched_at.slice(11, 16)
        const inMins   = timeToMins(checkIn)!
        const outMins  = timeToMins(checkOut)!
        const lateBy   = inMins > shiftStart ? minsDiff(inMins, shiftStart) : 0
        const earlyBy  = outMins < shiftEnd  ? minsDiff(shiftEnd, outMins)  : 0
        return {
          day, dateStr, dayName: dayName(year, month, day), isWeekend,
          checkIn, checkOut, workingHours: punchDay.duty_hours ?? 0,
          status: 'present', punchCount: punchDay.punches.length, lateBy, earlyBy,
        }
      } else {
        const rec = (recordsQ.data ?? []).find(r => r.date === dateStr)
        if (!rec) return { day, dateStr, dayName: dayName(year, month, day), isWeekend, workingHours: 0, status: null, punchCount: 0, lateBy: 0, earlyBy: 0 }
        const inMins  = timeToMins(rec.check_in)
        const outMins = timeToMins(rec.check_out)
        const lateBy  = inMins  != null && inMins  > shiftStart && rec.status === 'present' ? minsDiff(inMins, shiftStart)  : 0
        const earlyBy = outMins != null && outMins < shiftEnd   && rec.status === 'present' ? minsDiff(shiftEnd, outMins)   : 0
        return {
          day, dateStr, dayName: dayName(year, month, day), isWeekend,
          checkIn: rec.check_in ? rec.check_in.slice(0, 5) : undefined,
          checkOut: rec.check_out ? rec.check_out.slice(0, 5) : undefined,
          workingHours: rec.working_hours, status: rec.status,
          punchCount: 0, lateBy, earlyBy,
        }
      }
    })
  }, [daysInMonth, year, month, isTrainer, punchesQ.data, recordsQ.data])

  const hasData = isTrainer ? (punchesQ.data ?? []).length > 0 : (recordsQ.data ?? []).length > 0

  // ── Aggregates ──
  const presentDays   = days.filter(d => d.status === 'present').length
  const absentDays    = days.filter(d => d.status === 'absent').length
  const halfDays      = days.filter(d => d.status === 'half_day').length
  const leaveDays     = days.filter(d => d.status === 'leave').length
  const weeklyOff     = days.filter(d => d.isWeekend && !d.status).length
  const totalHours    = days.reduce((s, d) => s + d.workingHours, 0)
  const totalLateMins  = days.reduce((s, d) => s + d.lateBy, 0)
  const totalEarlyMins = days.reduce((s, d) => s + d.earlyBy, 0)
  const lateDays      = days.filter(d => d.lateBy > 0).length
  const earlyDays     = days.filter(d => d.earlyBy > 0).length

  // ── Month picker options ──
  const monthOptions = Array.from({ length: 12 }, (_, i) => ({
    value: i + 1,
    label: new Date(year, i, 1).toLocaleString('en-IN', { month: 'long' }),
  }))
  const yearOptions = Array.from({ length: 3 }, (_, i) => now.getFullYear() - i)

  // ── Excel download ──
  const handleDownload = async () => {
    if (!staff) return
    setIsDownloading(true)
    try {
      const wb = XLSX.utils.book_new()

      // ── Sheet 1: Daily detail ──
      const header = [
        'Day', 'Date', 'Weekday', 'Status', 'In Time', 'Out Time',
        'Duration', 'Late By', 'Early By', 'OT', 'Notes',
      ]
      const rows = days.map(d => {
        const stdHours = 9
        const ot = d.workingHours > stdHours ? fmtHours(d.workingHours - stdHours) : '—'
        const statusLabel = d.isWeekend && !d.status ? 'WO' : (d.status ? STATUS_LABEL[d.status] ?? d.status : '—')
        return [
          d.day,
          d.dateStr,
          d.dayName,
          statusLabel,
          d.checkIn ?? '—',
          d.checkOut ?? '—',
          d.workingHours ? fmtHours(d.workingHours) : '—',
          d.lateBy > 0  ? fmtMins(d.lateBy)  : '—',
          d.earlyBy > 0 ? fmtMins(d.earlyBy) : '—',
          ot,
          isTrainer ? `${d.punchCount} scans` : '',
        ]
      })
      const ws1 = XLSX.utils.aoa_to_sheet([header, ...rows])
      ws1['!cols'] = [6, 12, 8, 8, 10, 10, 10, 10, 10, 10, 20].map(w => ({ wch: w }))
      XLSX.utils.book_append_sheet(wb, ws1, 'Daily Attendance')

      // ── Sheet 2: Summary ──
      const summaryData = [
        ['Monthly Attendance Summary', ''],
        ['', ''],
        ['Employee',         `${staff.first_name} ${staff.last_name}`],
        ['Employee ID',      staff.employee_id],
        ['Department',       staff.department ?? '—'],
        ['Designation',      staff.designation ?? '—'],
        ['Month',            monthLabel],
        ['', ''],
        ['Working Days',     daysInMonth - weeklyOff],
        ['Present Days',     presentDays],
        ['Absent Days',      absentDays],
        ['Half Days',        halfDays],
        ['Leave Days',       leaveDays],
        ['Weekly Off',       weeklyOff],
        ['Total Hours',      fmtHours(totalHours)],
        ['Late By (Total)',  fmtMins(totalLateMins)],
        ['Late By (Days)',   lateDays],
        ['Early By (Total)', fmtMins(totalEarlyMins)],
        ['Early Going Days', earlyDays],
        ['', ''],
        ['Base Salary',      slip ? `₹${(slip as { base_salary: number }).base_salary}` : '—'],
        ['Earned Salary',    slip ? `₹${(slip as { earned_salary: number }).earned_salary}` : '—'],
        ['Deductions',       slip ? `₹${(slip as { deductions: number }).deductions}` : '—'],
        ['Net Payable',      slip ? `₹${(slip as { net_salary: number }).net_salary}` : '—'],
        ['Slip Status',      slip ? (slip as { status: string }).status : '—'],
      ]
      const ws2 = XLSX.utils.aoa_to_sheet(summaryData)
      ws2['!cols'] = [22, 20].map(w => ({ wch: w }))
      XLSX.utils.book_append_sheet(wb, ws2, 'Summary')

      XLSX.writeFile(wb, `attendance-${staff.employee_id}-${year}-${String(month).padStart(2,'0')}.xlsx`)
      toast.success('Report downloaded')
    } catch {
      toast.error('Download failed')
    } finally {
      setIsDownloading(false)
    }
  }

  const isLoading = staffQ.isLoading || (isTrainer ? punchesQ.isLoading : recordsQ.isLoading)

  return (
    <div>
      <PageHeader
        title={staff ? `${staff.first_name} ${staff.last_name}` : 'Staff Attendance'}
        section="Reports / Staff Attendance"
        subtitle={staff ? `${staff.employee_id} · ${staff.designation ?? staff.role} · ${staff.department ?? ''}` : 'Loading…'}
        icon={<CalendarCheck2 className="h-5 w-5" />}
        statLayout="inline"
        centeredStats
        stats={[
          { label: 'Present',    value: presentDays,         sub: 'days'     },
          { label: 'Absent',     value: absentDays,          sub: 'days'     },
          { label: 'Half Day',   value: halfDays,            sub: 'days'     },
          { label: 'Total Hrs',  value: fmtHours(totalHours), sub: 'worked'  },
          { label: 'Late Days',  value: lateDays,            sub: 'days'     },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate(-1)} className="gap-1.5">
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Button>
            <Button
              onClick={handleDownload}
              disabled={isDownloading || !staff}
              className="border-0 text-white gap-1.5"
              style={{ background: 'linear-gradient(135deg, #00b4a0 0%, #007a99 100%)', boxShadow: '0 2px 8px rgba(0,150,180,0.35)' }}
            >
              <Download className="h-4 w-4" />
              Download Report
            </Button>
          </div>
        }
      />

      {/* ── Month/Year picker ── */}
      <div className="flex items-center gap-2 mb-6">
        <select
          value={month}
          onChange={e => setMonth(Number(e.target.value))}
          className="h-8 rounded border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 focus:outline-none focus:ring-1 focus:ring-teal-400"
        >
          {monthOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select
          value={year}
          onChange={e => setYear(Number(e.target.value))}
          className="h-8 rounded border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 focus:outline-none focus:ring-1 focus:ring-teal-400"
        >
          {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <span className="text-xs text-slate-400 ml-1">Shift: {SHIFT_START} – {SHIFT_END}</span>
      </div>

      {/* ── Summary strip ── */}
      {!isLoading && (
        <div className="grid grid-cols-5 gap-3 mb-6">
          {[
            { label: 'Present',      value: presentDays,            color: 'text-emerald-700', bg: 'bg-emerald-50',  sub: `${daysInMonth - weeklyOff} working days` },
            { label: 'Absent',       value: absentDays,             color: 'text-red-600',     bg: 'bg-red-50',      sub: `${halfDays} half days` },
            { label: 'Leave / Hols', value: `${leaveDays}`,         color: 'text-blue-700',    bg: 'bg-blue-50',     sub: `${weeklyOff} weekly off` },
            { label: 'Total Hours',  value: fmtHours(totalHours),   color: 'text-slate-800',   bg: 'bg-slate-50',    sub: `Avg ${presentDays ? fmtHours(totalHours / presentDays) : '—'}/day` },
            { label: 'Late By',      value: fmtMins(totalLateMins), color: 'text-amber-700',   bg: 'bg-amber-50',    sub: `${lateDays} late days` },
          ].map(s => (
            <Card key={s.label} className={`border-0 shadow-sm ${s.bg}`}>
              <CardContent className="p-4">
                <div className={`text-2xl font-bold tabular-nums ${s.color}`}>{s.value}</div>
                <div className="text-xs font-semibold text-slate-600 mt-0.5">{s.label}</div>
                <div className="text-xs text-slate-400 mt-0.5">{s.sub}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ── No data notice ── */}
      {!isLoading && !hasData && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-amber-50 border border-amber-100 text-sm text-amber-700">
          No attendance records found for {monthLabel}.
        </div>
      )}

      {/* ── Daily table ── */}
      <Card className="border border-slate-100 shadow-sm overflow-hidden">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-2">{[...Array(10)].map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    {['Day', 'Date', 'Status', 'In Time', 'Out Time', 'Duration', 'Late By', 'Early By', 'OT', 'Notes'].map(h => (
                      <th key={h} className="text-left px-3 py-2.5 text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap bg-slate-50/60">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {days.map(({ day, dateStr, dayName: dn, checkIn, checkOut, workingHours, status, isWeekend, lateBy, earlyBy, punchCount }) => {
                    const isToday = dateStr === new Date().toISOString().slice(0, 10)
                    const isFuture = new Date(dateStr) > new Date()
                    const stdHours = 9
                    const ot = workingHours > stdHours ? workingHours - stdHours : 0

                    return (
                      <tr
                        key={day}
                        className={`border-b border-slate-50 transition-colors ${
                          isToday        ? 'bg-teal-50/60' :
                          isWeekend      ? 'bg-slate-50/40' :
                          isFuture       ? 'opacity-40' :
                          day % 2 === 0  ? 'bg-white' : 'bg-slate-50/20'
                        }`}
                      >
                        <td className="px-3 py-2.5 font-medium text-slate-700 tabular-nums w-10">{day}</td>
                        <td className="px-3 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                          <span className="font-medium">{dn}</span>
                          <span className="text-slate-300 mx-1">·</span>
                          <span className="text-xs">{dateStr.slice(5)}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          {isWeekend && !status ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-500">WO</span>
                          ) : isFuture && !status ? (
                            <span className="text-slate-300 text-xs">—</span>
                          ) : status ? (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${STATUS_STYLE[status] ?? 'bg-slate-100 text-slate-500'}`}>
                              {STATUS_LABEL[status] ?? status}
                            </span>
                          ) : (
                            <span className="text-slate-300 text-xs">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600">{fmtTime(checkIn)}</td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600">{fmtTime(checkOut)}</td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600">
                          {workingHours ? fmtHours(workingHours) : '—'}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums">
                          {lateBy > 0
                            ? <span className="text-amber-600 font-medium text-xs">{fmtMins(lateBy)}</span>
                            : <span className="text-slate-300 text-xs">—</span>
                          }
                        </td>
                        <td className="px-3 py-2.5 tabular-nums">
                          {earlyBy > 0
                            ? <span className="text-orange-500 font-medium text-xs">{fmtMins(earlyBy)}</span>
                            : <span className="text-slate-300 text-xs">—</span>
                          }
                        </td>
                        <td className="px-3 py-2.5 tabular-nums">
                          {ot > 0
                            ? <span className="text-blue-600 font-medium text-xs">{fmtHours(ot)}</span>
                            : <span className="text-slate-300 text-xs">—</span>
                          }
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-400 max-w-[160px] truncate">
                          {isTrainer && punchCount > 0 ? `${punchCount} scans` : ''}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold text-slate-700 text-xs uppercase tracking-wide" colSpan={3}>Totals</td>
                    <td colSpan={2} />
                    <td className="px-3 py-2.5 font-bold text-slate-800 tabular-nums text-xs">{fmtHours(totalHours)}</td>
                    <td className="px-3 py-2.5 font-semibold text-amber-600 tabular-nums text-xs">{fmtMins(totalLateMins)}</td>
                    <td className="px-3 py-2.5 font-semibold text-orange-500 tabular-nums text-xs">{fmtMins(totalEarlyMins)}</td>
                    <td className="px-3 py-2.5 font-semibold text-blue-600 tabular-nums text-xs">
                      {fmtHours(days.reduce((s, d) => {
                        const h = d.workingHours ?? 0
                        return s + (h > 9 ? h - 9 : 0)
                      }, 0))}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Salary summary ── */}
      {slip && (
        <Card className="border border-slate-100 shadow-sm mt-4">
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Salary Summary — {monthLabel}</p>
            <div className="grid grid-cols-5 gap-4">
              {[
                { label: 'Base Salary',   value: `₹${(slip as { base_salary: number }).base_salary?.toLocaleString('en-IN')}`,   color: 'text-slate-700' },
                { label: 'Earned Salary', value: `₹${(slip as { earned_salary: number }).earned_salary?.toLocaleString('en-IN')}`, color: 'text-blue-700'  },
                { label: 'Deductions',    value: `₹${(slip as { deductions: number }).deductions?.toLocaleString('en-IN')}`,       color: 'text-orange-600' },
                { label: 'Bonus',         value: `₹${(slip as { bonus: number }).bonus?.toLocaleString('en-IN')}`,                 color: 'text-emerald-700' },
                { label: 'Net Payable',   value: `₹${(slip as { net_salary: number }).net_salary?.toLocaleString('en-IN')}`,       color: 'text-slate-900 font-bold' },
              ].map(s => (
                <div key={s.label}>
                  <div className={`text-lg font-semibold tabular-nums ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>
            <div className="mt-3">
              <span className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-medium ${
                (slip as { status: string }).status === 'paid'      ? 'bg-emerald-50 text-emerald-700' :
                (slip as { status: string }).status === 'finalized' ? 'bg-blue-50 text-blue-700' :
                                                                       'bg-amber-50 text-amber-700'
              }`}>
                Slip: {(slip as { status: string }).status}
              </span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
