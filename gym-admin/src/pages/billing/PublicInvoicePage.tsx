import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'

interface InvoiceLine {
  id: number
  description: string
  quantity: number
  unit_price: number
  discount_amount: number
  taxable_amount: number
  cgst_amount: number
  sgst_amount: number
  igst_amount: number
  tax_amount: number
  line_total: number
}

interface Invoice {
  id: number
  invoice_number: string
  status: string
  issue_date: string
  seller_name: string
  seller_gstin: string
  seller_address: string
  buyer_name: string
  buyer_phone: string
  buyer_email: string
  buyer_gstin: string
  buyer_address: string
  subtotal: number
  discount_amount: number
  taxable_amount: number
  tax_amount: number
  total: number
  currency: string
  notes: string
  lines: InvoiceLine[]
}

const PUBLIC_BASE = (() => {
  const base = (import.meta.env.VITE_API_BASE_URL as string) ?? '/api/v1'
  return base.replace(/\/api\/v1$/, '')
})()

function fmt(n: number) {
  return new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
}

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default function PublicInvoicePage() {
  const { invoiceNumber } = useParams<{ invoiceNumber: string }>()
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!invoiceNumber) return
    fetch(`${PUBLIC_BASE}/public/invoice/${encodeURIComponent(invoiceNumber)}`)
      .then(r => r.json())
      .then(body => {
        if (!body.success) throw new Error(body.error?.message ?? 'Invoice not found')
        setInvoice(body.data)
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [invoiceNumber])

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', fontFamily: 'sans-serif' }}>
        Loading invoice…
      </div>
    )
  }

  if (error || !invoice) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', fontFamily: 'sans-serif', color: '#dc2626' }}>
        {error ?? 'Invoice not found'}
      </div>
    )
  }

  const hasTax = invoice.tax_amount > 0
  const hasDiscount = invoice.discount_amount > 0

  return (
    <div style={{ background: '#f3f4f6', minHeight: '100vh', padding: '16px 0', fontFamily: "'Segoe UI', Arial, sans-serif" }}>
      <div style={{ maxWidth: 680, margin: '0 auto', background: '#fff', borderRadius: 8, overflow: 'hidden', boxShadow: '0 1px 8px rgba(0,0,0,0.08)' }}>

        {/* Header bar */}
        <div style={{ background: '#1d4ed8', padding: '20px 24px', color: '#fff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{invoice.seller_name}</div>
              {invoice.seller_address && <div style={{ fontSize: 12, opacity: 0.85, marginTop: 4, maxWidth: 260 }}>{invoice.seller_address}</div>}
              {invoice.seller_gstin && <div style={{ fontSize: 11, opacity: 0.75, marginTop: 2 }}>GSTIN: {invoice.seller_gstin}</div>}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 13, opacity: 0.8 }}>TAX INVOICE</div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{invoice.invoice_number}</div>
              <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>{fmtDate(invoice.issue_date)}</div>
            </div>
          </div>
        </div>

        {/* Bill To */}
        <div style={{ padding: '16px 24px', borderBottom: '1px solid #e5e7eb' }}>
          <div style={{ fontSize: 11, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Bill To</div>
          <div style={{ fontWeight: 600, fontSize: 15 }}>{invoice.buyer_name}</div>
          {invoice.buyer_phone && <div style={{ fontSize: 13, color: '#374151', marginTop: 2 }}>{invoice.buyer_phone}</div>}
          {invoice.buyer_email && <div style={{ fontSize: 13, color: '#374151' }}>{invoice.buyer_email}</div>}
          {invoice.buyer_address && <div style={{ fontSize: 13, color: '#6b7280', marginTop: 2 }}>{invoice.buyer_address}</div>}
          {invoice.buyer_gstin && <div style={{ fontSize: 12, color: '#6b7280' }}>GSTIN: {invoice.buyer_gstin}</div>}
        </div>

        {/* Line items */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                <th style={{ padding: '10px 24px', textAlign: 'left', fontWeight: 600, color: '#374151' }}>Description</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#374151', whiteSpace: 'nowrap' }}>Qty</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#374151', whiteSpace: 'nowrap' }}>Rate</th>
                {hasDiscount && <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#374151' }}>Disc.</th>}
                {hasTax && <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#374151' }}>Tax</th>}
                <th style={{ padding: '10px 24px', textAlign: 'right', fontWeight: 600, color: '#374151' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {(invoice.lines ?? []).map((line, i) => (
                <tr key={line.id} style={{ borderBottom: '1px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                  <td style={{ padding: '10px 24px', color: '#111827' }}>{line.description}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{line.quantity}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>₹{fmt(line.unit_price)}</td>
                  {hasDiscount && <td style={{ padding: '10px 12px', textAlign: 'right', color: '#dc2626' }}>{line.discount_amount > 0 ? `-₹${fmt(line.discount_amount)}` : '—'}</td>}
                  {hasTax && <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{line.tax_amount > 0 ? `₹${fmt(line.tax_amount)}` : '—'}</td>}
                  <td style={{ padding: '10px 24px', textAlign: 'right', fontWeight: 500, color: '#111827' }}>₹{fmt(line.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div style={{ padding: '12px 24px', borderTop: '1px solid #e5e7eb' }}>
          <div style={{ maxWidth: 260, marginLeft: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13, color: '#374151' }}>
              <span>Subtotal</span><span>₹{fmt(invoice.subtotal)}</span>
            </div>
            {hasDiscount && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13, color: '#dc2626' }}>
                <span>Discount</span><span>-₹{fmt(invoice.discount_amount)}</span>
              </div>
            )}
            {hasTax && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13, color: '#374151' }}>
                <span>Tax</span><span>₹{fmt(invoice.tax_amount)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 4px', fontSize: 16, fontWeight: 700, color: '#111827', borderTop: '2px solid #111827', marginTop: 4 }}>
              <span>Total</span><span>₹{fmt(invoice.total)}</span>
            </div>
          </div>
        </div>

        {/* Notes */}
        {invoice.notes && (
          <div style={{ padding: '12px 24px', borderTop: '1px solid #e5e7eb', fontSize: 12, color: '#6b7280' }}>
            <strong>Notes: </strong>{invoice.notes}
          </div>
        )}

        {/* Footer */}
        <div style={{ padding: '12px 24px', background: '#f9fafb', borderTop: '1px solid #e5e7eb', textAlign: 'center', fontSize: 12, color: '#9ca3af' }}>
          Thank you for choosing {invoice.seller_name}!
        </div>
      </div>

      {/* Print button */}
      <div style={{ textAlign: 'center', marginTop: 16 }}>
        <button
          onClick={() => window.print()}
          style={{ background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 6, padding: '10px 24px', fontSize: 14, cursor: 'pointer', fontWeight: 500 }}
        >
          Print / Save as PDF
        </button>
      </div>
    </div>
  )
}
