import { useState, useEffect, useRef, KeyboardEvent } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { ConfirmModal } from '@/components/shared/ConfirmModal'
import { PhoneInput } from '@/components/shared/PhoneInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchInput } from '@/components/shared/SearchInput'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { trainersApi } from '@/api/trainers.api'
import { membersApi } from '@/api/members.api'
import { facilitiesApi } from '@/api/facilities.api'
import { QUERY_KEYS } from '@/lib/constants'
import { formatCurrency } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'
import type { TrainerProfile } from '@/types/trainer.types'
import { Plus, Pencil, UserX, X, Users2, Fingerprint, Link, Unlink, CheckCircle2, Clock } from 'lucide-react'
import type { TrainerSchedule } from '@/types/trainer.types'

const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function formatTime12(t: string) {
  const [h, m] = t.split(':').map(Number)
  const ampm = h < 12 ? 'am' : 'pm'
  const h12 = h % 12 || 12
  return m === 0 ? `${h12}${ampm}` : `${h12}:${String(m).padStart(2,'0')}${ampm}`
}

function ShiftSummary({ schedules }: { schedules?: TrainerSchedule[] }) {
  if (!schedules || schedules.length === 0)
    return <span className="text-slate-300">—</span>

  // Group by start+end time
  const groups: Record<string, number[]> = {}
  for (const s of schedules) {
    const key = `${s.start_time}|${s.end_time}`
    if (!groups[key]) groups[key] = []
    groups[key].push(s.day_of_week)
  }

  return (
    <div className="space-y-1">
      {Object.entries(groups).map(([key, days]) => {
        const [start, end] = key.split('|')
        const sorted = [...days].sort((a, b) => a - b)
        // Build compact day label: consecutive runs → "Mon–Fri", gaps → "Mon, Wed"
        const runs: string[] = []
        let i = 0
        while (i < sorted.length) {
          let j = i
          while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
          runs.push(j > i ? `${DOW_SHORT[sorted[i]]}–${DOW_SHORT[sorted[j]]}` : DOW_SHORT[sorted[i]])
          i = j + 1
        }
        return (
          <div key={key} className="flex items-center gap-1 text-xs text-slate-600 whitespace-nowrap">
            <span className="font-medium">{runs.join(', ')}</span>
            <span className="text-slate-400">·</span>
            <span>{formatTime12(start)}–{formatTime12(end)}</span>
          </div>
        )
      })}
    </div>
  )
}
import { PageHeader } from '@/components/shared/PageHeader'
import { loadTrainerSalaries } from '@/lib/service-types'

// ─── Zod Schemas ────────────────────────────────────────────────────────────

const createSchema = z.object({
  first_name: z.string().min(1, 'First name is required'),
  last_name: z.string().min(1, 'Last name is required'),
  email: z.string().email('Invalid email'),
  phone: z.string().optional(),
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Must contain an uppercase letter')
    .regex(/[0-9]/, 'Must contain a number')
    .regex(/[^A-Za-z0-9]/, 'Must contain a special character'),
  facility_id: z.coerce.number().min(1, 'Facility is required'),
  bio: z.string().optional(),
  experience_years: z.coerce.number().min(0).max(50),
  hourly_rate: z.coerce.number().min(0), // stored as hourly_rate in backend, displayed as salary
  max_clients_per_day: z.coerce.number().min(1).max(100),
  specializations: z.array(z.string()),
  certifications: z.array(z.string()),
})

const editSchema = z.object({
  facility_id: z.coerce.number().min(1, 'Facility is required').optional(),
  bio: z.string().optional(),
  experience_years: z.coerce.number().min(0).max(50).optional(),
  hourly_rate: z.coerce.number().min(0).optional(),
  max_clients_per_day: z.coerce.number().min(1).max(100).optional(),
  specializations: z.array(z.string()),
  certifications: z.array(z.string()),
})

type CreateFormValues = z.infer<typeof createSchema>
type EditFormValues = z.infer<typeof editSchema>

// ─── TagInput Component ──────────────────────────────────────────────────────

