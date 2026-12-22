import { useState } from 'react'
import { get, useForm } from 'react-hook-form'
import type { FieldValues, UseFormProps, UseFormRegister, UseFormReturn } from 'react-hook-form'

/**
 * react-hook-form's useForm, plus the field states every form in the app shows:
 * a red border and icon on a field with an error, and a green tick on one the
 * person has filled in correctly. `register` puts two attributes on the field and
 * index.css draws both states from them, so no form needs extra markup.
 */
export function useValidatedForm<
  TFieldValues extends FieldValues = FieldValues,
  TContext = any,
  TTransformedValues = TFieldValues,
>(
  props?: UseFormProps<TFieldValues, TContext, TTransformedValues>,
): UseFormReturn<TFieldValues, TContext, TTransformedValues> {
  // onTouched: check a field when it is first left, then on every change
  const form = useForm<TFieldValues, TContext, TTransformedValues>({ mode: 'onTouched', ...props })
  // Reading these here is what makes the form re-render when they change
  const { errors, touchedFields, dirtyFields } = form.formState
  void dirtyFields
  const [, setRevision] = useState(0)

  const register: UseFormRegister<TFieldValues> = (name, options) => {
    const field = form.register(name, options)
    const value: unknown = form.getValues(name)
    const empty = value === '' || value === undefined || value === null || Number.isNaN(value)
    const invalid = Boolean(get(errors, name))
    const valid = !invalid && !empty && Boolean(get(touchedFields, name))

    return {
      ...field,
      'aria-invalid': invalid || undefined,
      'data-valid': valid || undefined,
      onChange: event => {
        const result = field.onChange(event)
        // The tick has to go when a field is emptied, and come back when refilled
        if ((event.target.value === '') !== empty) setRevision(n => n + 1)
        return result
      },
      onBlur: event => {
        // Leaving a field nobody typed in says nothing yet. Checking it now would add an
        // error line just as the person clicks Cancel, and move the button from under them.
        // Save still checks every field.
        if (event.target.value === '' && !form.getFieldState(name).isDirty) return Promise.resolve()
        return field.onBlur(event)
      },
    }
  }

  return { ...form, register }
}
