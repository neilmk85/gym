import { useState } from 'react'
import { useValidatedForm } from '@/hooks/useValidatedForm'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { PageHeader } from '@/components/shared/PageHeader'
import { PhoneInput } from '@/components/shared/PhoneInput'
import { AvatarWithFallback } from '@/components/shared/AvatarWithFallback'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { membersApi, settingsApi } from '@/api/members.api'
import { Fingerprint } from 'lucide-react'
import { authApi } from '@/api/auth.api'
import { facilitiesApi } from '@/api/facilities.api'
import { useAuthStore } from '@/store/auth.store'
import { useUIStore } from '@/store/ui.store'
import { ApiError, apiFetch } from '@/api/client'
import { cn } from '@/lib/utils'
import {
  User,
  Shield,
  SlidersHorizontal,
  Sun,
  Moon,
  Monitor,
  CheckCircle2,
  Mail,
  KeyRound,
  Layers,
  Building2,
  Eye,
  EyeOff,
  DoorOpen,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'profile' | 'security' | 'preferences' | 'gym' | 'biometric'

const ALL_TABS: { id: Tab; label: string; icon: React.ElementType; adminOnly?: boolean; superAdminOnly?: boolean }[] = [
  { id: 'profile',     label: 'Profile',      icon: User },
  { id: 'security',    label: 'Security',     icon: Shield },
  { id: 'preferences', label: 'Preferences',  icon: SlidersHorizontal },
  { id: 'gym',         label: 'Gym Settings', icon: Building2, adminOnly: true },
  { id: 'biometric',   label: 'Biometric',    icon: Fingerprint, superAdminOnly: true },
]

// ─── Password Input with eye toggle ──────────────────────────────────────────

function PasswordInput({ id, autoComplete, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { id: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <Input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} className="pr-9" {...props} />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setShow(v => !v)}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
      >
        {show ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
      </button>
    </div>
  )
}

// ─── Change Password Schema ───────────────────────────────────────────────────

const passwordSchema = z.object({
  current_password: z.string().optional(),
  new_password: z
    .string()
    .min(8, 'Must be at least 8 characters')
    .regex(/[A-Z]/, 'Must contain an uppercase letter')
    .regex(/[0-9]/, 'Must contain a number')
    .regex(/[^A-Za-z0-9]/, 'Must contain a special character (e.g. @, #, !)'),
  confirm_password: z.string(),
}).refine((d) => d.new_password === d.confirm_password, {
  message: "Passwords don't match",
  path: ['confirm_password'],
})

type PasswordForm = z.infer<typeof passwordSchema>

// ─── Profile schema ───────────────────────────────────────────────────────────

const profileSchema = z.object({
  first_name: z.string().min(1, 'First name is required'),
  last_name:  z.string().min(1, 'Last name is required'),
  phone:      z.string().optional(),
})
type ProfileForm = z.infer<typeof profileSchema>

// ─── Profile Tab ──────────────────────────────────────────────────────────────

function ProfileTab() {
  const { user, setAuth, accessToken } = useAuthStore()
  const [editing, setEditing] = useState(false)

  const ROLE_COLORS: Record<string, string> = {
    admin:   'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400',
    manager: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    trainer: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    member:  'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  }

  const roleColor = ROLE_COLORS[user?.role ?? 'member'] ?? ROLE_COLORS.member

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useValidatedForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      first_name: user?.first_name ?? '',
      last_name:  user?.last_name ?? '',
      phone:      user?.phone ?? '',
    },
  })

  const onSubmit = async (data: ProfileForm) => {
    try {
      const updated = await authApi.updateMe(data)
      setAuth(updated, accessToken ?? '')
      toast.success('Profile updated')
      setEditing(false)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update profile')
    }
  }

  return (
    <div className="space-y-6">
      {/* Avatar & identity */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your Profile</CardTitle>
          <CardDescription>Your account information as it appears in the system.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center">
            <AvatarWithFallback
              firstName={user?.first_name ?? '?'}
              lastName={user?.last_name ?? '?'}
              className="h-20 w-20 text-2xl shrink-0"
            />
            <div className="space-y-1">
              <h3 className="text-xl font-semibold">
                {user?.first_name} {user?.last_name}
              </h3>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Mail className="h-3.5 w-3.5" />
                {user?.email}
              </div>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className={cn('text-xs font-medium px-2 py-0.5 rounded-full capitalize', roleColor)}>
                  {user?.role}
                </span>
                {user?.email_verified && (
                  <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Email verified
                  </span>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Details / Edit form */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Account Details</CardTitle>
          {!editing && (
            <Button variant="outline" size="sm" onClick={() => {
              reset({ first_name: user?.first_name ?? '', last_name: user?.last_name ?? '', phone: user?.phone ?? '' })
              setEditing(true)
            }}>
              Edit
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {editing ? (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 max-w-md">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="first_name">First Name <span className="text-destructive">*</span></Label>
                  <Input id="first_name" {...register('first_name')} />
                  {errors.first_name && <p className="text-xs text-destructive">{errors.first_name.message}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="last_name">Last Name <span className="text-destructive">*</span></Label>
                  <Input id="last_name" {...register('last_name')} />
                  {errors.last_name && <p className="text-xs text-destructive">{errors.last_name.message}</p>}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone</Label>
                <PhoneInput id="phone" {...register('phone')} />
              </div>
              <div className="flex gap-2 pt-1">
                <Button type="submit" size="sm" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving…' : 'Save changes'}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm">
              <div>
                <dt className="text-muted-foreground mb-0.5">First Name</dt>
                <dd className="font-medium">{user?.first_name || '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground mb-0.5">Last Name</dt>
                <dd className="font-medium">{user?.last_name || '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground mb-0.5">Email Address</dt>
                <dd className="font-medium">{user?.email ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground mb-0.5">Phone</dt>
                <dd className="font-medium">{user?.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground mb-0.5">Role</dt>
                <dd className="font-medium capitalize">{user?.role ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground mb-0.5">User ID</dt>
                <dd className="font-mono text-xs text-muted-foreground">#{user?.id}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground mb-0.5">Email Status</dt>
                <dd>
                  {user?.email_verified ? (
                    <Badge variant="secondary" className="text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-400 border-0">
                      Verified
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-amber-600 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-400 border-0">
                      Unverified
                    </Badge>
                  )}
                </dd>
              </div>
            </dl>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Security Tab ─────────────────────────────────────────────────────────────

function SecurityTab() {
  const [done, setDone] = useState(false)
  const { user } = useAuthStore()
  const isSuperAdmin = user?.role === 'superadmin'

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useValidatedForm<PasswordForm>({ resolver: zodResolver(passwordSchema) })

  const onSubmit = async (data: PasswordForm) => {
    try {
      await authApi.changePassword(isSuperAdmin ? undefined : data.current_password, data.new_password)
      toast.success('Password changed successfully')
      reset()
      setDone(true)
      setTimeout(() => setDone(false), 4000)
    } catch (err) {
      const message = err instanceof ApiError
        ? (err.details || err.message)
        : 'Failed to change password'
      toast.error(message)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary" />
            Change Password
          </CardTitle>
          <CardDescription>
            Must be at least 8 characters with an uppercase letter, a number, and a special character (e.g. @, #, !).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {done ? (
            <div className="flex items-center gap-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Password updated successfully. Use your new password on next sign in.
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 max-w-md">
              {!isSuperAdmin && (
                <div className="space-y-1.5">
                  <Label htmlFor="current_password">Current Password</Label>
                  <PasswordInput
                    id="current_password"
                    autoComplete="current-password"
                    {...register('current_password')}
                  />
                  {errors.current_password && (
                    <p className="text-xs text-destructive">{errors.current_password.message}</p>
                  )}
                </div>
              )}

              <Separator />

              <div className="space-y-1.5">
                <Label htmlFor="new_password">New Password</Label>
                <PasswordInput
                  id="new_password"
                  autoComplete="new-password"
                  {...register('new_password')}
                />
                {errors.new_password && (
                  <p className="text-xs text-destructive">{errors.new_password.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm_password">Confirm New Password</Label>
                <PasswordInput
                  id="confirm_password"
                  autoComplete="new-password"
                  {...register('confirm_password')}
                />
                {errors.confirm_password && (
                  <p className="text-xs text-destructive">{errors.confirm_password.message}</p>
                )}
              </div>

              <Button type="submit" loading={isSubmitting}>
                Update Password
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Session info */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Session</CardTitle>
          <CardDescription>Your current authentication session details.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm space-y-2 text-muted-foreground">
          <p>Access tokens expire after <strong className="text-foreground">15 minutes</strong> and are refreshed automatically.</p>
          <p>Your session will remain active as long as your refresh token is valid (7 days).</p>
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Preferences Tab ──────────────────────────────────────────────────────────

type ThemeOption = 'light' | 'dark' | 'system'

const THEME_OPTIONS: { value: ThemeOption; label: string; icon: React.ElementType }[] = [
  { value: 'light',  label: 'Light',  icon: Sun },
  { value: 'dark',   label: 'Dark',   icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

function PreferencesTab() {
  const { theme, setTheme, sidebarCollapsed, toggleSidebar } = useUIStore()

  return (
    <div className="space-y-6">
      {/* Theme */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Appearance</CardTitle>
          <CardDescription>Choose how the admin panel looks to you.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label className="text-sm font-medium mb-3 block">Theme</Label>
            <div className="grid grid-cols-3 gap-3 max-w-sm">
              {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
                const active = theme === value
                return (
                  <button
                    key={value}
                    onClick={() => setTheme(value)}
                    className={cn(
                      'flex flex-col items-center gap-2 rounded-xl border-2 p-3 text-sm font-medium transition-all',
                      active
                        ? 'border-primary bg-primary/5 text-primary'
                        : 'border-border hover:border-primary/40 hover:bg-muted text-muted-foreground',
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Sidebar */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Layers className="h-4 w-4 text-primary" />
            Sidebar
          </CardTitle>
          <CardDescription>Configure the navigation sidebar behaviour.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between max-w-sm">
            <div>
              <p className="text-sm font-medium">Collapsed sidebar</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Show only icons, hiding labels to save space.
              </p>
            </div>
            {/* Toggle switch */}
            <button
              onClick={toggleSidebar}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent',
                'transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                sidebarCollapsed ? 'bg-primary' : 'bg-muted-foreground/30',
              )}
              role="switch"
              aria-checked={sidebarCollapsed}
            >
              <span
                className={cn(
                  'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow ring-0',
                  'transition-transform duration-200 ease-in-out',
                  sidebarCollapsed ? 'translate-x-5' : 'translate-x-0',
                )}
              />
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Gym Settings Tab ─────────────────────────────────────────────────────────

const gymSchema = z.object({
  name:         z.string().min(1, 'Gym name is required'),
  address:      z.string().optional(),
  city:         z.string().optional(),
  state:        z.string().optional(),
  phone:        z.string().optional(),
  email:        z.string().email('Enter a valid email').optional().or(z.literal('')),
  opening_time: z.string().optional(),
  closing_time: z.string().optional(),
  max_capacity: z.coerce.number().int().min(1).optional(),
})
type GymForm = z.infer<typeof gymSchema>

function GymSettingsTab() {
  const qc = useQueryClient()
  const setFacilityName = useUIStore(s => s.setFacilityName)

  const { data: facilityRaw, isLoading } = useQuery({
    queryKey: ['facility', 1],
    queryFn: () => facilitiesApi.getById(1),
  })
  const facility = facilityRaw as any

  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useValidatedForm<GymForm>({
    resolver: zodResolver(gymSchema),
    values: facility ? {
      name:         facility.name ?? '',
      address:      facility.address ?? '',
      city:         facility.city ?? '',
      state:        facility.state ?? '',
      phone:        facility.phone ?? '',
      email:        facility.email ?? '',
      opening_time: facility.opening_time ?? '06:00',
      closing_time: facility.closing_time ?? '22:00',
      max_capacity: facility.max_capacity ?? 200,
    } : undefined,
  })

  const mutation = useMutation({
    mutationFn: (data: GymForm) => facilitiesApi.update(1, data as Record<string, unknown>),
    onSuccess: (res: any) => {
      if (res?.name) setFacilityName(res.name)
      qc.invalidateQueries({ queryKey: ['facility', 1] })
      toast.success('Gym settings saved')
      reset(undefined, { keepValues: true })
    },
    onError: () => toast.error('Failed to save gym settings'),
  })

  if (isLoading) {
    return <div className="text-sm text-muted-foreground py-10 text-center">Loading…</div>
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            Gym Information
          </CardTitle>
          <CardDescription>
            This name appears on the login page and throughout the app.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-4 max-w-lg">
            <div className="space-y-1.5">
              <Label>Gym / Facility Name <span className="text-destructive">*</span></Label>
              <Input {...register('name')} placeholder="e.g. StayFit Gym" />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>City</Label>
                <Input {...register('city')} placeholder="Pune" />
              </div>
              <div className="space-y-1.5">
                <Label>State</Label>
                <Input {...register('state')} placeholder="Maharashtra" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Address</Label>
              <Input {...register('address')} placeholder="123, MG Road" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <PhoneInput {...register('phone')} />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input type="email" {...register('email')} placeholder="admin@gym.com" />
                {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Opening Time</Label>
                <Input type="time" {...register('opening_time')} />
              </div>
              <div className="space-y-1.5">
                <Label>Closing Time</Label>
                <Input type="time" {...register('closing_time')} />
              </div>
              <div className="space-y-1.5">
                <Label>Max Capacity</Label>
                <Input type="number" min="1" {...register('max_capacity')} placeholder="200" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="submit" disabled={mutation.isPending || !isDirty}>
                {mutation.isPending ? 'Saving…' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Device access control (block expired members at the door) ───────────────

interface AccessLogEntry {
  id: number
  device_user_id: string
  action: string
  method: string
  source: string
  queued_at: string
  sent_at?: string
  result_at?: string
  return?: number
  raw?: string
}

const ACCESS_METHODS = [
  { value: 'auth',       label: 'Door authorisation (USERAUTHORIZE)' },
  { value: 'verify_kv',  label: 'Verify mode — key/value form' },
  { value: 'verify_tab', label: 'Verify mode — table form' },
]

function DeviceAccessCard({ settings }: { settings?: { enforce_device_access: boolean; device_access_method: string } }) {
  const qc = useQueryClient()
  const [deviceId, setDeviceId] = useState('')
  // The saved method arrives after first render, so fall back to it until one is picked
  const [picked, setMethod] = useState<string>()
  const method = picked ?? settings?.device_access_method ?? 'auth'
  const enforce = settings?.enforce_device_access ?? false

  const { data: log } = useQuery({
    queryKey: ['device-access-log'],
    queryFn: () => apiFetch<{ data: AccessLogEntry[] }>('/biometric/device-access/log'),
    refetchInterval: 3000,
  })

  const save = useMutation({
    mutationFn: (data: { enforce_device_access?: boolean; device_access_method?: string }) => settingsApi.updateBiometric(data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['biometric-settings'] }); toast.success('Saved') },
    onError: () => toast.error('Failed to save'),
  })

  const send = useMutation({
    mutationFn: (body: { action: string; method: string; device_user_id?: string }) =>
      apiFetch('/biometric/device-access', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['device-access-log'] }); toast.success('Command queued — the device picks it up within ~10 seconds') },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Failed to queue command'),
  })

  const statusOf = (e: AccessLogEntry) => {
    if (e.return !== undefined) return e.return === 0 ? { t: 'Accepted', c: 'text-green-600' } : { t: `Rejected (${e.return})`, c: 'text-red-600' }
    if (e.sent_at) return { t: 'Sent, waiting…', c: 'text-amber-600' }
    return { t: 'Queued', c: 'text-muted-foreground' }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Fingerprint className="h-4 w-4 text-primary" />
          Block Expired Members at the Door
        </CardTitle>
        <CardDescription>
          Expired members are blocked on the biometric device itself so their thumb is refused; fingerprints stay on the device and access returns automatically after renewal. Test with one dummy member first.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-lg border p-4 space-y-3">
          <p className="text-sm font-medium">Test on one device user</p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label className="text-xs">Device user ID</Label>
              <Input value={deviceId} onChange={e => setDeviceId(e.target.value.replace(/\D/g, ''))} placeholder="e.g. 50027" className="w-36" />
            </div>
            <div>
              <Label className="text-xs">Method</Label>
              <select value={method} onChange={e => setMethod(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                {ACCESS_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <Button size="sm" variant="destructive" disabled={!deviceId || send.isPending}
              onClick={() => send.mutate({ action: 'block', method, device_user_id: deviceId })}>Block</Button>
            <Button size="sm" variant="outline" disabled={!deviceId || send.isPending}
              onClick={() => send.mutate({ action: 'allow', method, device_user_id: deviceId })}>Allow</Button>
            <Button size="sm" variant="ghost" disabled={send.isPending}
              onClick={() => send.mutate({ action: 'info', method: 'info' })}>Read device info</Button>
          </div>
          <p className="text-xs text-muted-foreground">After "Accepted", have that member scan: a blocked member should be refused by the device and the door must stay shut.</p>
        </div>

        <div className="flex items-center justify-between max-w-xl gap-4">
          <div>
            <p className="text-sm font-medium">Automatically block expired members</p>
            <p className="text-xs text-muted-foreground mt-0.5">Checks every 5 minutes: expired, cancelled or paused members are blocked; active members are allowed. Uses the method selected above. Turn on only after the test works.</p>
          </div>
          <button
            role="switch"
            aria-checked={enforce}
            disabled={save.isPending}
            onClick={() => save.mutate(enforce ? { enforce_device_access: false } : { enforce_device_access: true, device_access_method: method })}
            className={cn(
              'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50',
              enforce ? 'bg-primary' : 'bg-input',
            )}
          >
            <span className={cn('pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-lg transition-transform', enforce ? 'translate-x-5' : 'translate-x-0')} />
          </button>
        </div>

        <div>
          <p className="text-sm font-medium mb-2">Recent commands</p>
          {!log?.data?.length ? (
            <p className="text-xs text-muted-foreground">Nothing sent yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="text-left pb-1.5 font-medium">Time</th>
                    <th className="text-left pb-1.5 font-medium">Device ID</th>
                    <th className="text-left pb-1.5 font-medium">Action</th>
                    <th className="text-left pb-1.5 font-medium">Method</th>
                    <th className="text-left pb-1.5 font-medium">By</th>
                    <th className="text-left pb-1.5 font-medium">Device reply</th>
                  </tr>
                </thead>
                <tbody>
                  {log.data.slice(0, 15).map(e => {
                    const st = statusOf(e)
                    return (
                      <tr key={e.id} className="border-b last:border-0 align-top">
                        <td className="py-1.5">{new Date(e.queued_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                        <td className="py-1.5">{e.device_user_id}</td>
                        <td className="py-1.5 capitalize">{e.action}</td>
                        <td className="py-1.5">{e.method}</td>
                        <td className="py-1.5">{e.source}</td>
                        <td className={cn('py-1.5 font-medium', st.c)}>
                          {st.t}
                          {(e.action === 'info' || (e.return !== undefined && e.return !== 0)) && e.raw && <pre className="mt-1 whitespace-pre-wrap break-all font-normal text-muted-foreground">{e.raw}</pre>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Biometric Settings Tab (Super Admin only) ────────────────────────────────

function BiometricSettingsTab() {
  const qc = useQueryClient()

  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ['biometric-settings'],
    queryFn: () => settingsApi.getBiometric(),
  })

  const { data: expiredScans, isLoading: scansLoading } = useQuery({
    queryKey: ['biometric-expired-scans'],
    queryFn: () => membersApi.getExpiredScans(),
  })

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => settingsApi.updateBiometric({ auto_unlink_expired: enabled }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['biometric-settings'] })
      toast.success('Setting saved')
    },
    onError: () => toast.error('Failed to save setting'),
  })

  const openDoorMutation = useMutation({
    mutationFn: () => apiFetch('/biometric/open-door', { method: 'POST' }),
    onSuccess: () => toast.success('Door open signal sent — door will unlock in ~1 second'),
    onError: () => toast.error('Failed to send door open signal'),
  })

  const autoUnlink = settings?.auto_unlink_expired ?? false

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <DoorOpen className="h-4 w-4 text-primary" />
            Open Door
          </CardTitle>
          <CardDescription>
            Remotely unlock the gym door via the biometric device relay. The door will unlock for 5 seconds. Requires the local agent to be running on the gym PC.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            onClick={() => openDoorMutation.mutate()}
            disabled={openDoorMutation.isPending}
            className="gap-2"
          >
            <DoorOpen className="h-4 w-4" />
            {openDoorMutation.isPending ? 'Sending…' : 'Open Door'}
          </Button>
        </CardContent>
      </Card>

      <DeviceAccessCard settings={settings} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-primary" />
            Auto-unlink Expired Members
          </CardTitle>
          <CardDescription>
            When enabled, members whose membership expires are automatically removed from the biometric device (user slot only). Their fingerprint template stays on the device until manually deleted from the device menu.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {settingsLoading ? (
            <div className="text-sm text-muted-foreground">Loading…</div>
          ) : (
            <div className="flex items-center justify-between max-w-sm">
              <div>
                <p className="text-sm font-medium">Remove expired members from device</p>
                <p className="text-xs text-muted-foreground mt-0.5">Runs automatically every hour</p>
              </div>
              <button
                role="switch"
                aria-checked={autoUnlink}
                disabled={toggleMutation.isPending}
                onClick={() => toggleMutation.mutate(!autoUnlink)}
                className={cn(
                  'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
                  autoUnlink ? 'bg-primary' : 'bg-input',
                )}
              >
                <span className={cn(
                  'pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform',
                  autoUnlink ? 'translate-x-5' : 'translate-x-0',
                )} />
              </button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-destructive" />
            Expired Members Scan Attempts
          </CardTitle>
          <CardDescription>
            Members whose membership has expired but still tried to scan at the gym.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {scansLoading ? (
            <div className="text-sm text-muted-foreground">Loading…</div>
          ) : !expiredScans?.data?.length ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No expired member scans recorded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="text-left pb-2 font-medium">Member</th>
                    <th className="text-left pb-2 font-medium">Device ID</th>
                    <th className="text-center pb-2 font-medium">Total Scans</th>
                    <th className="text-center pb-2 font-medium">Days Tried</th>
                    <th className="text-left pb-2 font-medium">First Attempt</th>
                    <th className="text-left pb-2 font-medium">Last Attempt</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {expiredScans.data.map((row, i) => (
                    <tr key={i} className="py-2">
                      <td className="py-2 font-medium">{row.member_name || '—'}</td>
                      <td className="py-2 font-mono text-xs text-muted-foreground">{row.device_user_id}</td>
                      <td className="py-2 text-center">
                        <span className="inline-flex items-center justify-center h-5 min-w-5 rounded-full bg-destructive/10 text-destructive text-xs font-medium px-1.5">
                          {row.attempts}
                        </span>
                      </td>
                      <td className="py-2 text-center font-medium">{row.day_span}</td>
                      <td className="py-2 text-xs text-muted-foreground">
                        {new Date(row.first_attempt_at).toLocaleDateString()}
                      </td>
                      <td className="py-2 text-xs text-muted-foreground">
                        {new Date(row.last_attempt_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const { user, hasRole } = useAuthStore()
  const isAdmin = hasRole(['owner'])
  const isSuperAdmin = user?.role === 'superadmin'
  const [activeTab, setActiveTab] = useState<Tab>('profile')

  const visibleTabs = ALL_TABS.filter(t =>
    (!t.adminOnly || isAdmin) && (!t.superAdminOnly || isSuperAdmin)
  )

  const ActiveContent =
    activeTab === 'profile'     ? ProfileTab             :
    activeTab === 'security'    ? SecurityTab            :
    activeTab === 'gym'         ? GymSettingsTab         :
    activeTab === 'biometric'   ? BiometricSettingsTab   :
    PreferencesTab

  return (
    <div>
      <PageHeader title="Settings" subtitle="Manage your account and preferences" />

      {/* Tab bar */}
      <div className="flex gap-0 border-b border-gray-200 mb-6">
        {visibleTabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={cn(
              'flex items-center gap-1.5 px-4 pb-2.5 pt-1 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap',
              activeTab === id
                ? 'border-teal-600 text-teal-700 font-semibold'
                : 'border-transparent text-slate-800 hover:text-black hover:border-slate-300',
            )}
          >
            <Icon className="h-[15px] w-[15px]" />
            {label}
          </button>
        ))}
      </div>

      <ActiveContent />
    </div>
  )
}