function TagInput({
  value,
  onChange,
  placeholder,
}: {
  value: string[]
  onChange: (tags: string[]) => void
  placeholder?: string
}) {
  const [inputVal, setInputVal] = useState('')

  const addTag = () => {
    const tag = inputVal.trim()
    if (tag && !value.includes(tag)) {
      onChange([...value, tag])
    }
    setInputVal('')
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      addTag()
    } else if (e.key === 'Backspace' && !inputVal && value.length > 0) {
      onChange(value.slice(0, -1))
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={inputVal}
          onChange={(e) => setInputVal(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={addTag}
          placeholder={placeholder ?? 'Type and press Enter'}
          className="flex-1"
        />
        <Button type="button" variant="outline" size="sm" onClick={addTag}>
          Add
        </Button>
      </div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.map((tag) => (
            <Badge key={tag} variant="secondary" className="text-xs gap-1">
              {tag}
              <button
                type="button"
                onClick={() => onChange(value.filter((t) => t !== tag))}
                className="ml-0.5 hover:text-destructive"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Trainer Form ────────────────────────────────────────────────────────────

function TrainerForm({
  mode,
  trainer,
  onSuccess,
}: {
  mode: 'create' | 'edit'
  trainer?: TrainerProfile
  onSuccess: () => void
}) {
  const queryClient = useQueryClient()

  const { data: facilitiesData } = useQuery({
    queryKey: QUERY_KEYS.facilities,
    queryFn: () => facilitiesApi.list(),
  })
  const facilities = facilitiesData?.facilities ?? []

  // Create form
  const createForm = useForm<CreateFormValues>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      password: '',
      facility_id: facilities[0]?.id ?? 0,
      bio: '',
      experience_years: 0,
      hourly_rate: 0,
      max_clients_per_day: 10,
      specializations: [],
      certifications: [],
    },
  })

  // Edit form
  const editForm = useForm<EditFormValues>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      facility_id: trainer?.facility_id,
      bio: trainer?.bio ?? '',
      experience_years: trainer?.experience_years ?? 0,
      hourly_rate: trainer?.hourly_rate ?? 0,
      max_clients_per_day: trainer?.max_clients_per_day ?? 10,
      specializations: trainer?.specializations ?? [],
      certifications: trainer?.certifications ?? [],
    },
  })

  const createMutation = useMutation({
    mutationFn: (data: CreateFormValues) => trainersApi.create(data as Record<string, unknown>),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers })
      toast.success('Trainer created successfully')
      onSuccess()
    },
    onError: (err: Error & { details?: string }) =>
      toast.error(err.details ?? err.message ?? 'Failed to create trainer'),
  })

  const updateMutation = useMutation({
    mutationFn: (data: EditFormValues) =>
      trainersApi.update(trainer!.id, data as Record<string, unknown>),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers })
      if (trainer) queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainer(trainer.id) })
      toast.success('Trainer updated successfully')
      onSuccess()
    },
    onError: (err: Error) => toast.error(err.message ?? 'Failed to update trainer'),
  })

  if (mode === 'create') {
    const { register, control, handleSubmit, formState: { errors } } = createForm
    return (
      <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>First Name *</Label>
            <Input {...register('first_name')} placeholder="John" />
            {errors.first_name && <p className="text-xs text-destructive">{errors.first_name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Last Name *</Label>
            <Input {...register('last_name')} placeholder="Doe" />
            {errors.last_name && <p className="text-xs text-destructive">{errors.last_name.message}</p>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Email *</Label>
          <Input {...register('email')} type="email" placeholder="trainer@gym.com" />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Phone</Label>
            <PhoneInput {...register('phone')} />
          </div>
          <div className="space-y-1.5">
            <Label>Password *</Label>
            <Input {...register('password')} type="password" placeholder="Min 8 chars" />
            {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Facility *</Label>
          <Select {...register('facility_id')} className="w-full">
            <option value="">Select facility…</option>
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </Select>
          {errors.facility_id && <p className="text-xs text-destructive">{errors.facility_id.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label>Bio</Label>
          <Textarea {...register('bio')} placeholder="Short trainer bio…" rows={3} />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label>Experience (yrs)</Label>
            <Input {...register('experience_years')} type="number" min={0} />
            {errors.experience_years && <p className="text-xs text-destructive">{errors.experience_years.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Salary (₹)</Label>
            <Input {...register('hourly_rate')} type="number" min={0} step="1" />
            {errors.hourly_rate && <p className="text-xs text-destructive">{errors.hourly_rate.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Max Clients/Day</Label>
            <Input {...register('max_clients_per_day')} type="number" min={1} />
            {errors.max_clients_per_day && <p className="text-xs text-destructive">{errors.max_clients_per_day.message}</p>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Specializations</Label>
          <Controller
            control={control}
            name="specializations"
            render={({ field }) => (
              <TagInput
                value={field.value}
                onChange={field.onChange}
                placeholder="e.g. Yoga, CrossFit…"
              />
            )}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Certifications</Label>
          <Controller
            control={control}
            name="certifications"
            render={({ field }) => (
              <TagInput
                value={field.value}
                onChange={field.onChange}
                placeholder="e.g. ACE CPT, NASM…"
              />
            )}
          />
        </div>

        <Button type="submit" className="w-full" loading={createMutation.isPending}>
          Create Trainer
        </Button>
      </form>
    )
  }

  // Edit mode
  const { register, control, handleSubmit, formState: { errors } } = editForm
  return (
    <form onSubmit={handleSubmit((d) => updateMutation.mutate(d))} className="space-y-4">
      <div className="space-y-1.5">
        <Label>Facility</Label>
        <Select {...register('facility_id')} className="w-full">
          <option value="">Select facility…</option>
          {facilities.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </Select>
        {errors.facility_id && <p className="text-xs text-destructive">{errors.facility_id.message}</p>}
      </div>

      <div className="space-y-1.5">
        <Label>Bio</Label>
        <Textarea {...register('bio')} placeholder="Short trainer bio…" rows={3} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label>Experience (yrs)</Label>
          <Input {...register('experience_years')} type="number" min={0} />
          {errors.experience_years && <p className="text-xs text-destructive">{errors.experience_years.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label>Salary (₹)</Label>
          <Input {...register('hourly_rate')} type="number" min={0} step="1" />
          {errors.hourly_rate && <p className="text-xs text-destructive">{errors.hourly_rate.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label>Max Clients/Day</Label>
          <Input {...register('max_clients_per_day')} type="number" min={1} />
          {errors.max_clients_per_day && <p className="text-xs text-destructive">{errors.max_clients_per_day.message}</p>}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Specializations</Label>
        <Controller
          control={control}
          name="specializations"
          render={({ field }) => (
            <TagInput
              value={field.value}
              onChange={field.onChange}
              placeholder="e.g. Yoga, CrossFit…"
            />
          )}
        />
      </div>

      <div className="space-y-1.5">
        <Label>Certifications</Label>
        <Controller
          control={control}
          name="certifications"
          render={({ field }) => (
            <TagInput
              value={field.value}
              onChange={field.onChange}
              placeholder="e.g. ACE CPT, NASM…"
            />
          )}
        />
      </div>

      <Button type="submit" className="w-full" loading={updateMutation.isPending}>
        Save Changes
      </Button>
    </form>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function TrainersListPage() {
  const navigate = useNavigate()
  const { user, hasRole } = useAuthStore()
  const queryClient = useQueryClient()
  const isAdmin = hasRole(['owner'])
  const isAdminOrManager = hasRole(['owner', 'reception', 'manager'])

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [deactivateTarget, setDeactivateTarget] = useState<TrainerProfile | null>(null)
  const [trainerSalaries, setTrainerSalaries] = useState<Record<string, number>>({})
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setTrainerSalaries(loadTrainerSalaries())
  }, [])

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setDebouncedSearch(search), 350)
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [search])

  const { data, isLoading, isError } = useQuery({
    queryKey: QUERY_KEYS.trainers,
    queryFn: () => trainersApi.list(),
  })

  const deactivateMutation = useMutation({
    mutationFn: (id: number) => trainersApi.deactivate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers })
      toast.success('Trainer deactivated')
      setDeactivateTarget(null)
    },
    onError: (err: Error) => toast.error(err.message ?? 'Failed to deactivate trainer'),
  })

  // Link device state
  const [linkDeviceOpen, setLinkDeviceOpen] = useState(false)
  const [trainerToLink, setTrainerToLink] = useState<TrainerProfile | null>(null)
  const [linkDeviceInput, setLinkDeviceInput] = useState('')
  const [baselineScanAt, setBaselineScanAt] = useState<string | null>(null)
  const [scannedName, setScannedName] = useState<string | null>(null)

  // Enrollment state
  const [enrollPending, setEnrollPending] = useState(false)
  const [enrollDeviceId, setEnrollDeviceId] = useState<string | null>(null)

  // Unlink confirmation state
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false)

  const linkDeviceMutation = useMutation({
    mutationFn: ({ id, deviceUserId }: { id: number; deviceUserId: string }) =>
      trainersApi.linkDevice(id, deviceUserId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers })
      toast.success(variables.deviceUserId ? 'Device linked successfully' : 'Device unlinked')
      setLinkDeviceOpen(false)
      setTrainerToLink(null)
      setLinkDeviceInput('')
      setScannedName(null)
      setUnlinkConfirmOpen(false)
    },
    onError: () => toast.error('Failed to link device'),
  })

  const { data: lastScan } = useQuery({
    queryKey: ['biometric-last-scan'],
    queryFn: () => membersApi.getLastScan(),
    refetchInterval: linkDeviceOpen ? 2000 : false,
    enabled: linkDeviceOpen,
  })

  useEffect(() => {
    if (!linkDeviceOpen || !lastScan || !baselineScanAt) return
    if (enrollPending) return  // don't clobber device ID while enrollment is in progress
    if (lastScan.scanned_at > baselineScanAt && lastScan.device_user_id !== linkDeviceInput) {
      setLinkDeviceInput(lastScan.device_user_id)
      setScannedName(lastScan.name || null)
    }
  }, [lastScan, linkDeviceOpen, baselineScanAt, enrollPending])

  // Poll enroll status while enrollment is in progress.
  const { data: enrollStatus } = useQuery({
    queryKey: ['biometric-enroll-status'],
    queryFn: () => membersApi.getEnrollStatus(),
    refetchInterval: enrollPending ? 2000 : false,
    enabled: enrollPending,
  })

  useEffect(() => {
    if (!enrollPending || !enrollStatus || enrollStatus.status !== 'done') return
    if (enrollStatus.success && enrollStatus.device_user_id && trainerToLink) {
      setEnrollPending(false)
      setLinkDeviceInput(enrollStatus.device_user_id)
      setScannedName('Enrolled successfully')
      toast.success('Fingerprint registered! Click Link to save.')
    } else if (enrollStatus.status === 'done' && !enrollStatus.success) {
      setEnrollPending(false)
      toast.error('Enrollment failed — please try again')
    }
  }, [enrollStatus, enrollPending, trainerToLink])

  const openLinkDevice = (t: TrainerProfile, e: React.MouseEvent) => {
    e.stopPropagation()
    setTrainerToLink(t)
    setLinkDeviceInput(t.device_user_id ?? '')
    setScannedName(null)
    membersApi.getLastScan().then(scan => {
      setBaselineScanAt(scan?.scanned_at ?? new Date(0).toISOString())
    }).catch(() => {
      setBaselineScanAt(new Date(0).toISOString())
    })
    setLinkDeviceOpen(true)
    membersApi.requestScan().catch(() => {})
  }

  const allTrainers: TrainerProfile[] = data?.trainers ?? []

  // Client-side filter
  const trainers = allTrainers.filter((t) => {
    const fullName = `${t.user?.first_name ?? ''} ${t.user?.last_name ?? ''}`.toLowerCase()
    const email = (t.user?.email ?? '').toLowerCase()
    const q = debouncedSearch.toLowerCase()
    const matchesSearch = !q || fullName.includes(q) || email.includes(q)
    const matchesStatus =
      activeFilter === 'all' ||
      (activeFilter === 'active' && t.is_active) ||
      (activeFilter === 'inactive' && !t.is_active)
    return matchesSearch && matchesStatus
  })

  const openCreate = () => navigate('/staff/new?role=trainer')

  const openEdit = (t: TrainerProfile, e: React.MouseEvent) => {
    e.stopPropagation()
    navigate(`/trainers/${t.id}/edit`)
  }

  const openDeactivate = (t: TrainerProfile, e: React.MouseEvent) => {
    e.stopPropagation()
    setDeactivateTarget(t)
  }

  return (
    <div className="space-y-6">

      <PageHeader
        title="Trainers"
        section="Fitness"
        subtitle="Manage your gym's trainers — their specializations, salary, and availability."
        icon={<Users2 className="h-5 w-5" />}
        statLayout="inline"
        stats={[
          { label: 'Total Trainers', value: allTrainers.length                              },
          { label: 'Active',         value: allTrainers.filter(t => t.is_active).length     },
          { label: 'Inactive',       value: allTrainers.filter(t => !t.is_active).length    },
        ]}
        actions={isAdminOrManager ? (
          <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4 mr-1" /> Add Trainer</Button>
        ) : undefined}
      />

      {isError && (
        <p className="text-sm text-destructive">Failed to load trainers. Please try again.</p>
      )}

      {/* ── Table card ── */}
      <Card className="shadow-lg shadow-gray-200/80 rounded-xl overflow-hidden">
        {/* Search + filter bar */}
        <div className="flex items-end justify-between gap-4 px-4 border-b border-gray-200">
          <div className="flex items-end gap-0">
            {(['all', 'active', 'inactive'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setActiveFilter(f)}
                className={`px-4 pb-2.5 pt-1 text-sm font-medium capitalize whitespace-nowrap border-b-2 -mb-px transition-colors ${
                  activeFilter === f
                    ? 'border-teal-600 text-teal-700 font-semibold'
                    : 'border-transparent text-slate-800 hover:text-black hover:border-slate-300'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 pb-1.5">
            <p className="font-medium text-sm text-slate-500 whitespace-nowrap flex items-center gap-1.5">
              <Users2 className="w-4 h-4" />
              {isLoading ? 'Loading…' : `${trainers.length} trainer${trainers.length !== 1 ? 's' : ''}`}
            </p>
            <SearchInput
              placeholder="Search by name or email…"
              value={search}
              onChange={setSearch}
              className="w-64"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-sidebar">
              <tr>
                <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Trainer</th>
                <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Specializations</th>
                <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Shift Timings</th>
                <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Experience</th>
                <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Salary</th>
                <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Max / Day</th>
                <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Device</th>
                <th className="text-left px-4 py-3 font-light text-sidebar-foreground text-xs uppercase tracking-wide">Status</th>
                {isAdminOrManager && <th className="px-4 py-3" />}
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading && (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {[1,2,3,4,5,6,7,8].map(c => (
                      <td key={c} className="px-4 py-3">
                        <div className="h-4 bg-gray-100 rounded animate-pulse w-24" />
                      </td>
                    ))}
                  </tr>
                ))
              )}
              {!isLoading && trainers.length === 0 && (
                <tr>
                  <td colSpan={isAdminOrManager ? 9 : 8} className="px-4 py-14 text-center">
                    <Users2 className="w-10 h-10 mx-auto mb-2 text-muted-foreground/30" />
                    <p className="text-muted-foreground text-sm font-medium">
                      {debouncedSearch || activeFilter !== 'all' ? 'No trainers match your filters' : 'No trainers yet'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {debouncedSearch || activeFilter !== 'all' ? 'Try adjusting your search or filter.' : 'Click "Add Trainer" to get started.'}
                    </p>
                  </td>
                </tr>
              )}
              {!isLoading && trainers.map((t) => {
                const firstName = t.user?.first_name ?? '?'
                const lastName  = t.user?.last_name  ?? '?'
                const initials  = `${firstName[0]}${lastName[0]}`
                return (
                  <tr
                    key={t.id}
                    className="hover:bg-teal-50/40 cursor-pointer transition-colors"
                    onClick={() => navigate(`/trainers/${t.id}`)}
                  >
                    {/* Name + email */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full shrink-0 flex items-center justify-center text-xs font-bold text-white bg-gradient-to-br from-teal-500 to-cyan-600">
                          {initials}
                        </div>
                        <div>
                          <p className="font-medium leading-tight">{firstName} {lastName}</p>
                          {t.user?.phone && <p className="text-xs text-muted-foreground">{t.user.phone}</p>}
                        </div>
                      </div>
                    </td>

                    {/* Specializations */}
                    <td className="px-4 py-3">
                      {t.specializations && t.specializations.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {t.specializations.slice(0, 3).map(s => (
                            <Badge key={s} variant="secondary" className="text-xs">{s}</Badge>
                          ))}
                          {t.specializations.length > 3 && (
                            <Badge variant="outline" className="text-xs">+{t.specializations.length - 3}</Badge>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>

                    {/* Shift timings */}
                    <td className="px-4 py-3">
                      <ShiftSummary schedules={t.schedules} />
                    </td>

                    {/* Experience */}
                    <td className="px-4 py-3 text-muted-foreground">
                      {t.experience_years ?? 0} yr{(t.experience_years ?? 0) !== 1 ? 's' : ''}
                    </td>

                    {/* Salary */}
                    <td className="px-4 py-3 font-medium">
                      {formatCurrency(trainerSalaries[String(t.id)] ?? t.hourly_rate ?? 0)}
                      <span className="text-xs text-muted-foreground font-normal">/mo</span>
                    </td>

                    {/* Max clients/day */}
                    <td className="px-4 py-3 text-muted-foreground">
                      {t.max_clients_per_day ?? '—'}
                    </td>

                    {/* Device */}
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      {t.device_user_id ? (
                        <button
                          onClick={(e) => openLinkDevice(t, e)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100 transition-colors"
                          title={`Registered · ID ${t.device_user_id}`}
                        >
                          <Fingerprint className="h-3 w-3" />
                          {t.device_user_id}
                        </button>
                      ) : (
                        isAdminOrManager ? (
                          <button
                            onClick={(e) => openLinkDevice(t, e)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full bg-amber-50 text-amber-600 border border-amber-200 hover:bg-amber-100 transition-colors"
                            title="Not registered — click to enroll"
                          >
                            <Fingerprint className="h-3 w-3" />
                            Not registered
                          </button>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ${
                        t.is_active
                          ? 'bg-green-50 text-green-700 border border-green-200'
                          : 'bg-gray-100 text-gray-500 border border-gray-200'
                      }`}>
                        {t.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    {/* Actions */}
                    {isAdminOrManager && (
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 justify-end" onClick={e => e.stopPropagation()}>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            title="Edit trainer"
                            onClick={(e) => openEdit(t, e)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          {isAdmin && t.is_active && (
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
                              title="Deactivate trainer"
                              onClick={(e) => openDeactivate(t, e)}>
                              <UserX className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Footer count */}
        {!isLoading && allTrainers.length > 0 && (
          <div className="px-4 py-2.5 border-t bg-muted/20 text-xs text-muted-foreground">
            Showing {trainers.length} of {allTrainers.length} trainers
            {' · '}
            {allTrainers.filter(t => t.is_active).length} active
          </div>
        )}
      </Card>

      {/* Deactivate Confirm Modal */}
      <ConfirmModal
        isOpen={deactivateTarget !== null}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => deactivateTarget && deactivateMutation.mutate(deactivateTarget.id)}
        title="Deactivate Trainer"
        description={`Are you sure you want to deactivate ${deactivateTarget?.user?.first_name ?? ''} ${deactivateTarget?.user?.last_name ?? ''}? They will no longer be able to take new clients or classes.`}
        confirmLabel="Deactivate"
        variant="destructive"
        isLoading={deactivateMutation.isPending}
      />

      {/* Link Device Modal */}
      {linkDeviceOpen && trainerToLink && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => { setLinkDeviceOpen(false); setTrainerToLink(null); setEnrollPending(false); setEnrollDeviceId(null); setUnlinkConfirmOpen(false) }}>
          <div className="bg-background rounded-xl shadow-2xl p-6 w-full max-w-sm mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-full bg-teal-100 dark:bg-teal-900/30">
                <Fingerprint className="h-5 w-5 text-teal-600 dark:text-teal-400" />
              </div>
              <div>
                <h2 className="font-semibold text-base">Link Biometric Device</h2>
                <p className="text-sm text-muted-foreground">{trainerToLink.user?.first_name} {trainerToLink.user?.last_name}</p>
              </div>
            </div>

            {enrollPending ? (
              <div className="mb-4 flex items-center gap-2 rounded-lg bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 px-3 py-2.5">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-purple-500" />
                </span>
                <p className="text-sm text-purple-700 dark:text-purple-300">
                  Enrollment in progress — ask trainer to place finger on device (ID: {enrollDeviceId})
                </p>
              </div>
            ) : scannedName ? (
              <div className="mb-4 flex items-center gap-2 rounded-lg bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-800 px-3 py-2.5">
                <CheckCircle2 className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <p className="text-sm text-teal-700 dark:text-teal-300">
                  Scan detected: <span className="font-medium">{scannedName}</span>
                </p>
              </div>
            ) : (
              <div className="mb-4 flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700 px-3 py-2.5">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-teal-500" />
                </span>
                <p className="text-sm text-muted-foreground">Waiting for scan… ask the trainer to scan their finger</p>
              </div>
            )}

            <div className="mb-4">
              <Label htmlFor="trainer-device-user-id" className="text-sm font-medium mb-1.5 block">Device User ID</Label>
              <Input
                id="trainer-device-user-id"
                value={linkDeviceInput}
                onChange={e => { setLinkDeviceInput(e.target.value); setScannedName(null) }}
                placeholder="e.g. 1638"
                className="font-mono"
                autoFocus
                onKeyDown={e => { if (e.key === 'Enter') linkDeviceMutation.mutate({ id: trainerToLink.id, deviceUserId: linkDeviceInput.trim() }) }}
              />
              {trainerToLink.device_user_id && (
                <p className="text-xs text-muted-foreground mt-1.5">
                  Currently linked to: <span className="font-mono text-teal-600 dark:text-teal-400">{trainerToLink.device_user_id}</span>
                </p>
              )}
            </div>
            {!trainerToLink.device_user_id && !enrollPending && (
              <div className="mb-4">
                <Button variant="outline" className="w-full border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400 dark:hover:bg-amber-900/20"
                  onClick={() => {
                    membersApi.requestEnroll('trainer', trainerToLink.id).then(res => {
                      setEnrollDeviceId(res.device_user_id)
                      setEnrollPending(true)
                    }).catch(() => toast.error('Failed to start enrollment'))
                  }}>
                  <Fingerprint className="h-4 w-4 mr-2" /> Register New Fingerprint
                </Button>
              </div>
            )}

            {unlinkConfirmOpen && (
              <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/5 p-3 space-y-2">
                <p className="text-sm font-medium text-destructive">How do you want to unlink?</p>
                <p className="text-xs text-muted-foreground">Removes from StayFit only, or also removes the user slot from the device. The fingerprint itself must be manually deleted from the device if needed.</p>
                <div className="flex gap-2 pt-1">
                  <Button size="sm" variant="outline" className="flex-1 text-xs"
                    disabled={linkDeviceMutation.isPending}
                    onClick={() => { setUnlinkConfirmOpen(false); linkDeviceMutation.mutate({ id: trainerToLink.id, deviceUserId: '' }) }}>
                    StayFit only
                  </Button>
                  <Button size="sm" variant="destructive" className="flex-1 text-xs"
                    disabled={linkDeviceMutation.isPending}
                    onClick={() => { setUnlinkConfirmOpen(false); membersApi.deleteDeviceUser(trainerToLink.device_user_id!).catch(() => {}); linkDeviceMutation.mutate({ id: trainerToLink.id, deviceUserId: '' }) }}>
                    StayFit + Device slot
                  </Button>
                  <Button size="sm" variant="ghost" className="text-xs px-2"
                    onClick={() => setUnlinkConfirmOpen(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => { setLinkDeviceOpen(false); setTrainerToLink(null); setEnrollPending(false); setEnrollDeviceId(null); setUnlinkConfirmOpen(false) }}>
                Cancel
              </Button>
              {trainerToLink.device_user_id && !unlinkConfirmOpen && (
                <Button variant="ghost" className="text-destructive hover:text-destructive"
                  disabled={linkDeviceMutation.isPending}
                  onClick={() => setUnlinkConfirmOpen(true)}>
                  <Unlink className="h-4 w-4 mr-1" /> Unlink
                </Button>
              )}
              <Button className="flex-1 bg-teal-600 hover:bg-teal-700 text-white"
                disabled={linkDeviceMutation.isPending || !linkDeviceInput.trim()}
                onClick={() => linkDeviceMutation.mutate({ id: trainerToLink.id, deviceUserId: linkDeviceInput.trim() })}>
                {linkDeviceMutation.isPending ? 'Saving…' : <><Link className="h-4 w-4 mr-1" /> Link</>}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
