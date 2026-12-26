import { apiFetch } from './client'
import type { PaginatedData } from '@/types/common.types'

/** What a code would take off a plan, as the server works it out. */
export interface PromoCheck {
  promo_code_id: number
  code: string
  discount_type: string
  discount_value: number
  original_price: number
  discount_amount: number
  final_price: number
}

export const promoCodesApi = {
  list: () => apiFetch<PaginatedData<unknown>>('/promo-codes', { params: { active_only: false, per_page: 100 } }),
  getById: (id: number) => apiFetch<unknown>(`/promo-codes/${id}`),
  create: (data: Record<string, unknown>) =>
    apiFetch<unknown>('/promo-codes', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: Record<string, unknown>) =>
    apiFetch<unknown>(`/promo-codes/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deactivate: (id: number) =>
    apiFetch<void>(`/promo-codes/${id}`, { method: 'DELETE' }),
  validate: (code: string, planId: number, memberId: number) =>
    apiFetch<PromoCheck>('/promo-codes/validate', {
      params: { code, plan_id: planId, member_id: memberId },
    }),
  broadcast: (id: number) =>
    apiFetch<{ message: string; code: string }>(`/promo-codes/${id}/broadcast`, { method: 'POST' }),
}
