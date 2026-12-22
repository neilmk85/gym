import * as React from 'react'
import { ConfirmModal } from './ConfirmModal'

interface ConfirmActionOptions {
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
}

let ask: ((options: ConfirmActionOptions) => Promise<boolean>) | null = null

/**
 * Ask before removing or ending a record: `if (!(await confirmAction({...}))) return`.
 * Resolves false on Cancel, Esc or a click outside. Needs <ConfirmHost /> mounted once.
 */
export function confirmAction(options: ConfirmActionOptions): Promise<boolean> {
  return ask ? ask(options) : Promise.resolve(false)
}

export function ConfirmHost() {
  // The question stays in state after closing so its text doesn't blank while fading out
  const [question, setQuestion] = React.useState<ConfirmActionOptions | null>(null)
  const [open, setOpen] = React.useState(false)
  const answer = React.useRef<(ok: boolean) => void>(() => {})

  React.useEffect(() => {
    ask = options => new Promise<boolean>(resolve => {
      answer.current(false) // a newer question replaces an unanswered one
      answer.current = resolve
      setQuestion(options)
      setOpen(true)
    })
    return () => { ask = null }
  }, [])

  const close = (ok: boolean) => {
    answer.current(ok)
    answer.current = () => {}
    setOpen(false)
  }

  return (
    <ConfirmModal
      isOpen={open}
      onClose={() => close(false)}
      onConfirm={() => close(true)}
      title={question?.title ?? ''}
      description={question?.description ?? ''}
      confirmLabel={question?.confirmLabel ?? 'Delete'}
      cancelLabel={question?.cancelLabel}
      variant="destructive"
    />
  )
}
