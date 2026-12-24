import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { apiFetch } from '@/api/client'

// Unlocks the gym door through the attendance machine. The server answers only
// after the machine has, so "Door unlocked" means the machine agreed.
export function useUnlockDoor() {
  return useMutation({
    mutationFn: () => apiFetch('/biometric/open-door', { method: 'POST' }),
    onSuccess: () => toast.success('Door unlocked'),
    onError: (err: Error) => toast.error(err.message || 'Could not unlock the door'),
  })
}
