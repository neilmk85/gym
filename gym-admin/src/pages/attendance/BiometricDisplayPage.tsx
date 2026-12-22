import { useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/api/client'
import { CheckCircle2, LogOut, AlertTriangle, Clock } from 'lucide-react'

interface ScanEntry {
  device_user_id: string
  name: string
  scanned_at: string
  subject_type?: string  // "member" | "trainer" | "staff"
  subject_id?: number
  role?: string
  membership_status?: string
  plan_name?: string
  membership_end?: string
  action?: string
}

function formatDate(d: string | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatTime(d: string) {
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}

function initials(name: string) {
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
}

function StatusBadge({ status }: { status: string | undefined }) {
  if (!status || status === 'active') return null
  const cfg: Record<string, { label: string; className: string }> = {
    expired:   { label: 'EXPIRED',   className: 'bg-red-500 text-white' },
    paused:    { label: 'PAUSED',    className: 'bg-amber-400 text-white' },
    cancelled: { label: 'CANCELLED', className: 'bg-gray-500 text-white' },
  }
  const c = cfg[status] ?? { label: status.toUpperCase(), className: 'bg-gray-400 text-white' }
  return (
    <span className={`px-3 py-1 rounded-full text-xs font-bold tracking-wider ${c.className}`}>{c.label}</span>
  )
}

export default function BiometricDisplayPage() {
  const [scan, setScan] = useState<ScanEntry | null>(null)
  const [visible, setVisible] = useState(false)
  const [time, setTime] = useState(new Date())
  const lastIdRef = useRef<string | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Clock
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // Poll last-scan every 2 s
  useEffect(() => {
    let alive = true
    const poll = async () => {
      try {
        const data = await apiFetch<ScanEntry | null>('/biometric/last-scan')
        if (!alive || !data) return
        const key = `${data.device_user_id}:${data.scanned_at}`
        if (key !== lastIdRef.current) {
          // New scan — reset and show card
          lastIdRef.current = key
          setScan(data)
          setVisible(true)
          if (hideTimer.current) clearTimeout(hideTimer.current)
          hideTimer.current = setTimeout(() => setVisible(false), 8000)
        } else {
          // Same scan — update data in case enrichment just arrived from backend
          setScan(prev => prev ? { ...prev, ...data } : data)
        }
      } catch { /* network hiccup – ignore */ }
    }
    poll()
    const id = setInterval(poll, 2000)
    return () => { alive = false; clearInterval(id) }
  }, [])

  const isStaff = scan?.subject_type === 'trainer' || scan?.subject_type === 'staff'
  const isExpired = !isStaff && scan?.membership_status && scan.membership_status !== 'active'
  const isCheckOut = scan?.action === 'check_out'

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#003d4d] via-[#005566] to-[#007a99] flex flex-col items-center justify-center relative overflow-hidden select-none">

      {/* Background pattern */}
      <div className="absolute inset-0 opacity-5" style={{
        backgroundImage: 'radial-gradient(circle at 20% 50%, white 1px, transparent 1px), radial-gradient(circle at 80% 20%, white 1px, transparent 1px)',
        backgroundSize: '60px 60px',
      }} />

      {/* Gym branding */}
      <div className="absolute top-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
        <div className="text-white/90 text-3xl font-black tracking-widest">STAY<span className="text-[#00d4ff]">FIT</span></div>
        <div className="text-white/50 text-xs tracking-widest uppercase">Health Club</div>
      </div>

      {/* Clock */}
      <div className="absolute top-8 right-10 text-right">
        <div className="text-white text-4xl font-bold tabular-nums">
          {time.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
        </div>
        <div className="text-white/50 text-sm mt-0.5">
          {time.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
        </div>
      </div>

      {/* Idle state */}
      {!visible && (
        <div className="flex flex-col items-center gap-6 text-center transition-all duration-700 opacity-100">
          <div className="w-32 h-32 rounded-full border-4 border-white/20 flex items-center justify-center">
            <div className="text-6xl">👋</div>
          </div>
          <div>
            <p className="text-white text-3xl font-bold">Welcome!</p>
            <p className="text-white/60 mt-2 text-lg">Please scan your fingerprint to check in</p>
          </div>
        </div>
      )}

      {/* Scan card */}
      {visible && scan && (
        <div
          className={`relative z-10 w-full max-w-lg mx-4 rounded-3xl shadow-2xl overflow-hidden transition-all duration-500 ${
            visible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 translate-y-8'
          } ${isExpired ? 'bg-gradient-to-br from-red-900 to-red-700' : 'bg-gradient-to-br from-white to-gray-50'}`}
        >
          {/* Top colour bar */}
          <div className={`h-2 w-full ${isExpired ? 'bg-red-400' : isCheckOut ? 'bg-purple-500' : 'bg-[#00B4D8]'}`} />

          <div className="p-8">
            {/* Avatar + Name */}
            <div className="flex items-center gap-6 mb-6">
              <div className={`w-24 h-24 rounded-full flex items-center justify-center text-3xl font-black flex-shrink-0 shadow-lg ${
                isExpired ? 'bg-red-500 text-white' : !scan.member_id ? 'bg-gray-400 text-white' : 'bg-[#007a99] text-white'
              }`}>
                {scan.name ? initials(scan.name) : '?'}
              </div>
              <div className="min-w-0">
                <div className={`text-3xl font-black truncate ${isExpired ? 'text-white' : 'text-gray-900'}`}>
                  {scan.name || <span className="text-gray-400 italic text-2xl">Unregistered Member</span>}
                </div>
                {scan.subject_id ? (
                  <div className={`text-sm mt-1 ${isExpired ? 'text-red-200' : 'text-gray-400'}`}>
                    {isStaff ? (scan.role ? scan.role.charAt(0).toUpperCase() + scan.role.slice(1) : 'Staff') : `Member ID: ${scan.subject_id}`}
                  </div>
                ) : (
                  <div className="text-sm mt-1 text-gray-400">Device ID: {scan.device_user_id} · Not linked in system</div>
                )}
                <div className="mt-2">
                  <StatusBadge status={scan.membership_status} />
                </div>
              </div>
            </div>

            {/* Membership details */}
            <div className={`rounded-2xl p-4 mb-6 ${isExpired ? 'bg-red-800/40' : 'bg-gray-100'}`}>
              <div className="grid grid-cols-2 gap-4">
                {scan.plan_name && (
                  <div>
                    <p className={`text-xs font-medium uppercase tracking-wider mb-1 ${isExpired ? 'text-red-300' : 'text-gray-400'}`}>Membership Plan</p>
                    <p className={`font-bold ${isExpired ? 'text-white' : 'text-gray-800'}`}>{scan.plan_name}</p>
                  </div>
                )}
                {scan.membership_end && (
                  <div>
                    <p className={`text-xs font-medium uppercase tracking-wider mb-1 ${isExpired ? 'text-red-300' : 'text-gray-400'}`}>
                      {isExpired ? 'Expired On' : 'Valid Until'}
                    </p>
                    <p className={`font-bold ${isExpired ? 'text-red-200' : 'text-gray-800'}`}>
                      {formatDate(scan.membership_end)}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Action banner */}
            <div className={`flex items-center gap-3 rounded-2xl px-5 py-4 ${
              isExpired
                ? 'bg-red-500/30 text-red-100'
                : isCheckOut
                  ? 'bg-purple-100 text-purple-800'
                  : 'bg-[#e0f7fc] text-[#005566]'
            }`}>
              {isExpired ? (
                <AlertTriangle className="h-6 w-6 flex-shrink-0" />
              ) : isCheckOut ? (
                <LogOut className="h-6 w-6 flex-shrink-0" />
              ) : (
                <CheckCircle2 className="h-6 w-6 flex-shrink-0" />
              )}
              <div>
                <p className="font-bold text-lg">
                  {isExpired ? 'Membership Expired' : isCheckOut ? 'Checked Out' : 'Checked In'}
                </p>
                <p className="text-sm opacity-80 flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatTime(scan.scanned_at)}
                </p>
              </div>
            </div>
          </div>

          {/* Auto-hide progress bar */}
          <div className="h-1 bg-black/10">
            <div
              className={`h-full ${isExpired ? 'bg-red-300' : 'bg-[#00B4D8]'} transition-all`}
              style={{ animation: 'shrink 8s linear forwards' }}
            />
          </div>
        </div>
      )}

      <style>{`
        @keyframes shrink { from { width: 100% } to { width: 0% } }
      `}</style>
    </div>
  )
}
