import { MutationCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/api/client'
import { toast } from 'sonner'

export const queryClient: QueryClient = new QueryClient({
  // One save often changes several lists (a renewal touches members, subscriptions and
  // payments), so after any successful save the data on screen is fetched again and the
  // rest is marked out of date. A save made without useMutation has to refresh by hand.
  mutationCache: new MutationCache({
    onSuccess: () => { queryClient.invalidateQueries() },
  }),
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2,
      gcTime: 1000 * 60 * 10,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status < 500) return false
        return failureCount < 1
      },
      refetchOnWindowFocus: true,
    },
    mutations: {
      onError: (error) => {
        if (error instanceof ApiError && error.status === 401) return
        const message = error instanceof ApiError ? error.message : 'An unexpected error occurred'
        toast.error(message)
      },
    },
  },
})
