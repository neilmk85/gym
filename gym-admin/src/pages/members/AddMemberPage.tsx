import React, { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useValidatedForm } from '@/hooks/useValidatedForm'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/shared/PhoneInput'
import { Label } from '@/components/ui/label'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { membersApi } from '@/api/members.api'
import { facilitiesApi } from '@/api/facilities.api'
import { plansApi } from '@/api/plans.api'
import { classesApi } from '@/api/classes.api'
import type { ApiError } from '@/api/client'
import { subscriptionsApi } from '@/api/subscriptions.api'
import { bookingsApi } from '@/api/bookings.api'
import { dayPassesApi } from '@/api/day-passes.api'
import { QUERY_KEYS } from '@/lib/constants'
import { formatCurrency, formatDate } from '@/lib/utils'
import type { Facility } from '@/types/facility.types'
import type { Plan } from '@/types/plan.types'
import type { GymClass } from '@/types/class.types'
import {
  UserPlus, ArrowLeft, User, Mail, Phone,
  Calendar, Users, Building2, Shield, Ticket,
  CreditCard, Dumbbell, Check, ChevronRight,
  Clock, Star, Activity, Heart, Camera, X, Banknote, Fingerprint,
} from 'lucide-react'
import { paymentsApi } from '@/api/payments.api'

// ─── Schema ───────────────────────────────────────────────────────────────────

const memberSchema = z.object({
  first_name:    z.string().min(1, 'First name is required'),
  last_name:     z.string().min(1, 'Last name is required'),
  email:         z.string().email('Enter a valid email').or(z.literal('')).optional(),
  phone:         z.string().min(7, 'Phone is required'),
  date_of_birth: z.string().optional(),
  gender:        z.enum(['male', 'female', 'other'], { error: 'Gender is required' }),
  facility_id:   z.coerce.number().min(1, 'Facility is required'),
  height_cm:     z.coerce.number().int().positive().optional().or(z.literal('')),
  weight_kg:     z.coerce.number().positive().optional().or(z.literal('')),
  blood_group:   z.string().optional(),
  fitness_goal:  z.string().optional(),
  emergency_contact_name:         z.string().optional(),
  emergency_contact_phone:        z.string().optional(),
  emergency_contact_relationship: z.string().optional(),
  member_notes:  z.string().optional(),
  batch_time:    z.string().optional(),
})

type ExtraMember = { first_name: string; last_name: string; phone: string; dob: string }

const dayPassSchema = z.object({
  guest_name:    z.string().min(1, 'Guest name is required'),
  guest_email:   z.string().email('Enter a valid email').or(z.literal('')).optional(),
  guest_phone:   z.string().min(7, 'Phone is required'),
  guest_city:    z.string().optional(),
  guest_dob:     z.string().optional(),
  facility_id:   z.coerce.number().min(1, 'Facility is required'),
  activity_type: z.string().min(1, 'Activity is required'),
  pass_date:     z.string().min(1, 'Pass date is required'),
  price:         z.coerce.number().min(0),
  notes:         z.string().optional(),
})

type MemberFormValues  = z.infer<typeof memberSchema>
type MemberMutationInput = MemberFormValues & { _amountPaid?: number; _paymentMode?: string }
type DayPassFormValues = z.infer<typeof dayPassSchema>

// ─── Constants ────────────────────────────────────────────────────────────────

const ACTIVITY_OPTIONS = [
  { value: 'gym',      label: 'Gym',      emoji: '🏋️' },
  { value: 'yoga',     label: 'Yoga',     emoji: '🧘' },
  { value: 'zumba',    label: 'Zumba',    emoji: '💃' },
  { value: 'swimming', label: 'Swimming', emoji: '🏊' },
  { value: 'crossfit', label: 'CrossFit', emoji: '⚡' },
  { value: 'cycling',  label: 'Cycling',  emoji: '🚴' },
  { value: 'aerobics', label: 'Aerobics', emoji: '🤸' },
  { value: 'pilates',  label: 'Pilates',  emoji: '🧗' },
  { value: 'boxing',   label: 'Boxing',   emoji: '🥊' },
  { value: 'other',    label: 'Other',    emoji: '🎯' },
] as const

const MEDICAL_CONDITIONS = [
  'Diabetes T2', 'Pre-diabetes', 'Hypertension', 'Thyroid (Hypo)',
  'Thyroid (Hyper)', 'PCOS/PCOD', 'Heart Disease', 'High Cholesterol',
  'Asthma', 'Fatty Liver', 'Osteoporosis', 'Sleep Apnea',
  'Depression/Anxiety', 'Recent Surgery',
]

const RELATIONSHIPS = [
  'Spouse', 'Parent', 'Child', 'Sibling', 'Relative',
  'Friend', 'Colleague', 'Guardian', 'Other',
]

const ACTIVITY_LEVELS = [
  { value: 'sedentary', label: 'Sedentary',  sub: 'Desk job, little movement' },
  { value: 'light',     label: 'Light',      sub: 'Light exercise 1–2×/week' },
  { value: 'moderate',  label: 'Moderate',   sub: 'Active 3–4×/week' },
  { value: 'active',    label: 'Active',     sub: 'Daily exercise or physical job' },
]

// ─── UI helpers ───────────────────────────────────────────────────────────────

function compressImage(file: File, maxSide = 320): Promise<string> {
  return new Promise(resolve => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width  = Math.round(img.width  * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.75))
      URL.revokeObjectURL(url)
    }
    img.src = url
  })
}

