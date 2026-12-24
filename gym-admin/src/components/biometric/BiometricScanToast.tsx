import { useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/api/client'
import { CheckCircle2, LogOut, AlertTriangle, X, Clock } from 'lucide-react'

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
  return name.trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2) || '?'
}

// ── Audio unlock ──────────────────────────────────────────────────────────────
// Browsers block AudioContext until a user gesture. We create one shared context
// on first use, resume it on any interaction, and queue a pending beep so it
// fires the moment the user first touches the page (even after a refresh).

let _audioCtx: AudioContext | null = null
let _pendingBeep: (() => void) | null = null

function getCtx(): AudioContext | null {
  if (_audioCtx) return _audioCtx
  try {
    _audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)()
  } catch { return null }
  return _audioCtx
}

// Always resume before playing — no-op if running, wakes if auto-suspended by Chrome.
// If resume() rejects (no user gesture yet), queue for next interaction.
function scheduleBeep(fn: () => void) {
  const ctx = getCtx()
  if (!ctx) { _pendingBeep = fn; return }
  ctx.resume().then(() => { _pendingBeep = null; fn() }).catch(() => { _pendingBeep = fn })
}

function unlockAndFlush() {
  const ctx = getCtx()
  if (!ctx) return
  ctx.resume().then(() => {
    if (_pendingBeep) { const fn = _pendingBeep; _pendingBeep = null; fn() }
  }).catch(() => {})
}

if (typeof window !== 'undefined') {
  ['click', 'touchstart', 'keydown', 'pointerdown'].forEach(e =>
    window.addEventListener(e, unlockAndFlush, { passive: true })
  )
}

function makeBeep(freq: number, start: number, dur: number, type: OscillatorType, vol: number, ctx: AudioContext) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.connect(gain); gain.connect(ctx.destination)
  osc.type = type
  osc.frequency.setValueAtTime(freq, ctx.currentTime + start)
  gain.gain.setValueAtTime(vol, ctx.currentTime + start)
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur)
  osc.start(ctx.currentTime + start)
  osc.stop(ctx.currentTime + start + dur + 0.05)
}

// Delay so the visual card renders before the sound plays
function playAfterVisual(fn: () => void) {
  setTimeout(() => scheduleBeep(fn), 350)
}

function playAlertBeep() {
  // Three descending beeps, fired 3 times via setTimeout — expired/danger
  playAfterVisual(() => {
    function playPass() {
      const ctx = getCtx(); if (!ctx) return
      makeBeep(880, 0.00, 0.18, 'square', 0.5, ctx)
      makeBeep(660, 0.22, 0.18, 'square', 0.5, ctx)
      makeBeep(440, 0.44, 0.22, 'square', 0.5, ctx)
    }
    playPass()
    setTimeout(playPass, 900)
    setTimeout(playPass, 1800)
  })
}

function playUnregisteredBeep() {
  // Single oscillator running 2.5s with automated frequency switching — most reliable
  playAfterVisual(() => {
    const ctx = getCtx(); if (!ctx) return
    const duration = 2.5
    const cycleTime = 0.28   // alternates every 0.28s → ~9 switches over 2.5s
    const cycles = Math.ceil(duration / cycleTime)
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.type = 'sawtooth'

    // Automate frequency to alternate between 1200 Hz and 750 Hz
    for (let i = 0; i < cycles; i++) {
      osc.frequency.setValueAtTime(i % 2 === 0 ? 1200 : 750, now + i * cycleTime)
    }

    // Volume: quick fade-in, sustain, quick fade-out
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(0.6, now + 0.04)
    gain.gain.setValueAtTime(0.6, now + duration - 0.08)
    gain.gain.linearRampToValueAtTime(0, now + duration)

    osc.start(now)
    osc.stop(now + duration)
  })
}

// The only member scan that makes a sound: one whose membership has run out.
const isExpiredMember = (s: ScanEntry) => s.subject_type === 'member' && s.membership_status === 'expired'

