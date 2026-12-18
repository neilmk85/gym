import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'

type CheckInStatus = 'idle' | 'scanning' | 'processing' | 'success' | 'expired' | 'not_found' | 'error'

interface KioskResult {
  member_name: string
  member_code: string
  profile_photo_url?: string
  status: 'ok' | 'expired' | 'not_found'
  message: string
}

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string) ?? '/api/v1'

export default function QRKioskPage() {
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const [status, setStatus] = useState<CheckInStatus>('idle')
  const [result, setResult] = useState<KioskResult | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const cooldownRef = useRef(false)
  const autoRestartRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const startScanner = () => {
    if (!scannerRef.current) return
    setStatus('scanning')
    scannerRef.current
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          if (cooldownRef.current) return
          handleScan(decodedText)
        },
        undefined,
      )
      .catch(() => {
        setStatus('error')
        setErrorMsg('Camera access denied. Please allow camera permission.')
      })
  }

  const stopScanner = () => {
    scannerRef.current?.stop().catch(() => {})
  }

  const handleScan = async (memberCode: string) => {
    cooldownRef.current = true
    stopScanner()
    setStatus('processing')
    setResult(null)

    try {
      const res = await fetch(`${BASE_URL}/attendance/qr-kiosk-checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ member_code: memberCode }),
      })
      const data: KioskResult = await res.json()
      setResult(data)
      setStatus(data.status === 'ok' ? 'success' : data.status === 'expired' ? 'expired' : 'not_found')
    } catch {
      setStatus('error')
      setErrorMsg('Network error. Please try again.')
    }

    // Auto-restart scanner after 5 seconds
    autoRestartRef.current = setTimeout(() => {
      cooldownRef.current = false
      setResult(null)
      startScanner()
    }, 5000)
  }

  useEffect(() => {
    scannerRef.current = new Html5Qrcode('qr-reader')
    startScanner()
    return () => {
      if (autoRestartRef.current) clearTimeout(autoRestartRef.current)
      scannerRef.current?.stop().catch(() => {})
      scannerRef.current?.clear().catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        {/* Header */}
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white tracking-tight">StayFit</h1>
          <p className="text-gray-400 text-sm mt-1">Scan your membership QR code</p>
        </div>

        {/* Scanner box */}
        <div className="relative bg-gray-900 rounded-2xl overflow-hidden">
          <div
            id="qr-reader"
            className={status === 'scanning' ? 'block' : 'hidden'}
            style={{ width: '100%' }}
          />
          {status !== 'scanning' && (
            <div className="flex items-center justify-center h-64 text-gray-600 text-sm">
              {status === 'processing' ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-gray-400">Checking in…</span>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Result card */}
        {result && (
          <div
            className={`rounded-2xl p-6 text-center transition-all ${
              result.status === 'ok'
                ? 'bg-green-900/60 border border-green-500'
                : result.status === 'expired'
                ? 'bg-yellow-900/60 border border-yellow-500'
                : 'bg-red-900/60 border border-red-500'
            }`}
          >
            {result.profile_photo_url && (
              <img
                src={result.profile_photo_url}
                alt={result.member_name}
                className="w-20 h-20 rounded-full mx-auto mb-3 object-cover border-2 border-white/20"
              />
            )}
            {!result.profile_photo_url && (
              <div className="w-20 h-20 rounded-full mx-auto mb-3 bg-white/10 flex items-center justify-center text-3xl font-bold text-white">
                {result.member_name.charAt(0).toUpperCase()}
              </div>
            )}
            <p className="text-white font-semibold text-lg">{result.member_name}</p>
            <p className="text-white/60 text-sm mb-2">{result.member_code}</p>
            <p
              className={`text-sm font-medium ${
                result.status === 'ok'
                  ? 'text-green-300'
                  : result.status === 'expired'
                  ? 'text-yellow-300'
                  : 'text-red-300'
              }`}
            >
              {result.status === 'ok' ? '✓ Checked In' : result.status === 'expired' ? '⚠ Membership Expired' : '✗ Member Not Found'}
            </p>
            <p className="text-white/40 text-xs mt-2">{result.message}</p>
          </div>
        )}

        {/* Error state */}
        {status === 'error' && !result && (
          <div className="rounded-2xl p-4 bg-red-900/60 border border-red-500 text-center">
            <p className="text-red-300 text-sm">{errorMsg}</p>
            <button
              onClick={() => {
                setStatus('scanning')
                cooldownRef.current = false
                startScanner()
              }}
              className="mt-3 px-4 py-2 bg-white/10 text-white text-sm rounded-lg hover:bg-white/20"
            >
              Retry
            </button>
          </div>
        )}

        {/* Idle state hint */}
        {status === 'scanning' && (
          <p className="text-center text-gray-500 text-xs">
            Hold your QR code steady inside the box
          </p>
        )}

        {/* Auto-restart hint */}
        {(status === 'success' || status === 'expired' || status === 'not_found') && (
          <p className="text-center text-gray-500 text-xs animate-pulse">
            Scanner restarts in 5 seconds…
          </p>
        )}
      </div>
    </div>
  )
}