function PhotoUpload({ value, onChange, label = 'Photo' }: {
  value: string; onChange: (v: string) => void; label?: string
}) {
  const cameraRef = React.useRef<HTMLInputElement>(null)
  const uploadRef = React.useRef<HTMLInputElement>(null)
  const btnRef    = React.useRef<HTMLButtonElement>(null)
  const [showMenu, setShowMenu] = React.useState(false)
  const [menuPos, setMenuPos]   = React.useState({ top: 0, left: 0 })

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) onChange(await compressImage(file))
    e.target.value = ''
    setShowMenu(false)
  }

  return (
    <div className="flex flex-col items-center gap-2 relative">
      <button type="button" ref={btnRef} onClick={() => {
          const r = btnRef.current?.getBoundingClientRect()
          if (r) setMenuPos({ top: r.bottom + 6, left: r.left + r.width / 2 })
          setShowMenu(v => !v)
        }}
        className="relative h-20 w-20 rounded-full border-2 border-dashed border-slate-300 hover:border-[#00B4D8] overflow-hidden bg-slate-50 flex items-center justify-center transition-colors group shrink-0">
        {value
          ? <img src={value} className="h-full w-full object-cover" alt="member" />
          : <Camera className="h-7 w-7 text-slate-400 group-hover:text-[#00B4D8] transition-colors" />
        }
        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <Camera className="h-5 w-5 text-white" />
        </div>
      </button>

      {showMenu && (
        <>
          <div className="fixed inset-0 z-[9998]" onClick={() => setShowMenu(false)} />
          <div className="fixed z-[9999] bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden w-44"
            style={{ top: menuPos.top, left: menuPos.left, transform: 'translateX(-50%)' }}>
            <button type="button"
              className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-slate-700 hover:bg-cyan-50 hover:text-[#007a99] transition-colors"
              onClick={() => { setShowMenu(false); cameraRef.current?.click() }}>
              <Camera className="h-4 w-4 text-[#00B4D8]" />
              Take Photo
            </button>
            <div className="h-px bg-slate-100 mx-3" />
            <button type="button"
              className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-slate-700 hover:bg-cyan-50 hover:text-[#007a99] transition-colors"
              onClick={() => { setShowMenu(false); uploadRef.current?.click() }}>
              <svg className="h-4 w-4 text-[#00B4D8]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M16 10l-4-4-4 4M12 6v10" />
              </svg>
              Upload from Device
            </button>
          </div>
        </>
      )}

      {value && (
        <button type="button" onClick={() => onChange('')}
          className="flex items-center gap-1 text-[11px] text-red-400 hover:text-red-600 font-medium">
          <X className="h-3 w-3" /> Remove
        </button>
      )}
      {!value && <span className="text-[11px] text-slate-400">{label}</span>}

      {/* camera capture */}
      <input ref={cameraRef} type="file" accept="image/*" capture="user" className="hidden" onChange={handleFile} />
      {/* gallery / file picker */}
      <input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  )
}

function SectionHeader({ num, icon, title, subtitle, className = 'mb-5' }: {
  num: number; icon: React.ReactNode; title: string; subtitle?: string; className?: string
}) {
  return (
    <div className={`flex items-center gap-3 ${className ?? 'mb-6'}`}>
      <div className="h-7 w-7 rounded-full bg-[#00B4D8] flex items-center justify-center shrink-0 text-xs font-bold text-white shadow-sm">
        {num}
      </div>
      <div>
        <h3 className="text-base font-semibold text-[#1a1a2e] tracking-wide">{title}</h3>
        {subtitle && <p className="text-xs text-slate-400 mt-0.5 tracking-wide">{subtitle}</p>}
      </div>
    </div>
  )
}

function Field({ label, required, error, children }: {
  label: string; required?: boolean; error?: string; children: React.ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
        {label}{required && <span className="text-destructive ml-0.5">*</span>}
      </Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function Divider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 my-6">
      <div className="flex-1 h-px bg-slate-200" />
      <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest px-1">{label}</span>
      <div className="flex-1 h-px bg-slate-200" />
    </div>
  )
}

function toHeightCm(unit: 'cm' | 'in' | 'ft', cm: string, inches: string, ft: string, ftIn: string): number | undefined {
  if (unit === 'cm') {
    const v = parseFloat(cm)
    return isNaN(v) || v <= 0 ? undefined : Math.round(v)
  }
  if (unit === 'in') {
    const v = parseFloat(inches)
    return isNaN(v) || v <= 0 ? undefined : Math.round(v * 2.54)
  }
  if (unit === 'ft') {
    const f = parseFloat(ft) || 0
    const i = parseFloat(ftIn) || 0
    const totalIn = f * 12 + i
    return totalIn <= 0 ? undefined : Math.round(totalIn * 2.54)
  }
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AddMemberPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const location = useLocation()
  const prefill = (location.state as { from_enquiry?: { name?: string; phone?: string; email?: string } } | null)?.from_enquiry
  const [mode, setMode] = useState<'membership' | 'daypass'>('membership')
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null)
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>([])
  const [apiStep, setApiStep] = useState<'creating' | 'subscription' | 'classes' | 'done'>('creating')
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10))
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount')
  const [discountValue, setDiscountValue] = useState('')

  // Health profile state
  const [selectedConditions, setSelectedConditions] = useState<string[]>([])
  const [injuries, setInjuries] = useState('')
  const [medications, setMedications] = useState('')
  const [activityLevel, setActivityLevel] = useState('')

  // Height unit state
  const [heightUnit, setHeightUnit] = useState<'cm' | 'in' | 'ft'>('cm')
  const [heightIn, setHeightIn]     = useState('')
  const [heightFt, setHeightFt]     = useState('')
  const [heightFtIn, setHeightFtIn] = useState('')

  // Photos
  const [primaryPhoto, setPrimaryPhoto] = useState('')
  const [partnerPhoto, setPartnerPhoto] = useState('')
  const [groupPhotos, setGroupPhotos] = useState<string[]>([''])

  // Enrollment type
  const [enrollmentType, setEnrollmentType] = useState<'individual' | 'couple' | 'group'>('individual')
  const emptyMember = (): ExtraMember => ({ first_name: '', last_name: '', phone: '', dob: '' })
  const [partner, setPartner] = useState<ExtraMember & { anniversary: string }>(
    { first_name: '', last_name: '', phone: '', dob: '', anniversary: '' }
  )
  const [groupMembers, setGroupMembers] = useState<ExtraMember[]>([emptyMember()])

  // Weight unit state
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lbs'>('kg')
  const [weightLbs, setWeightLbs]   = useState('')

  // Payment confirmation dialog
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false)
  const [pendingFormData, setPendingFormData]     = useState<MemberMutationInput | null>(null)
  const [amountPaid, setAmountPaid]               = useState('')
  const [paymentMode, setPaymentMode]             = useState<'cash'|'upi'|'card'|'bank_transfer'|'cheque'|'other'>('cash')

  // Registration success modal
  type RegistrationResult = {
    memberName: string; memberCode: string; phone: string
    planName: string; planPrice: number
    amountPaid: number; paymentMode: string
    startDate: string; endDate: string | null
    enrollmentType: string
    memberId: number
  }
  const [registrationResult, setRegistrationResult] = useState<RegistrationResult | null>(null)

  // Biometric enrollment state (used in success modal)
  const [enrollPending, setEnrollPending]       = useState(false)
  const [enrollDeviceId, setEnrollDeviceId]     = useState<string | null>(null)
  const [enrollStartedAt, setEnrollStartedAt]   = useState<number | null>(null)
  const [enrollStep, setEnrollStep]             = useState(0)
  const [enrollDone, setEnrollDone]             = useState(false)
  const [enrolledDeviceUserId, setEnrolledDeviceUserId] = useState<string | null>(null)

  // ── Forms (must be declared before any .watch() calls in queries section) ─

  const [prefillFirst, prefillLast] = prefill?.name
    ? prefill.name.trim().split(/\s+(.+)/)
    : ['', '']

  const memberForm = useValidatedForm<MemberFormValues>({
    resolver: zodResolver(memberSchema),
    defaultValues: {
      phone: prefill?.phone ?? '',
      email: prefill?.email ?? '',
      first_name: prefillFirst ?? '',
      last_name: prefillLast ?? '',
      gender: 'male',
      emergency_contact_phone: '',
    },
  })
  const dayPassForm = useValidatedForm<DayPassFormValues>({
    resolver: zodResolver(dayPassSchema),
    defaultValues: { price: 0, pass_date: new Date().toISOString().slice(0, 10), activity_type: '', guest_phone: '' },
  })

  // ── Queries ───────────────────────────────────────────────────────────────

  const { data: facilitiesData } = useQuery({
    queryKey: QUERY_KEYS.facilities,
    queryFn: () => facilitiesApi.list(),
  })
  const facilities: Facility[] = (facilitiesData as { facilities?: Facility[] })?.facilities ?? []

  // Default facility_id to the first facility once loaded
  useEffect(() => {
    if (facilities.length > 0 && !memberForm.getValues('facility_id')) {
      memberForm.setValue('facility_id', facilities[0].id, { shouldValidate: false })
    }
  }, [facilities])

  const { data: plansData } = useQuery({
    queryKey: QUERY_KEYS.plans,
    queryFn: () => plansApi.list(true),
    enabled: mode === 'membership',
  })
  const allPlans: Plan[] = (plansData as { plans?: Plan[] })?.plans ?? []
  const memberGender = memberForm.watch('gender')
  const plans = allPlans.filter(p => {
    const cat = p.member_category ?? 'individual'
    if (cat !== enrollmentType) return false
    if (!p.gender || p.gender === 'any') return true
    if (memberGender === 'male' && p.gender === 'male') return true
    if (memberGender === 'female' && p.gender === 'female') return true
    if (!memberGender) return true
    return false
  })

  const classFacilityId = Number(memberForm.watch('facility_id')) || 0
  const { data: classesData } = useQuery({
    queryKey: ['classes-upcoming', classFacilityId],
    queryFn: () => classesApi.upcoming(classFacilityId),
    enabled: mode === 'membership' && classFacilityId > 0,
  })
  const upcomingClasses: GymClass[] = classesData?.classes ?? []
  // A class belongs to one facility, so picks don't carry over to another
  useEffect(() => { setSelectedClassIds([]) }, [classFacilityId])

  // ── Mutations ─────────────────────────────────────────────────────────────

  const genPass = () => `Gym@${Math.random().toString(36).slice(2, 8)}${Math.floor(10 + Math.random() * 90)}`

  const memberMutation = useMutation({
    mutationFn: async (data: MemberMutationInput) => {
      setApiStep('creating')
      const facilityId = Number(data.facility_id)
      const computedHeight = toHeightCm(heightUnit, String(data.height_cm ?? ''), heightIn, heightFt, heightFtIn)
      const computedWeight = weightUnit === 'lbs'
        ? (() => { const lbs = parseFloat(weightLbs); return (!isNaN(lbs) && lbs > 0) ? Math.round(lbs * 0.453592 * 10) / 10 : undefined })()
        : (data.weight_kg ? Number(data.weight_kg) : undefined)
      const genderMap: Record<string, string> = { male: 'M', female: 'F', other: 'Other' }

      // ── Create primary member ──────────────────────────────────────────────
      const primary = await membersApi.create({ ...data, facility_id: facilityId, password: genPass() })
      const primaryId = (primary as { id: number }).id

      const hasHealth = selectedConditions.length > 0 || injuries || medications || activityLevel
      const primaryUpdate: Record<string, unknown> = {}
      if (data.date_of_birth)                  primaryUpdate.date_of_birth = data.date_of_birth
      if (data.gender)                          primaryUpdate.gender = genderMap[data.gender] ?? data.gender
      if (computedHeight)                       primaryUpdate.height_cm = computedHeight
      if (computedWeight)                       primaryUpdate.weight_kg = computedWeight
      if (data.emergency_contact_name)          primaryUpdate.emergency_contact_name = data.emergency_contact_name
      if (data.emergency_contact_phone)         primaryUpdate.emergency_contact_phone = data.emergency_contact_phone
      if (data.emergency_contact_relationship)  primaryUpdate.emergency_contact_relationship = data.emergency_contact_relationship
      if (data.member_notes)                    primaryUpdate.member_notes = data.member_notes
      if (data.batch_time)                      primaryUpdate.batch_time = data.batch_time
      if (data.blood_group)                     primaryUpdate.blood_group = data.blood_group
      if (data.fitness_goal)                    primaryUpdate.fitness_goal = data.fitness_goal
      if (hasHealth) primaryUpdate.health_declaration = {
        conditions: selectedConditions, injuries: injuries || undefined,
        medications: medications || undefined, activity_level: activityLevel || undefined,
      }
      if (primaryPhoto) primaryUpdate.profile_photo_url = primaryPhoto
      if (enrollmentType === 'couple' && partner.anniversary) {
        primaryUpdate.member_notes = [data.member_notes, `Anniversary: ${partner.anniversary}`].filter(Boolean).join(' | ')
      }
      if (Object.keys(primaryUpdate).length > 0) {
        try { await membersApi.update(primaryId, primaryUpdate) } catch { /* non-critical */ }
      }

      // ── Create extra members (couple / group) ─────────────────────────────
      const extraIds: number[] = []
      const extras: ExtraMember[] = enrollmentType === 'couple'
        ? [{ first_name: partner.first_name, last_name: partner.last_name, phone: partner.phone, dob: partner.dob }]
        : enrollmentType === 'group' ? groupMembers.filter(m => m.first_name.trim()) : []

      for (let i = 0; i < extras.length; i++) {
        const m = extras[i]
        try {
          const created = await membersApi.create({
            first_name: m.first_name, last_name: m.last_name,
            phone: m.phone, email: `member-${Date.now()}@placeholder.local`,
            facility_id: facilityId, password: genPass(),
          })
          const extraId = (created as { id: number }).id
          const extraPhoto = enrollmentType === 'couple' ? partnerPhoto : (groupPhotos[i] ?? '')
          const extraUpdate: Record<string, unknown> = {}
          if (m.dob) extraUpdate.date_of_birth = m.dob
          if (extraPhoto) extraUpdate.profile_photo_url = extraPhoto
          if (Object.keys(extraUpdate).length > 0) {
            try { await membersApi.update(extraId, extraUpdate) } catch { /* non-critical */ }
          }
          extraIds.push(extraId)
        } catch { toast.warning(`Could not create member: ${m.first_name} ${m.last_name}`) }
      }

      // ── Create subscriptions ──────────────────────────────────────────────
      let primarySubId: number | undefined
      if (selectedPlanId) {
        setApiStep('subscription')

        const subBase: Record<string, unknown> = {
          plan_id: selectedPlanId,
          start_date: startDate || undefined,
          manual_discount_amount: discountAmount > 0 ? discountAmount : undefined,
        }

        if (enrollmentType === 'individual') {
          try {
            const sub = await subscriptionsApi.create({ ...subBase, member_id: primaryId })
            primarySubId = (sub as { id: number }).id
          } catch { toast.warning('Member created but subscription failed') }

        } else if (enrollmentType === 'couple' && extraIds.length > 0) {
          const partnerId = extraIds[0]
          try {
            const sub = await subscriptionsApi.create({ ...subBase, member_id: primaryId, partner_member_id: partnerId })
            primarySubId = (sub as { id: number }).id
          } catch { toast.warning('Primary member subscription failed') }
          try {
            await subscriptionsApi.create({ ...subBase, member_id: partnerId, partner_member_id: primaryId })
          } catch { toast.warning('Partner subscription failed') }

        } else if (enrollmentType === 'group') {
          try {
            const sub = await subscriptionsApi.create({ ...subBase, member_id: primaryId, group_leader_sub: true })
            primarySubId = (sub as { id: number }).id
          } catch { toast.warning('Primary member subscription failed') }
          for (const extraId of extraIds) {
            try {
              await subscriptionsApi.create({ ...subBase, member_id: extraId, group_sub_id: primarySubId })
            } catch { /* skip */ }
          }
        }

        // ── Record payment ──────────────────────────────────────────────────
        const paidAmt = data._amountPaid ?? 0
        if (paidAmt > 0 && data._paymentMode) {
          try {
            await paymentsApi.record({
              member_id:      primaryId,
              subscription_id: primarySubId,
              amount:         paidAmt,
              payment_method: data._paymentMode,
              notes:          `Registration payment`,
            })
          } catch { toast.warning('Member registered but payment record failed') }
        }
      }

      if (selectedClassIds.length > 0) {
        setApiStep('classes')
        // The member is already registered, so a refused booking is reported, not thrown
        const refused: string[] = []
        for (const classId of selectedClassIds) {
          try {
            await bookingsApi.book(primaryId, classId)
          } catch (err) {
            const name = upcomingClasses.find(c => c.id === classId)?.name ?? 'Class'
            // The server's own line for BKG_011 ("Please upgrade your plan") doesn't say what is wrong
            const { code, message } = err as ApiError
            refused.push(`${name}: ${code === 'BKG_011' ? 'the plan does not include group classes' : message}`)
          }
        }
        if (refused.length > 0) {
          toast.warning(`Member registered. ${refused.length === 1 ? '1 class was' : `${refused.length} classes were`} not booked`, {
            description: refused.join(' · '),
            duration: 15000,
          })
        }
      }

      setApiStep('done')
      return primary
    },
    onSuccess: (data, variables) => {
      const memberResp = data as { member_code?: string; id: number }
      setRegistrationResult({
        memberName:    `${variables.first_name} ${variables.last_name}`,
        memberCode:    memberResp.member_code ?? '',
        phone:         variables.phone,
        planName:      selectedPlan?.name ?? '',
        planPrice:     selectedPlan?.price_amount ?? 0,
        amountPaid:    variables._amountPaid ?? 0,
        paymentMode:   variables._paymentMode ?? 'cash',
        startDate,
        endDate:       computedEndDate,
        enrollmentType,
        memberId:      memberResp.id,
      })
    },
    onError: (err: Error) => {
      const apiErr = err as { details?: string; message?: string }
      toast.error(apiErr.details || apiErr.message || 'Failed to register member')
    },
  })

  const dayPassMutation = useMutation({
    mutationFn: (data: DayPassFormValues) => {
      const passDate  = data.pass_date
      const extraInfo = [
        data.activity_type ? `Activity: ${ACTIVITY_OPTIONS.find(a => a.value === data.activity_type)?.label ?? data.activity_type}` : '',
        data.guest_dob  ? `DOB: ${data.guest_dob}` : '',
        data.guest_city ? `City: ${data.guest_city}` : '',
        data.notes ?? '',
      ].filter(Boolean).join(' | ')

      return dayPassesApi.create({
        facility_id: Number(data.facility_id),
        guest_name:  data.guest_name,
        guest_email: data.guest_email || undefined,
        guest_phone: data.guest_phone || undefined,
        pass_date:   passDate,
        valid_from:  `${passDate}T00:00:00Z`,
        valid_until: `${passDate}T23:59:59Z`,
        price:       Number(data.price),
        notes:       extraInfo || undefined,
      })
    },
    onSuccess: () => {
      toast.success('Day pass issued successfully!')
      navigate('/day-passes')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to issue day pass'),
  })

  const toggleClass     = (id: number) =>
    setSelectedClassIds(prev => prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id])
  const toggleCondition = (c: string) =>
    setSelectedConditions(prev => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c])

  // ── Biometric enrollment (success modal) ─────────────────────────────────
  const { data: enrollStatus } = useQuery({
    queryKey: ['biometric-enroll-status'],
    queryFn: () => membersApi.getEnrollStatus(),
    refetchInterval: enrollPending ? 2000 : false,
    enabled: enrollPending,
  })

  useEffect(() => {
    if (!enrollPending || !enrollStatus) return
    if (enrollStatus.status === 'done') {
      if (enrollStatus.success && enrollStatus.device_user_id) {
        setEnrollPending(false)
        setEnrollDone(true)
        setEnrolledDeviceUserId(enrollStatus.device_user_id)
        // Save device_user_id to the newly registered member
        if (registrationResult?.memberId) {
          membersApi.linkDevice(registrationResult.memberId, enrollStatus.device_user_id)
            .then(() => toast.success('Fingerprint registered and linked!'))
            .catch(() => toast.warning('Fingerprint registered but linking failed — link manually from member profile'))
        }
      } else {
        setEnrollPending(false)
        toast.error('Enrollment failed — please try again or link from the member profile')
      }
    }
  }, [enrollStatus, enrollPending, registrationResult])

  useEffect(() => {
    if (!enrollPending || !enrollStartedAt) return
    const interval = setInterval(() => {
      const elapsed = (Date.now() - enrollStartedAt) / 1000
      if      (elapsed < 6)  setEnrollStep(0)
      else if (elapsed < 11) setEnrollStep(1)
      else if (elapsed < 16) setEnrollStep(2)
      else                   setEnrollStep(3)
    }, 500)
    return () => clearInterval(interval)
  }, [enrollPending, enrollStartedAt])

  const startEnroll = async () => {
    if (!registrationResult?.memberId) return
    try {
      const res = await membersApi.requestEnroll('member', registrationResult.memberId)
      setEnrollDeviceId(res.device_user_id)
      setEnrollPending(true)
      setEnrollStartedAt(Date.now())
      setEnrollStep(0)
    } catch {
      toast.error('Failed to start enrollment. Is the biometric device online?')
    }
  }

  const isLoading = memberMutation.isPending || dayPassMutation.isPending

  // ── Plan helpers ──────────────────────────────────────────────────────────
  const selectedPlan = plans.find(p => p.id === selectedPlanId) ?? null

  const computedEndDate = (() => {
    if (!selectedPlan || !startDate) return null
    const d = new Date(startDate)
    d.setDate(d.getDate() + selectedPlan.billing_period_days)
    return d.toISOString().slice(0, 10)
  })()

  const discountAmount = (() => {
    if (!selectedPlan || !discountValue) return 0
    const v = parseFloat(discountValue) || 0
    if (discountType === 'percent') return Math.round((selectedPlan.price_amount * v) / 100 * 100) / 100
    return v
  })()

  const finalPrice = selectedPlan ? Math.max(0, selectedPlan.price_amount - discountAmount) : 0

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col">

      {/* Header — edge-to-edge, breaks out of shell padding */}
      <div className="shrink-0 -mx-6 -mt-6 px-8 pt-8 pb-6"
        style={{ background: 'linear-gradient(to bottom, #d0f5fb 0%, #e8f9fc 35%, #f4fbfd 60%, rgba(255,255,255,0) 100%)' }}>
        <button onClick={() => navigate('/members')}
          className="mb-3 flex items-center gap-1 text-sm font-medium text-[#00B4D8] hover:text-[#007a99] transition-colors">
          <ArrowLeft className="h-4 w-4" /> Members
        </button>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-cyan-500 flex items-center justify-center text-white shadow-sm border border-[#00B4D8]/30">
              {mode === 'membership' ? <UserPlus className="h-5 w-5" /> : <Ticket className="h-5 w-5" />}
            </div>
            <div>
              <h1 className="text-[1.75rem] font-semibold tracking-wide text-[#1a1a2e] leading-tight">
                {mode === 'membership' ? 'Add New Member' : 'Issue Day Pass'}
              </h1>
              <p className="text-sm text-slate-500 mt-0.5 tracking-wide">
                {mode === 'membership'
                  ? 'Fill required fields — health and body details are optional'
                  : 'Grant a guest single-day access to the facility'}
              </p>
            </div>
          </div>
          {/* Mode toggle */}
          <div className="inline-flex items-center bg-white/60 border border-white/80 rounded-xl p-1 gap-1 shadow-sm">
            <button onClick={() => setMode('membership')}
              className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all ${mode === 'membership' ? 'text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              style={mode === 'membership' ? { background: 'linear-gradient(135deg, #00B4D8 0%, #0ea5e9 50%, #a78bfa 100%)' } : {}}>
              <UserPlus className="h-4 w-4" /> Full Membership
            </button>
            <button onClick={() => setMode('daypass')}
              className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all ${mode === 'daypass' ? 'text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              style={mode === 'daypass' ? { background: 'linear-gradient(135deg, #00B4D8 0%, #0ea5e9 50%, #a78bfa 100%)' } : {}}>
              <Ticket className="h-4 w-4" /> Day Pass
            </button>
          </div>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="flex-1 px-8 py-6 w-full">

        {/* ════════ MEMBERSHIP FORM ════════ */}
        {mode === 'membership' && (
          <form onSubmit={memberForm.handleSubmit((d) => {
            if (!selectedPlanId) {
              toast.error('Please select a subscription plan before registering')
              document.getElementById('plan-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              return
            }
            setPendingFormData(d)
            setAmountPaid(String(finalPrice > 0 ? finalPrice : (selectedPlan?.price_amount ?? '')))
            setPaymentMode('cash')
            setPaymentDialogOpen(true)
          })}>

            {/* ── Section 1: Personal & Account ── */}
            <Card className="border-0 border-l-2 border-l-[#00B4D8] shadow-[0_4px_24px_rgba(0,0,0,0.08)] mb-6 rounded-xl">
              <CardContent className="p-7">
                <div className="flex items-center justify-between mb-7">
                  <SectionHeader num={1} icon={<User className="h-4 w-4" />} title="Personal & Account" subtitle="Required to create the member account" className="" />
                  <div className="inline-flex items-center bg-slate-100 rounded-xl p-1 gap-1 ml-8 shrink-0">
                    {([
                      { value: 'individual', label: 'Individual', icon: <User className="h-3.5 w-3.5" /> },
                      { value: 'couple',     label: 'Couple',     icon: <Heart className="h-3.5 w-3.5" /> },
                      { value: 'group',      label: 'Group',      icon: <Users className="h-3.5 w-3.5" /> },
                    ] as const).map(opt => (
                      <button key={opt.value} type="button" onClick={() => setEnrollmentType(opt.value)}
                        className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all ${enrollmentType === opt.value ? 'bg-[#00B4D8] text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                        {opt.icon} {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-start gap-6">
                  <PhotoUpload value={primaryPhoto} onChange={setPrimaryPhoto} label={enrollmentType === 'individual' ? 'Photo' : 'Member 1'} />
                  <div className="flex-1 min-w-0 grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                    <Field label="First Name" required error={memberForm.formState.errors.first_name?.message}>
                      <Input {...memberForm.register('first_name')} placeholder="Jane" className="h-10" />
                    </Field>
                    <Field label="Last Name" required error={memberForm.formState.errors.last_name?.message}>
                      <Input {...memberForm.register('last_name')} placeholder="Doe" className="h-10" />
                    </Field>
                    <Field label="Email" error={memberForm.formState.errors.email?.message}>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input type="email" {...memberForm.register('email')} placeholder="jane@example.com" className="h-10 pl-9" />
                      </div>
                    </Field>
                    <Field label="Phone" required error={memberForm.formState.errors.phone?.message}>
                      <PhoneInput {...memberForm.register('phone')} className="h-10" />
                    </Field>
                    <Field label={enrollmentType === 'individual' ? 'Date of Birth' : 'Member 1 DOB'} error={memberForm.formState.errors.date_of_birth?.message}>
                      <Input type="date" {...memberForm.register('date_of_birth')} className="h-10" />
                    </Field>
                    <Field label="Gender" required error={memberForm.formState.errors.gender?.message}>
                      <Select value={memberForm.watch('gender') ?? ''} onValueChange={v => memberForm.setValue('gender', v as 'male'|'female'|'other', { shouldValidate: true })}>
                        <SelectTrigger className="h-10 w-full">
                          <SelectValue placeholder="Select…" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="male">Male</SelectItem>
                          <SelectItem value="female">Female</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Facility" required error={memberForm.formState.errors.facility_id?.message}>
                      <Select value={String(memberForm.watch('facility_id') ?? '')} onValueChange={v => memberForm.setValue('facility_id', Number(v), { shouldValidate: true })}>
                        <SelectTrigger className="h-10 w-full">
                          <SelectValue placeholder="Select…" />
                        </SelectTrigger>
                        <SelectContent>
                          {facilities.map(f => <SelectItem key={f.id} value={String(f.id)}>{f.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                </div>

                {/* Couple — partner details */}
                {enrollmentType === 'couple' && (
                  <div className="mt-5 p-4 rounded-xl bg-rose-50 border border-rose-100">
                    <p className="text-xs font-bold text-rose-600 uppercase tracking-wide mb-4 flex items-center gap-1.5">
                      <Heart className="h-3.5 w-3.5" /> Partner Details
                    </p>
                    <div className="flex items-start gap-6">
                      <PhotoUpload value={partnerPhoto} onChange={setPartnerPhoto} label="Member 2" />
                      <div className="flex-1 min-w-0 grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                        <Field label="First Name" required>
                          <Input value={partner.first_name} onChange={e => setPartner(p => ({ ...p, first_name: e.target.value }))} placeholder="Partner first name" className="h-10" />
                        </Field>
                        <Field label="Last Name" required>
                          <Input value={partner.last_name} onChange={e => setPartner(p => ({ ...p, last_name: e.target.value }))} placeholder="Partner last name" className="h-10" />
                        </Field>
                        <Field label="Phone" required>
                          <PhoneInput value={partner.phone} onChange={e => setPartner(p => ({ ...p, phone: (e.target as HTMLInputElement).value }))} className="h-10" />
                        </Field>
                        <Field label="Date of Birth">
                          <Input type="date" value={partner.dob} onChange={e => setPartner(p => ({ ...p, dob: e.target.value }))} className="h-10" />
                        </Field>
                        <Field label="Wedding Anniversary">
                          <Input type="date" value={partner.anniversary} onChange={e => setPartner(p => ({ ...p, anniversary: e.target.value }))} className="h-10" />
                        </Field>
                      </div>
                    </div>
                  </div>
                )}

                {/* Group — additional member details */}
                {enrollmentType === 'group' && (
                  <div className="mt-5 p-4 rounded-xl bg-cyan-50 border border-cyan-100">
                    <p className="text-xs font-bold text-[#007a99] uppercase tracking-wide mb-4 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" /> Additional Group Members
                    </p>
                    <div className="space-y-3">
                      {groupMembers.map((m, i) => (
                        <div key={i} className="flex items-start gap-4 pb-3 border-b border-cyan-100 last:border-0 last:pb-0">
                          <PhotoUpload value={groupPhotos[i] ?? ''} onChange={v => { const next = [...groupPhotos]; next[i] = v; setGroupPhotos(next) }} label={`Member ${i + 2}`} />
                          <div className="flex-1 min-w-0 grid grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                            <Field label={`Member ${i + 2} — First Name`} required>
                              <Input value={m.first_name} onChange={e => { const next = [...groupMembers]; next[i] = { ...next[i], first_name: e.target.value }; setGroupMembers(next) }} placeholder="First name" className="h-10" />
                            </Field>
                            <Field label="Last Name" required>
                              <Input value={m.last_name} onChange={e => { const next = [...groupMembers]; next[i] = { ...next[i], last_name: e.target.value }; setGroupMembers(next) }} placeholder="Last name" className="h-10" />
                            </Field>
                            <Field label="Phone" required>
                              <PhoneInput value={m.phone} onChange={e => { const next = [...groupMembers]; next[i] = { ...next[i], phone: (e.target as HTMLInputElement).value }; setGroupMembers(next) }} className="h-10" />
                            </Field>
                            <Field label="Date of Birth">
                              <Input type="date" value={m.dob} onChange={e => { const next = [...groupMembers]; next[i] = { ...next[i], dob: e.target.value }; setGroupMembers(next) }} className="h-10" />
                            </Field>
                          </div>
                          {groupMembers.length > 1 && (
                            <button type="button" onClick={() => { setGroupMembers(groupMembers.filter((_, j) => j !== i)); setGroupPhotos(groupPhotos.filter((_, j) => j !== i)) }}
                              className="h-10 w-10 flex items-center justify-center rounded-lg border border-red-200 text-red-400 hover:bg-red-50 self-end shrink-0">
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {groupMembers.length < 9 && (
                      <button type="button" onClick={() => { setGroupMembers([...groupMembers, emptyMember()]); setGroupPhotos([...groupPhotos, '']) }}
                        className="mt-4 text-xs font-semibold text-[#007a99] hover:text-[#005f7a] flex items-center gap-1">
                        + Add another member
                      </button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* ── Section 2: Body Stats ── */}
            <Card className="border-0 border-l-2 border-l-[#00B4D8] shadow-[0_4px_24px_rgba(0,0,0,0.08)] mb-6 rounded-xl">
              <CardContent className="p-7">
                <SectionHeader num={2} icon={<Activity className="h-4 w-4" />} title="Body Stats" subtitle="Optional — used for BMI and progress tracking" />
                <div className="flex flex-wrap gap-6">

                  {/* Height */}
                  <div className="space-y-2 min-w-[200px]">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Height</Label>
                      <div className="flex rounded-md border border-input overflow-hidden text-xs">
                        {(['cm', 'in', 'ft'] as const).map(u => (
                          <button key={u} type="button" onClick={() => setHeightUnit(u)}
                            className={`px-2.5 py-1 font-semibold transition-colors ${heightUnit === u ? 'bg-[#00B4D8] text-white' : 'bg-white text-slate-500 hover:bg-cyan-50'}`}>
                            {u === 'ft' ? 'ft/in' : u}
                          </button>
                        ))}
                      </div>
                    </div>
                    {heightUnit === 'cm' && (
                      <Input type="number" {...memberForm.register('height_cm')} placeholder="170" className="h-10" />
                    )}
                    {heightUnit === 'in' && (
                      <Input type="number" value={heightIn} onChange={e => setHeightIn(e.target.value)} placeholder="67 in" className="h-10" />
                    )}
                    {heightUnit === 'ft' && (
                      <div className="flex items-center gap-2">
                        <Input type="number" value={heightFt} onChange={e => setHeightFt(e.target.value)} placeholder="5" className="h-10 w-20 text-center" />
                        <span className="text-sm text-slate-500 font-medium">ft</span>
                        <Input type="number" value={heightFtIn} onChange={e => setHeightFtIn(e.target.value)} placeholder="7" min="0" max="11" className="h-10 w-20 text-center" />
                        <span className="text-sm text-slate-500 font-medium">in</span>
                      </div>
                    )}
                    {heightUnit !== 'cm' && (() => {
                      const preview = toHeightCm(heightUnit, '', heightIn, heightFt, heightFtIn)
                      return preview ? <p className="text-xs text-slate-400">= {preview} cm</p> : null
                    })()}
                  </div>

                  {/* Weight */}
                  <div className="space-y-2 min-w-[180px]">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Weight</Label>
                      <div className="flex rounded-md border border-input overflow-hidden text-xs">
                        {(['kg', 'lbs'] as const).map(u => (
                          <button key={u} type="button" onClick={() => setWeightUnit(u)}
                            className={`px-2.5 py-1 font-semibold transition-colors ${weightUnit === u ? 'bg-[#00B4D8] text-white' : 'bg-white text-slate-500 hover:bg-cyan-50'}`}>
                            {u}
                          </button>
                        ))}
                      </div>
                    </div>
                    {weightUnit === 'kg'
                      ? <Input type="number" step="0.1" {...memberForm.register('weight_kg')} placeholder="68.5" className="h-10" />
                      : <Input type="number" step="0.1" value={weightLbs} onChange={e => setWeightLbs(e.target.value)} placeholder="150 lbs" className="h-10" />
                    }
                    {weightUnit === 'lbs' && (() => {
                      const lbs = parseFloat(weightLbs)
                      const kg = (!isNaN(lbs) && lbs > 0) ? Math.round(lbs * 0.453592 * 10) / 10 : null
                      return kg ? <p className="text-xs text-slate-400">= {kg} kg</p> : null
                    })()}
                  </div>

                  {/* Blood Group */}
                  <div className="space-y-2 min-w-[150px]">
                    <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Blood Group</Label>
                    <select {...memberForm.register('blood_group')}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <option value="">— Select —</option>
                      {['A+','A−','B+','B−','AB+','AB−','O+','O−'].map(g => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </div>

                  {/* Fitness Goal */}
                  <div className="space-y-2 min-w-[200px]">
                    <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Fitness Goal</Label>
                    <select {...memberForm.register('fitness_goal')}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <option value="">— Select —</option>
                      <option value="lose_weight">Lose Weight</option>
                      <option value="build_muscle">Build Muscle</option>
                      <option value="maintain_fitness">Maintain Fitness</option>
                      <option value="improve_flexibility">Improve Flexibility</option>
                      <option value="general_health">General Health</option>
                      <option value="sports_performance">Sports Performance</option>
                    </select>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* ── Section 3: Health Profile ── */}
            <Card className="border-0 border-l-2 border-l-[#00B4D8] shadow-[0_4px_24px_rgba(0,0,0,0.08)] mb-6 rounded-xl">
              <CardContent className="p-7">
                <SectionHeader num={3} icon={<Heart className="h-4 w-4" />} title="Health Profile" subtitle="Optional — helps trainers plan safe programs" />

                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Medical Conditions</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7 gap-2">
                  {MEDICAL_CONDITIONS.map(c => {
                    const active = selectedConditions.includes(c)
                    return (
                      <button key={c} type="button" onClick={() => toggleCondition(c)}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium text-left transition-all"
                        style={active
                          ? { background: 'rgba(2,125,253,0.08)', borderColor: '#027DFD', color: '#0553B1' }
                          : { background: 'white', borderColor: '#e2e8f0', color: '#64748b' }}>
                        <div className={`h-3.5 w-3.5 rounded-sm border flex items-center justify-center shrink-0 transition-all ${active ? 'bg-sky-500 border-sky-500' : 'border-slate-300'}`}>
                          {active && <Check className="h-2.5 w-2.5 text-white" />}
                        </div>
                        {c}
                      </button>
                    )
                  })}
                </div>

                <Divider label="Details" />

                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
                  <div>
                    <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Known Injuries / Pain Areas</Label>
                    <textarea value={injuries} onChange={e => setInjuries(e.target.value)} rows={3}
                      placeholder="e.g. Left knee pain, lower back stiffness…"
                      className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none" />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Current Medications</Label>
                    <textarea value={medications} onChange={e => setMedications(e.target.value)} rows={3}
                      placeholder="e.g. Metformin 500mg, Thyronorm 50mcg…"
                      className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none" />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Trainer / Internal Notes</Label>
                    <textarea {...memberForm.register('member_notes')} rows={3}
                      placeholder="Observations, preferences, goals…"
                      className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none" />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Preferred Batch Time</Label>
                    <select {...memberForm.register('batch_time')}
                      className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <option value="">— No preference —</option>
                      <option value="morning">Morning (6:00 – 8:00 AM)</option>
                      <option value="mid_morning">Mid Morning (9:00 – 11:00 AM)</option>
                      <option value="afternoon">Afternoon (11:00 AM – 1:00 PM)</option>
                      <option value="evening">Evening (5:00 – 7:00 PM)</option>
                      <option value="late_evening">Late Evening (7:00 – 9:00 PM)</option>
                      <option value="flexible">Flexible / Any time</option>
                    </select>
                  </div>
                </div>

                <Divider label="Activity Level" />

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl">
                  {ACTIVITY_LEVELS.map(a => (
                    <button key={a.value} type="button" onClick={() => setActivityLevel(a.value)}
                      className={`relative text-left rounded-xl border-2 p-3 transition-all ${activityLevel === a.value ? 'border-sky-500 bg-sky-50' : 'border-border hover:border-sky-200 bg-white'}`}>
                      {activityLevel === a.value && (
                        <div className="absolute top-2 right-2 h-4 w-4 rounded-full flex items-center justify-center" className="bg-sky-500">
                          <Check className="h-2.5 w-2.5 text-white" />
                        </div>
                      )}
                      <p className={`text-sm font-semibold ${activityLevel === a.value ? 'text-sky-700' : ''}`}>{a.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{a.sub}</p>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* ── Section 4: Emergency Contact ── */}
            <Card className="border-0 border-l-2 border-l-[#00B4D8] shadow-[0_4px_24px_rgba(0,0,0,0.08)] mb-6 rounded-xl">
              <CardContent className="p-7">
                <SectionHeader num={4} icon={<Shield className="h-4 w-4" />} title="Emergency Contact" subtitle="Optional but recommended" />
                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
                  <Field label="Contact Name" error={memberForm.formState.errors.emergency_contact_name?.message}>
                    <Input {...memberForm.register('emergency_contact_name')} placeholder="Full name" className="h-10" />
                  </Field>
                  <Field label="Phone" error={memberForm.formState.errors.emergency_contact_phone?.message}>
                    <PhoneInput {...memberForm.register('emergency_contact_phone')} className="h-10" />
                  </Field>
                  <Field label="Relationship" error={memberForm.formState.errors.emergency_contact_relationship?.message}>
                    <Select value={memberForm.watch('emergency_contact_relationship') ?? ''} onValueChange={v => memberForm.setValue('emergency_contact_relationship', v, { shouldValidate: true })}>
                      <SelectTrigger className="h-10 w-full">
                        <SelectValue placeholder="Select…" />
                      </SelectTrigger>
                      <SelectContent>
                        {RELATIONSHIPS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              </CardContent>
            </Card>

            {/* ── Section 5: Subscription Plan ── */}
            <Card id="plan-section" className="border-0 border-l-2 border-l-[#00B4D8] shadow-[0_4px_24px_rgba(0,0,0,0.08)] mb-6 rounded-xl">
              <CardContent className="p-7">
                <SectionHeader num={5} icon={<CreditCard className="h-4 w-4" />} title="Subscription Plan"
                  subtitle={`Required — showing ${enrollmentType} plans`} />
                {plans.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No active {enrollmentType} plans found. Create one or switch enrollment type.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                    {plans.map(plan => (
                      <button key={plan.id} type="button" onClick={() => setSelectedPlanId(plan.id)}
                        className={`relative text-left rounded-xl border-2 p-4 transition-all ${selectedPlanId === plan.id ? 'border-sky-500' : 'border-border hover:border-sky-200 bg-white'}`}
                        style={selectedPlanId === plan.id ? { background: 'linear-gradient(135deg, #e0f7ff 0%, #c7f0fb 40%, #d4f0ff 100%)', boxShadow: '0 2px 12px rgba(0,180,216,0.18)' } : {}}>
                        {selectedPlanId === plan.id && (
                          <div className="absolute top-3 right-3 h-5 w-5 rounded-full bg-sky-500 flex items-center justify-center">
                            <Check className="h-3 w-3 text-white" />
                          </div>
                        )}
                        <div className="flex items-center gap-2 mb-2">
                          <Star className={`h-3.5 w-3.5 ${selectedPlanId === plan.id ? 'text-sky-600 fill-sky-400' : 'text-sky-500'}`} />
                          <p className={`font-semibold text-sm truncate pr-6 ${selectedPlanId === plan.id ? 'text-sky-900' : ''}`}>{plan.name}</p>
                        </div>
                        <p className={`text-lg font-bold ${selectedPlanId === plan.id ? 'text-sky-700' : 'text-sky-700'}`}>{formatCurrency(plan.price_amount)}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Every {plan.billing_period_days} days</p>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {plan.group_class_access && <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">✓ Classes</span>}
                          {plan.gender === 'male' && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">♂ Male</span>}
                          {plan.gender === 'female' && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">♀ Female</span>}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* ── Start date only (discount moved to payment modal) ── */}
                {selectedPlanId && selectedPlan && (
                  <div className="mt-5 pt-5 border-t grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-sm">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Start Date</label>
                      <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="h-10" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">End Date</label>
                      <div className="h-10 flex items-center px-3 rounded-md border bg-slate-50 text-sm text-slate-600 font-medium">
                        {computedEndDate
                          ? new Date(computedEndDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                          : '—'}
                      </div>
                      <p className="text-[11px] text-muted-foreground">Auto-calculated · {selectedPlan.billing_period_days} days</p>
                    </div>
                  </div>
                )}

              </CardContent>
            </Card>

            {/* ── Section 6: Assign Classes ── */}
            <Card className="border-0 border-l-2 border-l-[#00B4D8] shadow-[0_4px_24px_rgba(0,0,0,0.08)] mb-6 rounded-xl">
              <CardContent className="p-7">
                <SectionHeader num={6} icon={<Dumbbell className="h-4 w-4" />} title="Assign Classes"
                  subtitle={selectedClassIds.length > 0 ? `${selectedClassIds.length} class${selectedClassIds.length > 1 ? 'es' : ''} selected` : 'Optional — upcoming classes'} />
                {upcomingClasses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No upcoming classes available.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                    {upcomingClasses.map(cls => {
                      const selected = selectedClassIds.includes(cls.id)
                      return (
                        <button key={cls.id} type="button" onClick={() => toggleClass(cls.id)}
                          className={`relative text-left rounded-xl border-2 p-4 transition-all ${selected ? 'border-sky-500 bg-sky-50' : 'border-border hover:border-sky-200 bg-white'}`}>
                          {selected && (
                            <div className="absolute top-3 right-3 h-5 w-5 rounded-full flex items-center justify-center" className="bg-sky-500">
                              <Check className="h-3 w-3 text-white" />
                            </div>
                          )}
                          <p className="font-semibold text-sm pr-6 truncate">{cls.name}</p>
                          <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-sky-100 text-sky-700 capitalize">{cls.class_type}</span>
                          <div className="flex items-center gap-1.5 mt-2 text-xs text-muted-foreground">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span className="truncate">{formatDate(cls.start_time, { year: undefined, hour: 'numeric', minute: '2-digit' })}</span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-xs text-muted-foreground">
                            <Users className="h-3 w-3 shrink-0" />
                            <span>{cls.max_capacity} spots</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Submit bar */}
            <div className="flex items-center justify-between p-5 rounded-2xl border bg-white sticky bottom-4"
              style={{ boxShadow: '0 4px 24px rgba(2,125,253,0.25), 0 1px 4px rgba(2,125,253,0.15)' }}>
              <div>
                <p className="text-sm font-semibold">Ready to register member?</p>
                <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                  <span className="flex items-center gap-1"><ChevronRight className="h-3 w-3 text-sky-500" /> Create account</span>
                  {selectedPlanId ? (() => {
                    const selPlan = plans.find(p => p.id === selectedPlanId)
                    return (
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold text-sky-900"
                        style={{ background: 'linear-gradient(135deg, #c7f0fb 0%, #d4f0ff 100%)', border: '1px solid #7dd3fc' }}>
                        <Check className="h-3 w-3 text-sky-600" />
                        {selPlan?.name}
                        <span className="text-sky-600 font-bold ml-1">{selPlan ? formatCurrency(selPlan.price_amount) : ''}</span>
                      </span>
                    )
                  })()
                    : <span className="flex items-center gap-1 text-destructive font-medium"><ChevronRight className="h-3 w-3" /> No plan selected</span>
                  }
                  {selectedClassIds.length > 0 && <span className="flex items-center gap-1"><ChevronRight className="h-3 w-3 text-sky-500" /> Book {selectedClassIds.length} class{selectedClassIds.length > 1 ? 'es' : ''}</span>}
                </div>
                {isLoading && apiStep !== 'creating' && (
                  <p className="text-xs text-sky-600 mt-1 font-medium animate-pulse">
                    {apiStep === 'subscription' ? 'Creating subscription…' : apiStep === 'classes' ? 'Booking classes…' : 'Finishing…'}
                  </p>
                )}
              </div>
              <div className="flex gap-3">
                <Button type="button" variant="outline" onClick={() => navigate('/members')} disabled={isLoading}>
                  Cancel
                </Button>
                <div className="relative p-[2px] rounded-xl overflow-hidden"
                  style={{ isolation: 'isolate' }}>
                  <style>{`
                    @keyframes grad-spin {
                      from { transform: rotate(0deg); }
                      to   { transform: rotate(360deg); }
                    }
                    .grad-border-spin { animation: grad-spin 3s linear infinite; }
                  `}</style>
                  {/* Animated gradient ring */}
                  <div className="grad-border-spin absolute inset-[-150%] w-[400%] h-[400%] pointer-events-none"
                    style={{ background: 'conic-gradient(from 0deg, #60a5fa, #67e8f9, #a78bfa, #c084fc, #e879f9, #f472b6, #60a5fa)' }} />
                  {/* Button — glassmorphic, unchanged */}
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="relative flex items-center gap-2 px-7 py-2.5 rounded-[10px] text-sm font-semibold transition-all hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
                    style={{
                      background: 'white',
                      color: 'black',
                      boxShadow: '0 8px 24px rgba(0,180,216,0.35), 0 2px 8px rgba(168,85,247,0.25)',
                    }}
                  >
                    {isLoading
                      ? <span className="h-4 w-4 border-2 border-current/40 border-t-current rounded-full animate-spin" />
                      : <UserPlus className="h-4 w-4" />
                    }
                    Pay & Register
                  </button>
                </div>
              </div>
            </div>

          </form>
        )}

        {/* ════════ PAYMENT CONFIRMATION DIALOG ════════ */}
        {paymentDialogOpen && pendingFormData && selectedPlan && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setPaymentDialogOpen(false)}>
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
            <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-7" onClick={e => e.stopPropagation()}>
              {/* Header */}
              <div className="flex items-center gap-3 mb-6">
                <div className="h-10 w-10 rounded-xl bg-cyan-500 flex items-center justify-center shrink-0">
                  <Banknote className="h-5 w-5 text-white" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#1a1a2e]">Collect Payment</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Record how much was paid and the mode</p>
                </div>
                <button onClick={() => setPaymentDialogOpen(false)} className="ml-auto h-8 w-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Plan summary */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 mb-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-semibold text-slate-700">{selectedPlan.name}</span>
                  <span className="text-sm font-bold text-sky-700">{formatCurrency(selectedPlan.price_amount)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex items-center justify-between text-xs text-slate-500 mt-1">
                    <span>Discount</span>
                    <span className="text-green-600 font-medium">− {formatCurrency(discountAmount)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200">
                  <span className="text-sm font-bold text-slate-800">Amount Due</span>
                  <span className="text-base font-bold text-sky-700">{formatCurrency(finalPrice > 0 ? finalPrice : selectedPlan.price_amount)}</span>
                </div>
              </div>

              {/* Discount */}
              <div className="mb-4">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-600 block mb-1.5">
                  Discount <span className="normal-case font-normal text-slate-400">(optional)</span>
                </label>
                <div className="flex">
                  <div className="flex rounded-l-md border border-r-0 border-input overflow-hidden text-xs font-semibold">
                    <button type="button" onClick={() => setDiscountType('amount')}
                      className={`px-3 h-10 transition-colors ${discountType === 'amount' ? 'bg-sky-500 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>
                      ₹
                    </button>
                    <button type="button" onClick={() => setDiscountType('percent')}
                      className={`px-3 h-10 border-l border-input transition-colors ${discountType === 'percent' ? 'bg-sky-500 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>
                      %
                    </button>
                  </div>
                  <input
                    type="number" min="0"
                    value={discountValue}
                    onChange={e => {
                      setDiscountValue(e.target.value)
                      const v = parseFloat(e.target.value) || 0
                      const disc = discountType === 'percent'
                        ? Math.round((selectedPlan.price_amount * v) / 100 * 100) / 100
                        : v
                      setAmountPaid(String(Math.max(0, selectedPlan.price_amount - disc)))
                    }}
                    placeholder={discountType === 'amount' ? '0.00' : '0'}
                    className="flex-1 h-10 rounded-r-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              </div>

              {/* Amount paid */}
              <div className="mb-4">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-600 block mb-1.5">Amount Collected (₹)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-medium text-sm">₹</span>
                  <input
                    type="number" min="0" step="0.01"
                    value={amountPaid}
                    onChange={e => setAmountPaid(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-11 pl-7 pr-3 rounded-lg border border-input bg-background text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    autoFocus
                  />
                </div>
                {(() => {
                  const paid = parseFloat(amountPaid) || 0
                  const due = finalPrice > 0 ? finalPrice : selectedPlan.price_amount
                  if (paid > 0 && paid < due) return <p className="text-xs text-amber-600 mt-1 font-medium">Partial payment — ₹{(due - paid).toFixed(2)} pending</p>
                  if (paid > due) return <p className="text-xs text-sky-600 mt-1 font-medium">Advance: ₹{(paid - due).toFixed(2)} extra</p>
                  return null
                })()}
              </div>

              {/* Payment mode */}
              <div className="mb-6">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-600 block mb-2">Payment Mode</label>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { value: 'cash',          label: 'Cash',         icon: '💵' },
                    { value: 'upi',           label: 'UPI',          icon: '📱' },
                    { value: 'card',          label: 'Card',         icon: '💳' },
                    { value: 'bank_transfer', label: 'Bank Transfer', icon: '🏦' },
                    { value: 'cheque',        label: 'Cheque',       icon: '📄' },
                    { value: 'other',         label: 'Other',        icon: '🔄' },
                  ] as const).map(m => (
                    <button key={m.value} type="button" onClick={() => setPaymentMode(m.value)}
                      className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border-2 text-xs font-semibold transition-all ${paymentMode === m.value ? 'border-sky-500 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-600 hover:border-sky-200'}`}>
                      <span className="text-base">{m.icon}</span>
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3">
                <button type="button" onClick={() => setPaymentDialogOpen(false)}
                  className="flex-1 h-11 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
                  Cancel
                </button>
                <button type="button"
                  onClick={() => {
                    setPaymentDialogOpen(false)
                    memberMutation.mutate({
                      ...pendingFormData!,
                      _amountPaid: parseFloat(amountPaid) || 0,
                      _paymentMode: paymentMode,
                    })
                  }}
                  className="flex-1 h-11 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2">
                  <UserPlus className="h-4 w-4" />
                  Pay & Register
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ════════ REGISTRATION SUCCESS MODAL ════════ */}
        {registrationResult && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden" onClick={e => e.stopPropagation()}>
              {/* Top banner */}
              <div className="bg-gradient-to-r from-cyan-500 to-sky-600 px-7 py-6 text-white">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                    <Check className="h-6 w-6 text-white" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold">
                      {registrationResult.enrollmentType === 'couple' ? 'Couple Registered!' : registrationResult.enrollmentType === 'group' ? 'Group Registered!' : 'Member Registered!'}
                    </h2>
                    <p className="text-cyan-100 text-sm mt-0.5">Registration complete</p>
                  </div>
                </div>
              </div>

              {/* Details */}
              <div className="px-7 py-5 space-y-3">
                {[
                  { label: 'Name',         value: registrationResult.memberName },
                  registrationResult.memberCode ? { label: 'Member Code', value: registrationResult.memberCode } : null,
                  { label: 'Phone',        value: registrationResult.phone },
                  registrationResult.planName ? { label: 'Plan',  value: registrationResult.planName } : null,
                  registrationResult.amountPaid > 0
                    ? { label: 'Amount Paid', value: `₹${registrationResult.amountPaid.toFixed(2)} via ${registrationResult.paymentMode.replace('_', ' ')}` }
                    : null,
                  registrationResult.startDate ? { label: 'Start Date', value: registrationResult.startDate } : null,
                  registrationResult.endDate   ? { label: 'End Date',   value: registrationResult.endDate   } : null,
                ].filter(Boolean).map(row => (
                  <div key={row!.label} className="flex items-center justify-between text-sm">
                    <span className="text-slate-500 font-medium">{row!.label}</span>
                    <span className="text-slate-800 font-semibold text-right">{row!.value}</span>
                  </div>
                ))}
              </div>

              <div className="h-px bg-slate-100 mx-7" />

              {/* ── Biometric enrollment ── */}
              <div className="px-7 pt-5 pb-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Fingerprint Registration</p>
                {enrollDone ? (
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3">
                    <Check className="h-5 w-5 text-emerald-600 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-800">Fingerprint registered!</p>
                      <p className="text-xs text-emerald-600 mt-0.5">Device ID: <span className="font-mono">{enrolledDeviceUserId}</span></p>
                    </div>
                  </div>
                ) : enrollPending ? (
                  <div className="rounded-xl bg-violet-50 border border-violet-200 p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-500" />
                      </span>
                      <p className="text-sm font-medium text-violet-700">
                        {enrollDeviceId ? 'Ask member to place finger on device' : 'Setting up member slot on device…'}
                      </p>
                    </div>
                    {enrollDeviceId && (
                      <>
                        <p className="text-xs text-violet-600 pl-4">
                          Scan <strong>3 times</strong> in different positions. Device ID: <span className="font-mono">{enrollDeviceId}</span>
                        </p>
                        <div className="flex gap-2 pl-4 mt-1">
                          {['Scan 1', 'Scan 2', 'Scan 3'].map((label, i) => (
                            <span key={i} className={`text-xs px-2 py-0.5 rounded-full font-medium ${enrollStep > i ? 'bg-violet-600 text-white' : enrollStep === i ? 'bg-violet-200 text-violet-700 animate-pulse' : 'bg-slate-100 text-slate-400'}`}>
                              {label}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-4 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                    <Fingerprint className="h-8 w-8 text-slate-300 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-700">Register thumb biometric</p>
                      <p className="text-xs text-slate-400 mt-0.5">Link this member to the attendance device now, or do it later from their profile</p>
                    </div>
                    <Button size="sm" className="bg-violet-600 hover:bg-violet-700 text-white shrink-0" onClick={startEnroll}>
                      <Fingerprint className="h-3.5 w-3.5 mr-1.5" /> Register
                    </Button>
                  </div>
                )}
              </div>

              <div className="h-px bg-slate-100 mx-7 mt-4" />

              {/* Action buttons */}
              <div className="px-7 py-5">
                <div className="grid grid-cols-3 gap-3 mb-4">
                  {/* Print */}
                  <button type="button"
                    onClick={() => {
                      const r = registrationResult
                      const rows = [
                        ['Name', r.memberName],
                        r.memberCode ? ['Member Code', r.memberCode] : null,
                        ['Phone', r.phone],
                        r.planName ? ['Plan', r.planName] : null,
                        r.amountPaid > 0 ? ['Amount Paid', `Rs.${r.amountPaid.toFixed(2)} via ${r.paymentMode.replace('_',' ')}`] : null,
                        r.startDate ? ['Start Date', r.startDate] : null,
                        r.endDate   ? ['End Date', r.endDate] : null,
                      ].filter(Boolean) as [string,string][]
                      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Membership Receipt</title><style>body{font-family:Arial,sans-serif;padding:32px;max-width:400px;margin:auto}h2{color:#0ea5e9;margin-bottom:16px}table{width:100%;border-collapse:collapse}td{padding:8px 4px;border-bottom:1px solid #e2e8f0;font-size:14px}td:first-child{color:#64748b;width:45%}td:last-child{font-weight:600;text-align:right}h3{margin-top:24px;color:#1e293b;font-size:16px}@media print{button{display:none}}</style></head><body><h2>StayFit Gym</h2><h3>Membership Receipt</h3><table>${rows.map(([k,v])=>`<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table></body></html>`
                      const w = window.open('', '_blank')
                      if (w) { w.document.write(html); w.document.close(); w.focus(); w.print() }
                    }}
                    className="flex flex-col items-center gap-1.5 py-3 rounded-xl border border-slate-200 hover:border-sky-300 hover:bg-sky-50 transition-colors text-xs font-semibold text-slate-600">
                    <svg className="h-5 w-5 text-sky-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6z"/></svg>
                    Print
                  </button>

                  {/* Download */}
                  <button type="button"
                    onClick={() => {
                      const r = registrationResult
                      const rows = [
                        ['Name', r.memberName],
                        r.memberCode ? ['Member Code', r.memberCode] : null,
                        ['Phone', r.phone],
                        r.planName ? ['Plan', r.planName] : null,
                        r.amountPaid > 0 ? ['Amount Paid', `Rs.${r.amountPaid.toFixed(2)} via ${r.paymentMode.replace('_',' ')}`] : null,
                        r.startDate ? ['Start Date', r.startDate] : null,
                        r.endDate   ? ['End Date', r.endDate] : null,
                      ].filter(Boolean) as [string,string][]
                      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Membership Receipt</title><style>body{font-family:Arial,sans-serif;padding:32px;max-width:400px;margin:auto}h2{color:#0ea5e9;margin-bottom:16px}table{width:100%;border-collapse:collapse}td{padding:8px 4px;border-bottom:1px solid #e2e8f0;font-size:14px}td:first-child{color:#64748b;width:45%}td:last-child{font-weight:600;text-align:right}h3{margin-top:24px;color:#1e293b;font-size:16px}</style></head><body><h2>StayFit Gym</h2><h3>Membership Receipt</h3><table>${rows.map(([k,v])=>`<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table></body></html>`
                      const a = document.createElement('a')
                      a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
                      a.download = `receipt-${r.memberCode || r.memberName.replace(/\s+/g,'-')}.html`
                      a.click()
                    }}
                    className="flex flex-col items-center gap-1.5 py-3 rounded-xl border border-slate-200 hover:border-sky-300 hover:bg-sky-50 transition-colors text-xs font-semibold text-slate-600">
                    <svg className="h-5 w-5 text-sky-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3"/></svg>
                    Download
                  </button>

                  {/* WhatsApp */}
                  <button type="button"
                    onClick={() => {
                      const r = registrationResult
                      const phone = r.phone.replace(/\D/g, '')
                      const lines = [
                        `Welcome to StayFit Gym! 🏋️`,
                        ``,
                        `Dear ${r.memberName},`,
                        `Your membership has been registered.`,
                        r.memberCode ? `Member Code: ${r.memberCode}` : '',
                        r.planName   ? `Plan: ${r.planName}` : '',
                        r.startDate  ? `Valid from: ${r.startDate}` : '',
                        r.endDate    ? `Valid until: ${r.endDate}` : '',
                        ``,
                        `Thank you for joining us! 💪`,
                      ].filter(l => l !== null && (l !== '' || true)).join('\n')
                      window.open(`https://wa.me/91${phone}?text=${encodeURIComponent(lines)}`, '_blank')
                    }}
                    className="flex flex-col items-center gap-1.5 py-3 rounded-xl border border-slate-200 hover:border-green-300 hover:bg-green-50 transition-colors text-xs font-semibold text-slate-600">
                    <svg className="h-5 w-5 text-green-500" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                    WhatsApp
                  </button>
                </div>

                <button type="button"
                  onClick={() => {
                    setRegistrationResult(null)
                    setEnrollPending(false); setEnrollDeviceId(null); setEnrollStartedAt(null)
                    setEnrollStep(0); setEnrollDone(false); setEnrolledDeviceUserId(null)
                    queryClient.invalidateQueries({ queryKey: ['members'] })
                    navigate('/members')
                  }}
                  className="w-full h-11 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-bold transition-colors">
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ════════ DAY PASS FORM ════════ */}
        {mode === 'daypass' && (
          <form onSubmit={dayPassForm.handleSubmit((d) => dayPassMutation.mutate(d))}>

            <Card className="border-0 border-l-2 border-l-[#00B4D8] shadow-[0_4px_24px_rgba(0,0,0,0.08)] mb-6 rounded-xl">
              <CardContent className="p-7">
                <SectionHeader num={1} icon={<User className="h-4 w-4" />} title="Guest Information" />
                <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4">
                  <Field label="Guest Name" required error={dayPassForm.formState.errors.guest_name?.message}>
                    <Input {...dayPassForm.register('guest_name')} placeholder="e.g. Rahul Sharma" className="h-10" />
                  </Field>
                  <Field label="Phone" required error={dayPassForm.formState.errors.guest_phone?.message}>
                    <PhoneInput {...dayPassForm.register('guest_phone')} className="h-10" />
                  </Field>
                  <Field label="Email" error={dayPassForm.formState.errors.guest_email?.message}>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input type="email" {...dayPassForm.register('guest_email')} placeholder="guest@example.com" className="h-10 pl-9" />
                    </div>
                  </Field>
                  <Field label="Date of Birth" error={dayPassForm.formState.errors.guest_dob?.message}>
                    <Input type="date" {...dayPassForm.register('guest_dob')} className="h-10" />
                  </Field>
                  <Field label="City" error={dayPassForm.formState.errors.guest_city?.message}>
                    <div className="relative">
                      <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input {...dayPassForm.register('guest_city')} placeholder="e.g. Mumbai" className="h-10 pl-9" />
                    </div>
                  </Field>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 border-l-2 border-l-[#00B4D8] shadow-[0_4px_24px_rgba(0,0,0,0.08)] mb-6 rounded-xl">
              <CardContent className="p-7">
                <SectionHeader num={2} icon={<Calendar className="h-4 w-4" />} title="Pass Details" />
                <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4 mb-4">
                  <Field label="Facility" required error={dayPassForm.formState.errors.facility_id?.message}>
                    <Select value={String(dayPassForm.watch('facility_id') ?? '')} onValueChange={v => dayPassForm.setValue('facility_id', Number(v), { shouldValidate: true })}>
                      <SelectTrigger className="h-10 w-full">
                        <SelectValue placeholder="Select…" />
                      </SelectTrigger>
                      <SelectContent>
                        {facilities.map(f => <SelectItem key={f.id} value={String(f.id)}>{f.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Pass Date" required error={dayPassForm.formState.errors.pass_date?.message}>
                    <Input type="date" {...dayPassForm.register('pass_date')} className="h-10" />
                  </Field>
                  <Field label="Price (₹)" error={dayPassForm.formState.errors.price?.message}>
                    <Input type="number" min="0" step="0.01" {...dayPassForm.register('price')} placeholder="0" className="h-10" />
                  </Field>
                  <div className="lg:col-span-2">
                    <Field label="Notes">
                      <Input {...dayPassForm.register('notes')} placeholder="Any notes about this guest…" className="h-10" />
                    </Field>
                  </div>
                </div>

                <Field label="Activity" required error={dayPassForm.formState.errors.activity_type?.message}>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {ACTIVITY_OPTIONS.map(a => {
                      const selected = dayPassForm.watch('activity_type') === a.value
                      return (
                        <button key={a.value} type="button" onClick={() => dayPassForm.setValue('activity_type', a.value, { shouldValidate: true })}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all"
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${selected ? 'bg-sky-600 text-white border-transparent shadow-sm' : 'bg-white text-slate-500 border-slate-200'}`}>
                          <span>{a.emoji}</span><span>{a.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </Field>
              </CardContent>
            </Card>

            <div className="flex items-center justify-between p-5 rounded-2xl border bg-white shadow-sm sticky bottom-4">
              <div>
                <p className="text-sm font-semibold">Issue a day pass for this guest?</p>
                <p className="text-xs text-muted-foreground mt-0.5">Pass will be valid for the selected date only.</p>
              </div>
              <div className="flex gap-3">
                <Button type="button" variant="outline" onClick={() => navigate('/members')} disabled={isLoading}>
                  Cancel
                </Button>
                <Button type="submit" loading={isLoading} className="px-8">
                  <Ticket className="h-4 w-4" /> Issue Day Pass
                </Button>
              </div>
            </div>

          </form>
        )}
      </div>
    </div>
  )
}
