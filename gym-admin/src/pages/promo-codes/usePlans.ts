import { useQuery } from '@tanstack/react-query'
import { plansApi } from '@/api/plans.api'
import { QUERY_KEYS } from '@/lib/constants'

/** Every plan, switched off ones included: a promo code stores plan numbers, and these name them. */
export function usePlans() {
  const { data } = useQuery({
    queryKey: [...QUERY_KEYS.plans, 'all'],
    queryFn: () => plansApi.list(false, 100),
  })
  return data?.plans ?? []
}
