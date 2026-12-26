import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { promoCodesApi } from '@/api/promo-codes.api'

/**
 * Asks the server what a promo code takes off this plan for this member, so the
 * price on screen is the one that will be charged, or says why it is refused.
 */
export function usePromoCheck(typed: string, planId?: number, memberId?: number) {
  const code = typed.trim().toUpperCase()

  // Wait for a pause in typing, so half a code is not reported as wrong.
  const [settled, setSettled] = useState(code)
  useEffect(() => {
    const t = setTimeout(() => setSettled(code), 500)
    return () => clearTimeout(t)
  }, [code])

  const wanted = !!code && !!planId && !!memberId
  const ready = wanted && settled === code
  const { data, error } = useQuery({
    queryKey: ['promo-check', settled, planId, memberId],
    queryFn: () => promoCodesApi.validate(settled, planId!, memberId!),
    enabled: ready,
    staleTime: 0,
  })

  const refusal = ready && error ? error.message : ''
  const applied = ready && !error ? data : undefined
  return {
    applied,
    discount: applied?.discount_amount ?? 0,
    refusal,
    checking: wanted && !applied && !refusal,
  }
}