export function BiometricScanToast() {
  const [scan, setScan] = useState<ScanEntry | null>(null)
  const [visible, setVisible] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [alertPulse, setAlertPulse] = useState(false)
  const lastKeyRef = useRef<string | null>(null)
  const hasAnswerRef = useRef(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const dismiss = () => {
    setExiting(true)
    setAlertPulse(false)
    setTimeout(() => { setVisible(false); setExiting(false) }, 350)
  }

  useEffect(() => {
    let alive = true
    const poll = async () => {
      try {
        const data = await apiFetch<ScanEntry | null>('/biometric/last-scan')
        if (!alive) return
        // The first answer holds whatever scan came before this page was opened.
        const fromBeforeOpening = !hasAnswerRef.current
        hasAnswerRef.current = true
        if (!data) return
        const key = `${data.device_user_id}:${data.scanned_at}`
        if (key !== lastKeyRef.current) {
          lastKeyRef.current = key
          setExiting(false)
          setScan(data)
          setVisible(true)
          setAlertPulse(false)
          if (hideTimer.current) clearTimeout(hideTimer.current)
          hideTimer.current = setTimeout(dismiss, 7000)

          // Sound only for an expired member or a number linked to nobody, and
          // not again for an old scan each time a page is opened.
          if (fromBeforeOpening) return
          if (isExpiredMember(data)) {
            playAlertBeep()
            setAlertPulse(true)
          } else if (!data.subject_id) {
            playUnregisteredBeep()
          }
        } else {
          setScan(prev => {
            if (!prev) return data
            const merged = { ...prev, ...data }
            // If enriched data comes in and shows expired, trigger alert
            const wasUnknown = !prev.membership_status
            if (wasUnknown && isExpiredMember(merged)) {
              playAlertBeep()
              setAlertPulse(true)
            }
            return merged
          })
        }
      } catch { /* ignore */ }
    }
    poll()
    const id = setInterval(poll, 2000)
    return () => { alive = false; clearInterval(id); if (hideTimer.current) clearTimeout(hideTimer.current) }
  }, [])

  if (!visible || !scan) return null

  const isStaff = scan.subject_type === 'trainer' || scan.subject_type === 'staff'
  const isExpired = !isStaff && scan.membership_status && scan.membership_status !== 'active'
  const isCheckOut = scan.action === 'check_out'

  const accent = isExpired ? 'bg-red-500' : isCheckOut ? 'bg-purple-500' : 'bg-[#007a99]'
  const avatarBg = isExpired ? 'bg-red-100 text-red-700' : 'bg-[#e0f7fc] text-[#007a99]'

  const glowColor = isExpired
    ? 'rgba(239,68,68,0.4)'
    : isCheckOut
    ? 'rgba(168,85,247,0.25)'
    : 'rgba(0,122,153,0.25)'

  return (
    <div
      className={`fixed top-4 right-4 z-[9999] w-80 overflow-hidden transition-all duration-350 ease-out ${
        exiting ? 'opacity-0 translate-x-8 scale-95' : 'opacity-100 translate-x-0 scale-100'
      }`}
      style={{
        animation: exiting
          ? undefined
          : alertPulse
          ? 'slideIn 0.4s cubic-bezier(0.16,1,0.3,1), shake 0.5s ease-in-out 0.4s'
          : 'slideIn 0.4s cubic-bezier(0.16,1,0.3,1)',
        borderRadius: '16px',
        background: isExpired
          ? 'rgba(255,235,235,0.55)'
          : 'rgba(255,255,255,0.18)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        border: alertPulse
          ? '2px solid rgba(239,68,68,0.9)'
          : isExpired
          ? '1.5px solid rgba(239,68,68,0.5)'
          : '1px solid rgba(255,255,255,0.35)',
        boxShadow: isExpired
          ? `0 8px 32px rgba(239,68,68,0.25), 0 2px 8px rgba(239,68,68,0.15), inset 0 1px 0 rgba(255,255,255,0.5), 0 0 32px ${glowColor}`
          : `0 8px 32px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.1), inset 0 1px 0 rgba(255,255,255,0.5), 0 0 0 1px rgba(255,255,255,0.15), 0 0 24px ${glowColor}`,
      }}
    >
      {/* expired alert banner */}
      {isExpired && (
        <div style={{
          background: 'linear-gradient(90deg, #dc2626, #ef4444)',
          padding: '4px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          animation: alertPulse ? 'flashBanner 0.6s ease-in-out 3' : undefined,
        }}>
          <AlertTriangle style={{ width: 12, height: 12, color: '#fff', flexShrink: 0 }} />
          <span style={{ color: '#fff', fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Membership Expired — Do Not Allow Entry
          </span>
        </div>
      )}

      {/* top glow accent bar */}
      <div style={{
        height: '2px',
        background: isExpired
          ? 'linear-gradient(90deg, transparent, #ef4444, transparent)'
          : isCheckOut
          ? 'linear-gradient(90deg, transparent, #a855f7, transparent)'
          : 'linear-gradient(90deg, transparent, #007a99, #00b4d8, transparent)',
      }} />

      {/* inner glass shine */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(135deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.05) 50%, rgba(255,255,255,0) 100%)',
        pointerEvents: 'none',
        borderRadius: '16px',
      }} />

      <div className="p-4" style={{ position: 'relative' }}>
        <div className="flex items-start gap-3">
          {/* Avatar with glass ring */}
          <div style={{
            width: 42, height: 42, borderRadius: '50%', flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, fontWeight: 700,
            background: isExpired
              ? 'rgba(239,68,68,0.2)'
              : isCheckOut
              ? 'rgba(168,85,247,0.2)'
              : 'rgba(0,122,153,0.2)',
            color: isExpired ? '#ef4444' : isCheckOut ? '#a855f7' : '#007a99',
            border: `1.5px solid ${isExpired ? 'rgba(239,68,68,0.4)' : isCheckOut ? 'rgba(168,85,247,0.4)' : 'rgba(0,122,153,0.4)'}`,
            backdropFilter: 'blur(8px)',
            boxShadow: `0 2px 8px ${glowColor}`,
          }}>
            {initials(scan.name)}
          </div>

          {/* Body */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-0.5">
              {isExpired ? (
                <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" style={{ color: '#ef4444' }} />
              ) : isCheckOut ? (
                <LogOut className="h-3.5 w-3.5 flex-shrink-0" style={{ color: '#a855f7' }} />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" style={{ color: '#007a99' }} />
              )}
              <span className="text-xs font-semibold uppercase tracking-wide" style={{
                color: isExpired ? '#ef4444' : isCheckOut ? '#a855f7' : '#007a99',
                textShadow: `0 0 12px ${glowColor}`,
              }}>
                {isExpired ? 'Expired Scan' : isCheckOut ? 'Checked Out' : 'Checked In'}
              </span>
              <span className="ml-auto flex items-center gap-1" style={{ fontSize: 10, color: 'rgba(80,80,100,0.8)' }}>
                <Clock className="h-2.5 w-2.5" />{formatTime(scan.scanned_at)}
              </span>
            </div>

            <p className="truncate" style={{ fontWeight: 700, fontSize: 14, color: 'rgba(10,10,30,0.9)', letterSpacing: '-0.01em' }}>
              {scan.name || <span style={{ fontStyle: 'italic', color: 'rgba(80,80,100,0.6)' }}>Unregistered Member</span>}
            </p>

            {scan.subject_id ? (
              <p style={{ fontSize: 11, color: 'rgba(80,80,100,0.65)', marginTop: 2 }}>
                {isStaff ? (scan.role ? scan.role.charAt(0).toUpperCase() + scan.role.slice(1) : 'Staff') : `Member ID: ${scan.subject_id}`}
              </p>
            ) : (
              <p style={{ fontSize: 11, color: '#d97706', marginTop: 2 }}>Not linked in system</p>
            )}

            {(scan.plan_name || scan.membership_end) && (
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                {scan.plan_name && (
                  <span style={{
                    fontSize: 11, padding: '2px 8px', borderRadius: 20,
                    background: 'rgba(0,0,0,0.07)',
                    border: '1px solid rgba(0,0,0,0.08)',
                    color: 'rgba(30,30,60,0.75)',
                    backdropFilter: 'blur(4px)',
                  }}>{scan.plan_name}</span>
                )}
                {scan.membership_end && (
                  <span style={{
                    fontSize: 11, padding: '2px 8px', borderRadius: 20,
                    background: isExpired ? 'rgba(239,68,68,0.12)' : 'rgba(34,197,94,0.12)',
                    border: `1px solid ${isExpired ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.3)'}`,
                    color: isExpired ? '#dc2626' : '#16a34a',
                  }}>
                    {isExpired ? 'Expired' : 'Valid'} till {formatDate(scan.membership_end)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Dismiss */}
          <button onClick={dismiss} style={{
            flexShrink: 0, marginTop: -2, padding: 4, borderRadius: 6,
            background: 'rgba(0,0,0,0.06)', border: '1px solid rgba(0,0,0,0.06)',
            color: 'rgba(80,80,100,0.5)', cursor: 'pointer', display: 'flex',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.12)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.06)')}
          >
            <X style={{ width: 14, height: 14 }} />
          </button>
        </div>
      </div>

      {/* progress bar */}
      <div style={{ height: 2, background: 'rgba(0,0,0,0.06)', position: 'relative' }}>
        <div style={{
          height: '100%',
          background: isExpired
            ? 'linear-gradient(90deg, #ef4444, #f87171)'
            : isCheckOut
            ? 'linear-gradient(90deg, #a855f7, #c084fc)'
            : 'linear-gradient(90deg, #007a99, #00b4d8)',
          animation: 'shrinkBar 7s linear forwards',
          boxShadow: `0 0 6px ${glowColor}`,
        }} />
      </div>

      <style>{`
        @keyframes slideIn {
          from { opacity:0; transform:translateX(2rem) scale(0.95); filter:blur(4px) }
          to   { opacity:1; transform:translateX(0) scale(1); filter:blur(0) }
        }
        @keyframes shake {
          0%,100% { transform: translateX(0) }
          15%     { transform: translateX(-6px) }
          30%     { transform: translateX(6px) }
          45%     { transform: translateX(-5px) }
          60%     { transform: translateX(5px) }
          75%     { transform: translateX(-3px) }
          90%     { transform: translateX(3px) }
        }
        @keyframes flashBanner {
          0%,100% { opacity:1 }
          50%     { opacity:0.4 }
        }
        @keyframes shrinkBar { from { width:100% } to { width:0% } }
      `}</style>
    </div>
  )
}
