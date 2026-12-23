import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from 'sonner'
import { queryClient } from '@/lib/query-client'
import { router } from '@/router'
import { authApi } from '@/api/auth.api'
import { useAuthStore } from '@/store/auth.store'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ConfirmHost } from '@/components/shared/confirmAction'
import './index.css'

async function bootstrap() {
  const { setAuth, setInitialized } = useAuthStore.getState()
  const refreshToken = localStorage.getItem('gym_refresh_token')

  if (refreshToken) {
    try {
      const tokenRes = await authApi.refresh(refreshToken)
      localStorage.setItem('gym_refresh_token', tokenRes.refresh_token)
      useAuthStore.setState({ accessToken: tokenRes.access_token })
      const user = await authApi.me()
      if (user.role === 'member') throw new Error('this site is for gym staff')
      setAuth(user, tokenRes.access_token)
    } catch {
      localStorage.removeItem('gym_refresh_token')
      useAuthStore.setState({ accessToken: null })
    }
  }

  // Mark auth as initialized even if no user — sidebar uses this to avoid flicker
  setInitialized()

  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
        <ConfirmHost />
        <Toaster position="top-right" richColors />
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

bootstrap()
