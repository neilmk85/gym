import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useValidatedForm } from '@/hooks/useValidatedForm'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { dietTemplatesApi } from '@/api/diet-templates.api'
import { QUERY_KEYS } from '@/lib/constants'

// The categories the list page filters and colours by
const CATEGORIES = [
  { value: 'weight_loss', label: 'Weight Loss' },
  { value: 'muscle_gain', label: 'Muscle Gain' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'keto', label: 'Keto' },
  { value: 'paleo', label: 'Paleo' },
  { value: 'custom', label: 'Custom' },
]

// Number boxes hand over text, and a blank one is allowed
const grams = z.string().refine(v => v === '' || Number(v) >= 0, 'Enter 0 or more')

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  category: z.string().min(1, 'Choose a category'),
  total_calories: z.string().refine(
    v => v === '' || (Number.isInteger(Number(v)) && Number(v) >= 0), 'Enter a whole number'),
  protein_g: grams,
  carbs_g: grams,
  fat_g: grams,
  description: z.string(),
  meal_plan: z.string(),
})

type FormValues = z.infer<typeof schema>

type DietTemplate = {
  name: string
  category: string
  description: string
  total_calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  meal_plan: string
}

const EMPTY: FormValues = {
  name: '', category: '', total_calories: '', protein_g: '', carbs_g: '', fat_g: '',
  description: '', meal_plan: '',
}

const blankIfZero = (n?: number) => (n ? String(n) : '')

// The server takes numbers; a blank box is sent as zero
const toPayload = (v: FormValues) => ({
  ...v,
  total_calories: Number(v.total_calories),
  protein_g: Number(v.protein_g),
  carbs_g: Number(v.carbs_g),
  fat_g: Number(v.fat_g),
})

export default function DietTemplateFormPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)

  const { data, isLoading, isLoadingError } = useQuery({
    queryKey: QUERY_KEYS.dietTemplate(Number(id)),
    queryFn: () => dietTemplatesApi.getById(Number(id)),
    enabled: isEdit,
  })
  const template = data as DietTemplate | undefined

  const { register, handleSubmit, formState: { errors } } = useValidatedForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
    values: template ? {
      name: template.name ?? '',
      category: template.category ?? '',
      total_calories: blankIfZero(template.total_calories),
      protein_g: blankIfZero(template.protein_g),
      carbs_g: blankIfZero(template.carbs_g),
      fat_g: blankIfZero(template.fat_g),
      description: template.description ?? '',
      meal_plan: template.meal_plan ?? '',
    } : undefined,
  })

  const createMutation = useMutation({
    mutationFn: (data: FormValues) => dietTemplatesApi.create(toPayload(data)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['diet-templates'] })
      toast.success('Diet template created')
      navigate('/diet-templates')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to create template'),
  })

  const updateMutation = useMutation({
    mutationFn: (data: FormValues) => dietTemplatesApi.update(Number(id), toPayload(data)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['diet-templates'] })
      toast.success('Diet template updated')
      navigate('/diet-templates')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to update template'),
  })

  const activeMutation = isEdit ? updateMutation : createMutation

  if (isEdit && isLoading) return (
    <div className="max-w-lg mx-auto space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  )

  if (isLoadingError) return (
    <div className="max-w-lg mx-auto space-y-4">
      <p className="text-sm text-destructive">Could not load this template.</p>
      <Button variant="outline" onClick={() => navigate('/diet-templates')}>Back to templates</Button>
    </div>
  )

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" title="Back" onClick={() => navigate('/diet-templates')}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">{isEdit ? 'Edit Diet Template' : 'New Diet Template'}</h1>
          <p className="text-sm text-muted-foreground">
            {isEdit ? 'Update diet template' : 'Create a reusable diet plan template'}
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="p-6">
          <form onSubmit={handleSubmit(v => activeMutation.mutate(v))} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Template Name <span className="text-destructive">*</span></Label>
              <Input {...register('name')} placeholder="e.g. High Protein Weight Loss" />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Category <span className="text-destructive">*</span></Label>
              <select className="w-full border rounded-md px-3 py-2 text-sm bg-background" {...register('category')}>
                <option value="">Select a category</option>
                {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              {errors.category && <p className="text-xs text-destructive">{errors.category.message}</p>}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Calories (kcal)</Label>
                <Input type="number" min="0" {...register('total_calories')} placeholder="2000" />
                {errors.total_calories && <p className="text-xs text-destructive">{errors.total_calories.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label>Protein (g)</Label>
                <Input type="number" min="0" step="0.1" {...register('protein_g')} placeholder="150" />
                {errors.protein_g && <p className="text-xs text-destructive">{errors.protein_g.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label>Carbs (g)</Label>
                <Input type="number" min="0" step="0.1" {...register('carbs_g')} placeholder="200" />
                {errors.carbs_g && <p className="text-xs text-destructive">{errors.carbs_g.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label>Fat (g)</Label>
                <Input type="number" min="0" step="0.1" {...register('fat_g')} placeholder="65" />
                {errors.fat_g && <p className="text-xs text-destructive">{errors.fat_g.message}</p>}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea {...register('description')} rows={3} placeholder="Overview of this diet template…" />
            </div>

            <div className="space-y-1.5">
              <Label>Meal Plan</Label>
              <Textarea {...register('meal_plan')} rows={6} placeholder="Breakfast, lunch, dinner and snacks…" />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => navigate('/diet-templates')}>Cancel</Button>
              <Button type="submit" disabled={activeMutation.isPending}>
                {activeMutation.isPending ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Template'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
