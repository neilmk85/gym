import * as React from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

interface ConfirmModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description: string
  confirmLabel?: string
  /** Name what staying put means when "Cancel" would be ambiguous, e.g. "Keep booking". */
  cancelLabel?: string
  variant?: 'destructive' | 'default'
  isLoading?: boolean
  children?: React.ReactNode
}

export function ConfirmModal({ isOpen, onClose, onConfirm, title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', variant = 'default', isLoading, children }: ConfirmModalProps) {
  const cancelRef = React.useRef<HTMLButtonElement>(null)

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent
        role="alertdialog"
        // The footer's two buttons are the way out, so the corner × is hidden
        className="w-[calc(100%-2rem)] max-w-sm gap-5 rounded-xl [&>button]:hidden"
        // Start on Cancel so a stray Enter can't delete anything. With fields inside, leave focus to them.
        onOpenAutoFocus={children ? undefined : e => { e.preventDefault(); cancelRef.current?.focus() }}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children && <div>{children}</div>}
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button ref={cancelRef} variant="outline" onClick={onClose} disabled={isLoading}>{cancelLabel}</Button>
          <Button variant={variant} onClick={onConfirm} loading={isLoading}>{confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
